// FAST plot geometry and copy. Run from the repository root with: node --test
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const FastPlot = require(path.join(__dirname, '..', 'app', 'static', 'fast-plot.js'));

const channel = (over = {}) => Object.assign({
  id: 'GM',
  name: 'Gastrocnemius Medial',
  cols: 120,
  rows: 68,
  f0: 1,
  f1: 35,
  seconds: 30,
  baseline_s: 5,
  mdf: new Array(120).fill(19),
  rms: new Array(120).fill(0.4),
  onset_s: null,
  confirmed_s: null,
  stop_s: null,
  status: 'green',
  tip: '',
  grid: 'AA==',
  mdf_start: 19.0,
  mdf_end: 11.3,
}, over);

test('the layout keeps a readable height at phone widths', () => {
  const phone = FastPlot.layout(246);
  assert.equal(phone.cssW, 246);
  assert.equal(phone.cssH, 103, '246 / 2.4, above the 96 px floor');
  assert.equal(phone.plot.w, 246 - FastPlot.PAD.left - FastPlot.PAD.right);
  const tiny = FastPlot.layout(150);
  assert.equal(tiny.cssH, 96, 'never shorter than the floor');
  const wide = FastPlot.layout(900);
  assert.equal(wide.cssH, 220, 'never taller than the ceiling');
});

test('the time axis maps the window onto the inner box', () => {
  const geo = FastPlot.geometry(560, 233, channel());
  const { inner } = geo;
  assert.equal(geo.xOf(0), inner.x);
  assert.equal(geo.xOf(30), inner.x + inner.w);
  assert.equal(geo.xOf(15), inner.x + inner.w / 2);
});

test('the frequency axis puts the top of the band at the top', () => {
  const geo = FastPlot.geometry(560, 233, channel());
  const { inner } = geo;
  assert.equal(geo.yOf(1), inner.y + inner.h);
  assert.equal(geo.yOf(35), inner.y);
  assert.equal(geo.yOf(90), inner.y, 'clamped, never drawn outside');
});

test('the bracket starts where the onset is, and keeps a visible width', () => {
  const geo = FastPlot.geometry(560, 233, channel());
  const { inner } = geo;
  const mark = FastPlot.bracket(channel({ onset_s: 7.5, confirmed_s: 8 }), geo);
  assert.ok(Math.abs(mark.x1 - (inner.x + 7.5 / 30 * inner.w)) < 0.001);
  assert.ok(Math.abs(mark.x2 - (inner.x + 8 / 30 * inner.w)) < 0.001);
  const thin = FastPlot.bracket(channel({ onset_s: 7.5, confirmed_s: null }), geo);
  assert.ok(thin.x2 >= thin.x1 + 2);
});

test('no bracket without an onset, which is a result and not a failure', () => {
  const geo = FastPlot.geometry(560, 233, channel());
  assert.equal(FastPlot.bracket(channel(), geo), null);
});

test('a stop inside the window is marked, one at its end is not', () => {
  const geo = FastPlot.geometry(560, 233, channel());
  assert.equal(FastPlot.stopMark(channel(), geo), null);
  assert.ok(FastPlot.stopMark(channel({ stop_s: 13 }), geo));
  assert.equal(FastPlot.stopMark(channel({ stop_s: 30 }), geo), null,
    'a hold that ran to its own end has no stop line');
});

test('the edges fade and the middle does not', () => {
  const cols = 120;
  assert.ok(FastPlot.columnAlpha(0, cols, 30) < 0.5);
  assert.ok(FastPlot.columnAlpha(cols - 1, cols, 30) < 0.5);
  assert.equal(FastPlot.columnAlpha(60, cols, 30), 1);
});

test('a grey result is never drawn, even though it carries a strip', () => {
  assert.equal(FastPlot.readState(channel({ status: 'grey', tip: 'flat signal' })).draw, false);
  assert.equal(FastPlot.readState(channel()).draw, true);
  assert.equal(FastPlot.readState(channel({ grid: '' })).draw, false);
  assert.equal(FastPlot.readState(channel({ mdf: [1, 2] })).draw, false, 'the series must match the columns');
  assert.equal(FastPlot.readState(channel({ status: 'grey' })).reason, '', 'the reason comes from the payload');
});

test('the caption names the onset, the stop, and never claims a sample has one', () => {
  assert.equal(FastPlot.caption(channel()).text, 'Steady through the hold. The line does not fall.');
  assert.equal(FastPlot.caption(channel({ onset_s: 7.5 })).text, 'Started tiring 8 s in.');
  assert.equal(FastPlot.caption(channel({ onset_s: 7.5, stop_s: 13 })).text,
    'Started tiring 8 s in. Stopped at 13 s.');
  assert.equal(FastPlot.caption(channel({ stop_s: 13 })).text,
    'Steady through the hold. The line does not fall. Stopped at 13 s.');
  assert.equal(FastPlot.caption(channel({ onset_s: 7.5, status: 'red' })).tone, 'red');
  assert.equal(FastPlot.caption(channel()).tone, null);
  assert.match(FastPlot.caption(channel({ onset_s: 7.5 }), { sample: true }).text, /sample/i);
});

test('the accessibility label carries the numbers, both to one decimal', () => {
  const label = FastPlot.aria(channel({ onset_s: 7.5, status: 'red' }));
  assert.match(label, /Gastrocnemius Medial signal over 30 seconds/);
  assert.match(label, /went from 19\.0 to 11\.3 hertz/);
  assert.match(label, /7\.5 seconds in/);
  assert.match(label, /rest/);
});

test('the label says went, not fell, because the frequency can rise', () => {
  assert.doesNotMatch(FastPlot.aria(channel({ mdf_start: 11.3, mdf_end: 19 })), /fell/);
});

test('the label says no fatigue rather than staying silent', () => {
  assert.match(FastPlot.aria(channel()), /No fatigue started/);
});

test('Hz ticks stay inside the band the recording covers', () => {
  assert.deepEqual(FastPlot.ticksHz(1, 35), [5, 15, 25, 35]);
  assert.deepEqual(FastPlot.ticksHz(8, 20), [15]);
});

test('the seconds ticks thin out on a narrow plot and reach the end', () => {
  assert.deepEqual(FastPlot.ticksSeconds(30, 300), [0, 10, 20, 30]);
  assert.deepEqual(FastPlot.ticksSeconds(30, 200), [0, 15, 30]);
  assert.deepEqual(FastPlot.ticksSeconds(15, 300), [0, 10, 15], 'a 15 s hold ends on 15');
});

test('smoothing keeps the length, bridges interior holes, keeps the ends honest', () => {
  const series = [null, null, 19, 19, 20, null, 18, 18, null];
  const out = FastPlot.smooth(series, 3);
  assert.equal(out.length, series.length);
  assert.ok(out.slice(2, 5).every((v) => v !== null));
  assert.equal(out[0], null, 'a leading hole stays a hole');
  assert.equal(out[out.length - 1], null, 'a trailing hole stays a hole');
});
