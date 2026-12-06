const test = require('node:test');
const assert = require('node:assert');
const scope = require('../app/static/myoblue-scope.js');

test('the ring keeps the newest samples and drops the oldest', () => {
  const ring = scope.createRing(5);
  ring.push([1, 2, 3]);
  ring.push([4, 5, 6, 7]);
  assert.equal(ring.length(), 5);
  assert.deepEqual(Array.from(ring.last(5)), [3, 4, 5, 6, 7]);
  assert.deepEqual(Array.from(ring.last(2)), [6, 7]);
  ring.clear();
  assert.equal(ring.length(), 0);
  assert.equal(ring.last(3).length, 0);
});

test('last() before the ring is full returns what there is, oldest first', () => {
  const ring = scope.createRing(10);
  ring.push([8, 9]);
  assert.deepEqual(Array.from(ring.last(10)), [8, 9]);
});

test('rms measures the signal about its own mean, not the offset', () => {
  // A square wave of +/-10 on a large offset has RMS 10, whatever the offset.
  const wave = [10000, 10010, 10000, 10010, 10000, 10010, 10000, 10010];
  const value = scope.rms(wave);
  assert.ok(Math.abs(value - 5) < 0.001, `expected 5, got ${value}`);
  // A flat line has no AC content.
  assert.equal(scope.rms([500, 500, 500]), 0);
  assert.equal(scope.rms([]), 0);
});

test('swing is peak to peak', () => {
  assert.equal(scope.swing([3, -4, 9, 1]), 13);
  assert.equal(scope.swing([]), 0);
});

test('the envelope returns one min and one max per filled column', () => {
  const values = Array.from({ length: 100 }, (_, i) => (i % 2 ? 20 : -20));
  const env = scope.envelope(values, 10);
  assert.equal(env.filled, 10);
  assert.equal(env.lo.length, 10);
  assert.equal(env.hi.length, 10);
  for (let i = 0; i < 10; i++) {
    assert.ok(Math.abs(env.lo[i] + 20) < 1e-6, `lo ${i} = ${env.lo[i]}`);
    assert.ok(Math.abs(env.hi[i] - 20) < 1e-6, `hi ${i} = ${env.hi[i]}`);
  }
  assert.equal(env.mid, 0);
});

test('the envelope never asks for more columns than it has samples', () => {
  const env = scope.envelope([1, 2, 3], 300);
  assert.equal(env.filled, 3);
});

test('an empty signal draws nothing rather than dividing by zero', () => {
  const env = scope.envelope([], 50);
  assert.equal(env.filled, 0);
  assert.equal(env.lo.length, 50);
  assert.ok(env.lo.every((v) => v === 0));
});

test('the screen keeps three seconds at 1 kHz', () => {
  assert.equal(scope.DEFAULT_SECONDS, 3);
  assert.ok(scope.MIN_SWING > 0);
});
