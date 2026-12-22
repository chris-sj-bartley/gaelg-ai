import { phonemize } from '/static/phonemizer-espeak-ng-1.2.1.js';
import { orrySpans } from './orry-spans.js';
import { expandEnglish } from './orry-english.js';
import { OrryUtterance } from './orry-encode.js';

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
      if (phones.length) target.words(phones.join(' '), 1);
    }
    if (punctuation) target.punctuation(punctuation);
  }
}

export async function encodeOrryText(text) {
  const [normaliser, units, model] = await Promise.all([loadNormaliser(), loadUnits(), loadDetectorModel()]);
  const utterance = new OrryUtterance();
  for (const chunk of orrySpans(text, { normaliser, model })) {
    for (const part of chunk.parts) {
      if (part.lang === 'gv') utterance.words(part.text.toLowerCase(), 0);
      else await appendEnglish(utterance, part.text, units);
    }
    // A language switch inside a sentence (break "none") runs on with no punctuation, as one phrase.
    if (chunk.break !== 'none') utterance.punctuation(chunk.break === 'clause' ? ',' : '.');
  }
  return utterance.encode();
}
