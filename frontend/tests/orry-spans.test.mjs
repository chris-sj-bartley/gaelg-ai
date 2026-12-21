// node --test frontend/tests/*.test.mjs
// Needs an Orry release's Normaliser (not in Git): ORRY_RELEASE_DIR, else cassini's 0.4.0. Skipped without one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { detect } from '../orry-detector.js';
import { orrySpans } from '../orry-spans.js';

const RELEASE = process.env.ORRY_RELEASE_DIR || '/exp/exp1/acp24csb/model_instances/orry-0.4.0';
const skip = existsSync(join(RELEASE, 'normaliser/normalise.mjs')) ? false : `no Orry release at ${RELEASE}`;

let reader;
async function load() {
  if (reader) return reader;
  const { Normaliser, DATA_FILES } = await import(pathToFileURL(join(RELEASE, 'normaliser/normalise.mjs')));
  const data = Object.fromEntries(DATA_FILES.map((f) => [f, readFileSync(join(RELEASE, 'normaliser/data', f + '.tsv'), 'utf8')]));
  const model = JSON.parse(readFileSync(new URL('../static/orry-detector.json', import.meta.url)));
  reader = { normaliser: new Normaliser(data, { currentYear: 2026 }), model };
  return reader;
}

// manx-reader's detector cases (test/cases/detector.json), unchanged: the site must split text as the Reader does.
const { cases } = JSON.parse(readFileSync(new URL('./cases/detector.json', import.meta.url)));
for (const c of cases) {
  test(`detector case: ${c.note}`, { skip }, async () => {
    const got = detect(c.blocks, await load()).map((p) => `${p.lang}: ${c.blocks[p.block].text.slice(p.start, p.end)}`);
    assert.deepEqual(got, c.expect);
  });
}

const spans = async (text) => orrySpans(text, await load())
  .map((c) => c.parts.map((p) => `${p.lang}: ${p.text}`).join(' | ') + ` [${c.break}]`);

test('an English sentence after a Manx one is English, as written', { skip }, async () => {
  assert.deepEqual(await spans("Ren Brian ynsaghey y Ghaelg da ny paitchyn echey hene. Brian taught Manx to his own children."), [
    'gv: ren brian ynsaghey y ghaelg da ny paitchyn echey hene [sentence]',
    'en: Brian taught Manx to his own children [block]',
  ]);
});

test('an English sentence keeps its numbers for the English front end, not Manx numbers', { skip }, async () => {
  const got = await spans('Mr Smith works for the BBC in 2024.');
  assert.equal(got.length, 1);
  assert.ok(got[0].startsWith('en: '), got[0]);
  assert.match(got[0], /2024/);
});

test("the Normaliser's English spans inside Manx are kept", { skip }, async () => {
  const got = await spans('Hug shin shilley er Mr. Ned Maddrell tammylt beg er-dy-henney.');
  assert.ok(got.some((c) => c.includes('en: Mr. Ned Maddrell')), got.join('\n'));
  assert.ok(got.every((c) => !c.startsWith('en: Hug')), got.join('\n'));
});

test('Manx-only text is unchanged from the Normaliser alone', { skip }, async () => {
  const { normaliser } = await load();
  const text = "Fastyr mie, kys t'ou? Ta mee goll thie nish.";
  const plain = normaliser.normalise(text).map((c) => ({ parts: c.parts, break: c.break }));
  assert.deepEqual(orrySpans(text, await load()), plain);
});
