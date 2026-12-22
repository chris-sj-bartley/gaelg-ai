// The encoder's contract with the Orry release: spaces at joins, one zero between symbols and at both ends.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OrryUtterance, SYMBOLS } from '../orry-encode.js';

const said = ({ x }) => x.filter((id) => id).map((id) => SYMBOLS[id]).join('');
const build = (...steps) => {
  const u = new OrryUtterance();
  for (const [text, language] of steps) language === undefined ? u.punctuation(text) : u.words(text, language);
  return u.encode();
};

test('pieces are separated by a space, after punctuation and at language switches', () => {
  assert.equal(said(build(['moghrey mie', 0], ['.'], ['ta mee', 0], ['.'])), 'moghrey mie. ta mee');
  assert.equal(said(build(['ren yn', 0], ['ˈɛm', 1], ['loayrt', 0])), 'ren yn ˈɛm loayrt');
});

test('one zero between symbols and at both ends', () => {
  const { x, english_mask } = build(['ta', 0], ['ˈɪn mˈaŋks', 1], ['.']);
  assert.equal(x.length, english_mask.length);
  assert.equal(x.length % 2, 1);
  x.forEach((id, i) => assert.equal(id === 0, i % 2 === 0));
});

test('punctuation takes the language of the words it closes', () => {
  assert.equal(build(['ta', 0], ['mˈaŋks', 1], ['.']).english_mask.at(-1), 1);
  assert.equal(build(['ta', 0], ['.'], ['mˈaŋks', 1]).english_mask[6], 0);
});

test('repeated or leading punctuation is dropped, and silence is an error', () => {
  assert.equal(said(build(['.'], ['tˈiː', 1], ['?'], ['.'])), 'tˈiː?');
  assert.throws(() => build(['.']), /no speech/);
  assert.throws(() => build(['日', 0]), /cannot encode/);
});

test('a closing mark stays after English and is dropped after Manx', () => {
  assert.equal(said(build(['ta', 0], ['mˈaŋks', 1], ['.'])), 'ta mˈaŋks.');
  assert.equal(said(build(['mˈaŋks', 1], ['.'], ['er y thie', 0], ['.'])), 'mˈaŋks. er y thie');
});
