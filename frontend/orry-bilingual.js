import { phonemize } from '/static/phonemizer-espeak-ng-1.2.1.js';
import { orrySpans } from './orry-spans.js';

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

const ABBREVIATIONS = [
  [/\bmr\./gi, 'mister'], [/\bmrs\./gi, 'misses'], [/\bms\./gi, 'miss'],
  [/\bdr\./gi, 'doctor'], [/\bst\./gi, 'saint'], [/\bco\./gi, 'company'],
  [/\bjr\./gi, 'junior'], [/\bmaj\./gi, 'major'], [/\bgen\./gi, 'general'],
  [/\bdrs\./gi, 'doctors'], [/\brev\./gi, 'reverend'], [/\blt\./gi, 'lieutenant'],
  [/\bhon\./gi, 'honourable'], [/\bsgt\./gi, 'sergeant'], [/\bcapt\./gi, 'captain'],
  [/\besq\./gi, 'esquire'], [/\bltd\./gi, 'limited'], [/\bcol\./gi, 'colonel'],
  [/\bft\./gi, 'feet'], [/\binc\./gi, 'incorporated'], [/\betc\./gi, 'et cetera'],
  [/\bvs\./gi, 'versus'], [/\bno\./gi, 'number'], [/\bfig\./gi, 'figure'],
];
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
function two(n) { return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ''); }
function expandYear(match, yearText, suffix = '') {
  const year = Number(yearText), hi = Math.floor(year / 100), lo = year % 100;
  let words;
  if (year >= 2000 && year <= 2009) words = `two thousand${lo ? ` and ${ONES[lo]}` : ''}`;
  else if (lo === 0) words = `${two(hi)} hundred`;
  else words = `${two(hi)}${lo < 10 ? ` oh ${ONES[lo]}` : ` ${two(lo)}`}`;
  if (suffix) words += year % 10 === 0 ? 's' : "'s";
  return words;
}
function expandEnglish(text, units) {
  let value = text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  value = value.replace(/\b((?:[A-Z][a-z]{0,3}\.){2,}|[A-Z]{2,6}|[A-Z]\.(?=\s+[A-Z]))((?:'|’)s)?(?![A-Za-z])/g,
    (all, acronym, plural) => `${[...acronym.replaceAll('.', '')].map((letter) => letter === 'A' ? 'eh' : letter).join(' ')}${plural || ''}`);
  value = value.replace(/(?<![\d,.£$])(1[0-9]{3}|20[0-9]{2})(s|['’]s)?(?![\d,]|\.\d)/g, expandYear);
  value = value.replace(/£\s?([0-9]{1,3}(?:,[0-9]{3})*|[0-9]+)(?:\.([0-9]{2}))?(?![\d])/g,
    (_, pounds, pence) => `${pounds.replaceAll(',', '')} pound${pounds === '1' ? '' : 's'}${pence && Number(pence) ? ` ${pence}` : ''}`);
  for (const [abbr, spoken] of ABBREVIATIONS) value = value.replace(abbr, spoken);
  for (const line of units.split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue;
    const [symbol, singular, plural] = line.split('\t');
    if (!symbol || !singular || !plural) continue;
    const escaped = symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    value = value.replace(new RegExp(`(?<![\\w.])([0-9]+(?:\\.[0-9]+)?) ?${escaped}(?![A-Za-z0-9]|\\.[A-Za-z])`, 'g'),
      (_, n) => `${n} ${Number(n) === 1 ? singular : plural}`);
  }
  return value.toLowerCase().replace(/[()[\]{}]/g, ' ').replace(/\s+/g, ' ').trim();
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
