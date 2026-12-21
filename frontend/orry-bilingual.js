import { phonemize } from '/static/phonemizer-espeak-ng-1.2.1.js';
import { orrySpans } from './orry-spans.js';
import { expandEnglish } from './orry-english.js';

const SYMBOLS = [
  '_', ...';:,.!?¡¿—…"«»“” ', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz',
  ...'ɑɐɒæɓʙβɔɕçɗɖðʤəɘɚɛɜɝɞɟʄɡɠɢʛɦɧħɥʜɨɪʝɭɬɫɮʟɱɯɰŋɳɲɴøɵɸθœɶʘɹɺɾɻʀʁɽʂʃʈʧʉʊʋⱱʌɣɤʍχʎʏʑʐʒʔʡʕʢǀǁǂǃˈˌːˑʼʴʰʱʲʷˠˤ˞↓↑→↗↘\'\u0329\'ᵻ',
  '-',
];
const SYMBOL_IDS = new Map(SYMBOLS.map((symbol, index) => [symbol, index]));
if (SYMBOLS.length !== 179) throw new Error('Orry Matcha symbol table is out of sync with the release.');
let normaliserPromise;
let unitsPromise;
let modelPromise;

async function loadNormaliser() {
  if (!normaliserPromise) normaliserPromise = (async () => {
    const { DATA_FILES, Normaliser } = await import('/orry/normaliser/normalise.mjs');
    const data = {};
    await Promise.all(DATA_FILES.map(async (name) => {
      const response = await fetch(`/orry/normaliser/data/${name}.tsv`);
      if (!response.ok) throw new Error('Bilingual Orry normaliser is unavailable.');
      data[name] = await response.text();
    }));
    return new Normaliser(data);
  })();
  return normaliserPromise;
}

async function loadDetectorModel() {
  if (!modelPromise) modelPromise = fetch('/static/orry-detector.json').then(async (response) => {
    if (!response.ok) throw new Error('The Manx detector is unavailable.');
    return response.json();
  });
  return modelPromise;
}

async function loadUnits() {
  if (!unitsPromise) unitsPromise = fetch('/orry/normaliser/data/units.tsv').then(async (response) => {
    if (!response.ok) throw new Error('Bilingual Orry normaliser is unavailable.');
    return response.text();
  });
  return unitsPromise;
}


function appendText(target, text, language) {
  for (const symbol of text) {
    const id = SYMBOL_IDS.get(symbol);
    if (id === undefined) throw new Error(`Orry cannot encode phoneme ${JSON.stringify(symbol)}.`);
    target.x.push(id, 0);
    target.english_mask.push(language, language);
  }
}

async function appendEnglish(target, rawText, units) {
  const text = expandEnglish(rawText, units);
  // The wasm wrapper returns one IPA string per punctuation-delimited clause.
  // Keep those punctuation marks in the token stream for prosody and parity.
  const clauses = text.match(/[^,.;:!?]+[,.;:!?]?|[,.;:!?]/g) || [];
  for (const clause of clauses) {
    const punctuation = clause.match(/[,.;:!?]$/)?.[0] || '';
    const words = clause.slice(0, punctuation ? -1 : undefined).trim();
    if (words) {
      const phones = await phonemize(words, 'en-gb');
      if (phones.length) appendText(target, phones.join(' '), 1);
    }
    if (punctuation) appendText(target, punctuation, 1);
  }
}

export async function encodeOrryText(text) {
  const [normaliser, units, model] = await Promise.all([loadNormaliser(), loadUnits(), loadDetectorModel()]);
  const result = { x: [0], english_mask: [0] };
  for (const chunk of orrySpans(text, { normaliser, model })) {
    for (const part of chunk.parts) {
      if (part.lang === 'gv') appendText(result, part.text.toLowerCase(), 0);
      else await appendEnglish(result, part.text, units);
      // A zero boundary with the span's language keeps mask alignment at joins.
      const language = part.lang === 'en' ? 1 : 0;
      result.x.push(0);
      result.english_mask.push(language);
    }
    // A language switch inside a sentence (break "none") runs on with no punctuation, as one phrase.
    if (chunk.break !== 'none') appendText(result, chunk.break === 'clause' ? ',' : '.', 0);
  }
  if (result.x.length > 1) {
    result.x.pop();
    result.english_mask.pop();
  }
  if (result.x.length < 2) throw new Error('Text contains no speech after Manx normalisation.');
  return result;
}
