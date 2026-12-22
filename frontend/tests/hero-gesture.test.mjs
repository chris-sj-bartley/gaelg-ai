// Telling mouse wheels from trackpads, and a trackpad's momentum from fingers still moving.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WheelStream, looksLikeMouseWheel } from '../hero-gesture.js';

const event = (deltaY, timeStamp = 0, wheelDeltaY = -3 * deltaY, deltaMode = 0) => ({ deltaY, timeStamp, wheelDeltaY, deltaMode });
const feed = (stream, deltas, start = 0) => deltas.map((d, i) => stream.feed(event(d, start + i * 16)));

test('notched wheels are recognised', () => {
  assert.ok(looksLikeMouseWheel(event(3, 0, -120, 1)), 'Firefox, lines');
  assert.ok(looksLikeMouseWheel(event(100, 0, -120)), 'Chrome on Windows');
  assert.ok(looksLikeMouseWheel(event(-240, 0, 240)), 'two notches');
  assert.ok(looksLikeMouseWheel(event(4.000244140625, 0, -12)), 'macOS, slow notch');
});

test('trackpad deltas are not', () => {
  for (const d of [1, 4, 7, -23, 12.5]) assert.ok(!looksLikeMouseWheel(event(d)), String(d));
});

test('a trackpad stream stays one when a delta equals a notch, until it goes quiet', () => {
  const stream = new WheelStream();
  assert.ok(feed(stream, [3, 20, 40]).every((r) => r.trackpad));
  assert.equal(stream.feed(event(100, 1000, -120)).trackpad, false);
});

test('smooth decay is momentum', () => {
  assert.ok(feed(new WheelStream(), [10, 25, 40, 38, 36, 35, 33, 31, 30, 28]).at(-1).coasting);
});

test('momentum the browser reports counts at once', () => {
  assert.ok(new WheelStream().feed({ ...event(3), momentum: true }).coasting);
});

test('steady, uneven or abruptly stopping fingers are not', () => {
  for (const deltas of [Array(20).fill(8), [9, 12, 10, 11, 9, 10, 8, 9, 7, 8], [20, 20, 19, 14, 8, 4, 2, 1, 1, 1]])
    assert.ok(feed(new WheelStream(), deltas).every((r) => !r.coasting), deltas.join());
});

test('swallowing lasts for the rest of the movement only', () => {
  const start = () => { const s = new WheelStream(); feed(s, [30, 28]); s.swallow(); return s; };
  assert.ok(feed(start(), [26, 24, 20], 32).every((r) => r.swallowed));
  assert.ok(start().feed(event(75, 64)).swallowed, 'three steps in one late frame');
  assert.ok(start().feed({ ...event(60, 32), momentum: true }).swallowed, 'reported momentum');
  assert.equal(start().feed(event(-5, 32)).swallowed, false, 'turned back');
  assert.equal(start().feed(event(45, 32)).swallowed, false, 'pushed again');
  assert.equal(start().feed(event(20, 300)).swallowed, false, 'after a pause');
});
