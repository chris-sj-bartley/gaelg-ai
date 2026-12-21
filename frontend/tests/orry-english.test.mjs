// node --test frontend/tests/*.test.mjs
// How English text is spelt out before espeak-ng phonemises it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expandEnglish } from '../orry-english.js';

const said = (text) => expandEnglish(text, '').toLowerCase();

test('an acronym is spelt letter by letter', () => {
  assert.equal(said('the BBC'), 'the b b c');
});

test('a possessive acronym keeps its apostrophe s', () => {
  assert.equal(said("the BBC's reporter"), "the b b c's reporter");
});

test('a plural acronym ends in the last letter\'s name plus z ("MHKs" is "em aitch kays")', () => {
  assert.equal(said('three MHKs met'), "three m h k's met");
  assert.equal(said('the MHKs.'), "the m h k's.");
});

test('a capitalised word with a lowercase ending is not an acronym', () => {
  assert.equal(said('Tuesday'), 'tuesday');
});

test('a dotted initialism is spelt by its pieces, as in manx_tts', () => {
  assert.equal(said('the U.K. government'), 'the u k government');
  assert.equal(said('a B.Com. degree'), 'a b com degree');
});
