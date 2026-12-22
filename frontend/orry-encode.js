// Turns an utterance's words and punctuation into Orry's input: Matcha symbol IDs `x` and the matching
// `english_mask` (0 Manx, 1 English). The release's contract (docs/orry_bilingual_runtime.md) is one zero between
// symbols and at both ends, inheriting the neighbouring language. Pure, so the tests run it in Node.

export const SYMBOLS = [
  '_', ...';:,.!?¡¿—…"«»“” ', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz',
  ...'ɑɐɒæɓʙβɔɕçɗɖðʤəɘɚɛɜɝɞɟʄɡɠɢʛɦɧħɥʜɨɪʝɭɬɫɮʟɱɯɰŋɳɲɴøɵɸθœɶʘɹɺɾɻʀʁɽʂʃʈʧʉʊʋⱱʌɣɤʍχʎʏʑʐʒʔʡʕʢǀǁǂǃˈˌːˑʼʴʰʱʲʷˠˤ˞↓↑→↗↘\'\u0329\'ᵻ',
  '-',
];
const SYMBOL_IDS = new Map(SYMBOLS.map((symbol, index) => [symbol, index]));
if (SYMBOLS.length !== 179) throw new Error('Orry Matcha symbol table is out of sync with the release.');

const MARKS = ',.;:!?';

export class OrryUtterance {
  #symbols = []; // [symbol, language]

  /** Manx text or English phonemes. Pieces are kept apart by one space, as words are in the training text. */
  words(text, language) {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) return;
    if (this.#symbols.length) this.#symbols.push([' ', this.#symbols.at(-1)[1]]);
    for (const symbol of clean) this.#symbols.push([symbol, language]);
  }

  /** Closes the words before it, so it takes their language. A second mark in a row is dropped. */
  punctuation(mark) {
    const last = this.#symbols.at(-1);
    if (last && !MARKS.includes(last[0])) this.#symbols.push([mark, last[1]]);
  }

  /** { x, english_mask }. The zero after the last symbol matters: without it the final sound is clipped. */
  encode() {
    // After a Manx word the voice speaks a closing mark as an extra syllable; after English it needs one.
    const [mark, spoken] = this.#symbols.at(-1) ?? [];
    if (spoken === 0 && MARKS.includes(mark)) this.#symbols.pop();
    if (!this.#symbols.length) throw new Error('Text contains no speech after Manx normalisation.');
    const x = [0];
    const english_mask = [this.#symbols[0][1]];
    for (const [symbol, language] of this.#symbols) {
      const id = SYMBOL_IDS.get(symbol);
      if (id === undefined) throw new Error(`Orry cannot encode phoneme ${JSON.stringify(symbol)}.`);
      x.push(id, 0);
      english_mask.push(language, language);
    }
    return { x, english_mask };
  }
}
