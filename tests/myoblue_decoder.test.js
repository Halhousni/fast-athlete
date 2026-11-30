// MYOblue decoder tests. Run from the repository root with:
//   node --test tests/
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const MYO = require(path.join(__dirname, '..', 'app', 'static', 'myoblue-decoder.js'));

// Build one 246-byte burst in the layout described in the decoder.
function burst({ sensor, counter, batt = 8192, samples }) {
  const b = new Uint8Array(246);
  b[0] = 0xff; // preamble as seen in the reference GUI; the decoder ignores it
  b[1] = 0xff;
  b[2] = sensor;
  b[3] = counter & 0xff;
  b[4] = (counter >> 8) & 0xff;
  b[5] = (counter >> 16) & 0xff;
  b[6] = batt & 0xff;
  b[7] = (batt >> 8) & 0xff;
  for (let i = 0; i < 119; i++) {
    const v = samples[i];
    b[8 + 2 * i] = v & 0xff;
    b[9 + 2 * i] = (v >> 8) & 0xff;
  }
  return b;
}

function samplesFor(seed) {
  const s = new Uint16Array(119);
  for (let i = 0; i < 119; i++) s[i] = (seed * 977 + i * 131) & 0xffff;
  return s;
}

// A stream of sensors 1..8 interleaved, counters advancing per sensor.
function stream(bursts) {
  const parts = bursts.map((x) => burst(x));
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

function interleaved(rounds) {
  const list = [];
  for (let r = 0; r < rounds; r++) {
    for (let s = 1; s <= 8; s++) {
      list.push({ sensor: s, counter: r + 1, samples: samplesFor(s * 100 + r) });
    }
  }
  return list;
}

test('parses sensor, counter, battery and samples exactly', () => {
  const dec = MYO.createDecoder();
  const sent = { sensor: 3, counter: 0x123456, batt: 8192, samples: samplesFor(7) };
  // Lock needs several bursts; the first real frame is the one we check.
  const bursts = [sent];
  for (let i = 0; i < 6; i++) bursts.push({ sensor: 3, counter: 0x123457 + i, samples: samplesFor(i) });
  const frames = dec.push(stream(bursts));
  assert.equal(frames.length, 7);
  const f = frames[0];
  assert.equal(f.sensor, 3);
  assert.equal(f.counter, 0x123456);
  assert.equal(f.battery, 3.6); // 8192/16384 * 7.2 V, as in the reference GUI
  assert.equal(f.samples.length, 119);
  assert.deepEqual(Array.from(f.samples), Array.from(samplesFor(7)));
});

test('uint16 samples keep the full range, including 0xFFFF and 0x0000', () => {
  const dec = MYO.createDecoder();
  const s = new Uint16Array(119);
  s[0] = 0xffff; s[1] = 0x0000; s[2] = 0x8000; s[118] = 0x00ff;
  const list = [{ sensor: 1, counter: 1, samples: s }];
  for (let i = 2; i < 7; i++) list.push({ sensor: 1, counter: i, samples: samplesFor(i) });
  const frames = dec.push(stream(list));
  assert.equal(frames[0].samples[0], 0xffff);
  assert.equal(frames[0].samples[1], 0);
  assert.equal(frames[0].samples[2], 0x8000);
  assert.equal(frames[0].samples[118], 0x00ff);
});

test('same frames when the bytes arrive one at a time', () => {
  const bytes = stream(interleaved(6));
  const whole = MYO.createDecoder().push(bytes);
  const dec = MYO.createDecoder();
  const piecewise = [];
  for (let i = 0; i < bytes.length; i++) piecewise.push(...dec.push(bytes.subarray(i, i + 1)));
  assert.equal(piecewise.length, whole.length);
  assert.equal(whole.length, 48);
  for (let i = 0; i < whole.length; i++) {
    assert.equal(piecewise[i].sensor, whole[i].sensor);
    assert.equal(piecewise[i].counter, whole[i].counter);
    assert.deepEqual(Array.from(piecewise[i].samples), Array.from(whole[i].samples));
  }
});

test('locks on after leading garbage and reports the skipped bytes', () => {
  const garbage = new Uint8Array(100);
  for (let i = 0; i < garbage.length; i++) garbage[i] = (i * 37 + 11) & 0xff;
  const body = stream(interleaved(4));
  const bytes = new Uint8Array(garbage.length + body.length);
  bytes.set(garbage, 0);
  bytes.set(body, garbage.length);
  const dec = MYO.createDecoder();
  const frames = dec.push(bytes);
  const st = dec.stats();
  assert.equal(st.synced, true);
  assert.ok(frames.length >= 24, `expected most frames back, got ${frames.length}`);
  // Every emitted frame must carry a real sensor number.
  for (const f of frames) assert.ok(f.sensor >= 1 && f.sensor <= 8);
  assert.ok(st.skippedBytes > 0);
});

test('a dropped burst is counted as lost for that sensor', () => {
  const list = [];
  for (let c = 1; c <= 8; c++) list.push({ sensor: 2, counter: c, samples: samplesFor(c) });
  // Counter 9 and 10 are missing for sensor 2; 11 arrives.
  list.push({ sensor: 2, counter: 11, samples: samplesFor(11) });
  for (let c = 12; c <= 16; c++) list.push({ sensor: 2, counter: c, samples: samplesFor(c) });
  const dec = MYO.createDecoder();
  const frames = dec.push(stream(list));
  const eleventh = frames.find((f) => f.counter === 11);
  assert.equal(eleventh.lost, 2);
  assert.equal(dec.stats().lostBursts, 2);
});

test('recovers after a corrupted sensor byte in the middle of the stream', () => {
  const list = interleaved(12);
  const bytes = stream(list);
  // Corrupt the sensor byte of the 40th burst (index 39).
  bytes[39 * 246 + 2] = 0xee;
  const dec = MYO.createDecoder();
  const frames = dec.push(bytes);
  const st = dec.stats();
  assert.equal(st.synced, true);
  // Everything after the corrupted burst should still come out, within a few bursts.
  assert.ok(frames.length >= list.length - 10, `got ${frames.length} of ${list.length}`);
  for (const f of frames) assert.ok(f.sensor >= 1 && f.sensor <= 8);
  assert.ok(frames.some((f) => f.counter === 12 && f.sensor === 8));
});

test('reset clears the lock and counters', () => {
  const dec = MYO.createDecoder();
  dec.push(stream(interleaved(3)));
  dec.reset();
  assert.deepEqual(
    { frames: dec.stats().frames, synced: dec.stats().synced },
    { frames: 0, synced: false }
  );
});
