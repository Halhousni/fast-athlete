// MYOblue capture tests: gap filling, length, baseline removal and CSV output.
// Run with: node --test tests/myoblue_capture.test.js
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const CAP = require(path.join(__dirname, '..', 'app', 'static', 'myoblue-capture.js'));

function frame(sensor, base, lost = 0) {
  const samples = new Uint16Array(119);
  for (let i = 0; i < 119; i++) samples[i] = base + i;
  return { sensor, counter: 0, lost, battery: 3.6, samples };
}

test('a lost burst is filled with a straight line between its neighbours', () => {
  const cap = CAP.createCapture({ seconds: 1 });
  cap.add(frame(1, 100));            // ends at 218
  cap.add(frame(1, 1000, 1));        // one burst lost, starts at 1000
  const built = cap.build();
  assert.equal(built.lostBursts, 1);
  assert.equal(built.filledSamples, 119);
  // The filled run goes from 218 towards 1000 across 119 values.
  // Layout: 119 samples of the first frame, then 119 filled values, then the
  // second frame. Baseline removal shifts everything by the same amount, so
  // compare differences, not absolute values.
  const values = built.channels[0].values;
  const fill = values.slice(119, 238);
  assert.equal(fill.length, 119);
  // The fill rises from the last sample of frame one (218) towards 1000.
  assert.ok(fill[0] > values[118], 'fill starts just above the last sample before the gap');
  assert.ok(fill[118] < values[238], 'fill ends just below the first sample after the gap');
  for (let i = 1; i < fill.length; i++) assert.ok(fill[i] > fill[i - 1]);
  const step = fill[1] - fill[0];
  assert.ok(Math.abs(step - (1000 - 218) / 120) < 1e-9, `step ${step}`);
});

test('no fill when the first burst of a capture is a lost one', () => {
  const cap = CAP.createCapture({ seconds: 1 });
  cap.add(frame(2, 0, 3));
  assert.equal(cap.build().filledSamples, 0);
});

test('done() once every sensor reaches the target, and build() cuts to it', () => {
  const cap = CAP.createCapture({ seconds: 0.5 }); // 500 samples
  let bursts = 0;
  while (!cap.done()) { cap.add(frame(1, 50)); bursts++; if (bursts > 100) break; }
  assert.ok(cap.done());
  const built = cap.build();
  assert.equal(built.samples, 500);
  assert.equal(built.channels[0].values.length, 500);
});

test('channels of different lengths are trimmed to the shortest', () => {
  const cap = CAP.createCapture({ seconds: 10 });
  cap.add(frame(1, 0));
  cap.add(frame(1, 0));
  cap.add(frame(2, 0));
  const built = cap.build();
  assert.equal(built.samples, 119);
  assert.deepEqual(built.channels.map((c) => c.values.length), [119, 119]);
});

test('each channel has its median removed', () => {
  const cap = CAP.createCapture({ seconds: 1 });
  const samples = new Uint16Array(119).fill(32768);
  samples[0] = 32800;
  cap.add({ sensor: 1, counter: 0, lost: 0, battery: 3.6, samples });
  const { channels } = cap.build();
  assert.equal(CAP.median(channels[0].values), 0);
  assert.equal(channels[0].values[0], 32);
  assert.equal(channels[0].values[5], 0);
});

test('median of even and odd lengths', () => {
  assert.equal(CAP.median([3, 1, 2]), 2);
  assert.equal(CAP.median([4, 1, 3, 2]), 2.5);
  assert.equal(CAP.median([]), 0);
});

test('toCsv writes a header of channel names and one row per sample', () => {
  const csv = CAP.toCsv([
    { name: 'Sensor 1', values: [1.5, -2] },
    { name: 'Sensor 2', values: [0, 3.25] }
  ]);
  assert.equal(csv, 'Sensor 1,Sensor 2\n1.500,0.000\n-2.000,3.250\n');
});

test('an empty capture gives no channels and an empty CSV', () => {
  const cap = CAP.createCapture({ seconds: 1 });
  assert.equal(cap.build().channels.length, 0);
  assert.equal(CAP.toCsv([]), '');
});

test('a phantom sensor from one corrupted burst does not stall the capture', () => {
  const cap = CAP.createCapture({ seconds: 5 });
  const burst = (sensor) => ({ sensor, lost: 0, samples: Array.from({ length: 119 }, (_, i) => i) });
  for (let i = 0; i < 50; i++) cap.add(burst(1));
  cap.add(burst(5));
  assert.equal(cap.done(), true);
  assert.deepEqual(cap.sensors(), [1]);
  assert.equal(cap.length(), 50 * 119);
});
