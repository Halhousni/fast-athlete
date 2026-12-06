/*
 * The live trace on the sensor card.
 *
 * A MYOblue burst is 119 raw samples, about eight times a second, at 1 kHz.
 * The screen cannot draw 1000 points per second and does not need to: it keeps
 * a ring of recent samples and draws the minimum and maximum in each pixel
 * column, which is how a scope shows an EMG envelope without aliasing it.
 *
 * The maths here is DOM-free so it can be tested under Node; createScope()
 * is the only part that touches a canvas.
 */
(function (root) {
  'use strict';

  var DEFAULT_SECONDS = 3;
  var MIN_SWING = 40;        // raw units; below this the trace is noise, not signal
  var SMOOTH = 0.25;         // how fast the vertical scale follows a bigger burst

  // Fixed-capacity ring of numbers, oldest dropped first.
  function createRing(capacity) {
    var buf = new Float32Array(capacity);
    var end = 0;
    var count = 0;
    return {
      push: function (values) {
        for (var i = 0; i < values.length; i++) {
          buf[end] = values[i];
          end = (end + 1) % capacity;
          if (count < capacity) count++;
        }
      },
      length: function () { return count; },
      // Up to `n` most recent values, oldest first.
      last: function (n) {
        var take = Math.min(n, count);
        var out = new Float32Array(take);
        var start = (end - take + capacity) % capacity;
        for (var i = 0; i < take; i++) out[i] = buf[(start + i) % capacity];
        return out;
      },
      clear: function () { end = 0; count = 0; }
    };
  }

  function mean(values) {
    if (!values.length) return 0;
    var sum = 0;
    for (var i = 0; i < values.length; i++) sum += values[i];
    return sum / values.length;
  }

  // Root mean square of the signal about its own mean: the part that is muscle.
  function rms(values) {
    if (!values.length) return 0;
    var mu = mean(values);
    var sum = 0;
    for (var i = 0; i < values.length; i++) {
      var d = values[i] - mu;
      sum += d * d;
    }
    return Math.sqrt(sum / values.length);
  }

  function swing(values) {
    if (!values.length) return 0;
    var lo = Infinity;
    var hi = -Infinity;
    for (var i = 0; i < values.length; i++) {
      if (values[i] < lo) lo = values[i];
      if (values[i] > hi) hi = values[i];
    }
    return hi - lo;
  }

  // Min/max per column, centred on the mean, so a column is a vertical line.
  function envelope(values, buckets) {
    var lo = new Float32Array(buckets);
    var hi = new Float32Array(buckets);
    var mid = mean(values);
    var filled = Math.min(buckets, values.length);
    if (!filled) return { lo: lo, hi: hi, mid: mid, filled: 0 };

    var per = values.length / filled;
    for (var b = 0; b < filled; b++) {
      var from = Math.floor(b * per);
      var to = Math.max(from + 1, Math.floor((b + 1) * per));
      var a = Infinity;
      var z = -Infinity;
      for (var i = from; i < to && i < values.length; i++) {
        var v = values[i] - mid;
        if (v < a) a = v;
        if (v > z) z = v;
      }
      lo[b] = isFinite(a) ? a : 0;
      hi[b] = isFinite(z) ? z : 0;
    }
    return { lo: lo, hi: hi, mid: mid, filled: filled };
  }

  function createScope(canvas, options) {
    var seconds = (options && options.seconds) || DEFAULT_SECONDS;
    var rate = (options && options.sampleRate) || 1000;
    var capacity = Math.round(seconds * rate);
    var ring = createRing(capacity);
    var scale = MIN_SWING;      // current half-height in raw units
    var ctx = null;

    function fit() {
      var rect = canvas.getBoundingClientRect();
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = Math.max(1, Math.round(rect.width * dpr));
      var h = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx = canvas.getContext('2d');
      return { w: w, h: h, dpr: dpr };
    }

    function colour(name, fallback) {
      var value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      return value || fallback;
    }

    function draw() {
      if (!ctx) fit();
      var w = canvas.width;
      var h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      var line = colour('--line', '#2A2A38');
      var trace = colour('--ok', '#3FE0A8');

      ctx.strokeStyle = line;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      var values = ring.last(capacity);
      if (values.length < 2) return;

      var buckets = Math.max(2, Math.min(600, Math.round(w / 2)));
      var env = envelope(values, buckets);
      var peak = 0;
      for (var i = 0; i < env.filled; i++) {
        peak = Math.max(peak, Math.abs(env.lo[i]), Math.abs(env.hi[i]));
      }
      // The vertical scale follows a louder burst down slowly, so the trace
      // does not jump when the athlete moves.
      var want = Math.max(MIN_SWING, peak * 1.15);
      scale = want > scale ? want : scale + (want - scale) * SMOOTH;

      var x0 = w - (env.filled / buckets) * w;
      var step = w / buckets;
      var half = h / 2;
      var k = half / scale;

      ctx.beginPath();
      ctx.moveTo(x0, half - env.hi[0] * k);
      for (var a = 1; a < env.filled; a++) {
        ctx.lineTo(x0 + a * step, half - env.hi[a] * k);
      }
      for (var b = env.filled - 1; b >= 0; b--) {
        ctx.lineTo(x0 + b * step, half - env.lo[b] * k);
      }
      ctx.closePath();
      ctx.fillStyle = withAlpha(trace, 0.28);
      ctx.fill();
      ctx.strokeStyle = withAlpha(trace, 0.85);
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // 'rgb(...)' or '#rrggbb' in, 'rgba(...)' out.
    function withAlpha(colourValue, alpha) {
      var hex = colourValue.trim();
      if (hex.charAt(0) === '#') {
        if (hex.length === 4) {
          hex = '#' + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3];
        }
        var n = parseInt(hex.slice(1, 7), 16);
        if (!isFinite(n)) return colourValue;
        return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
      }
      var m = hex.match(/rgba?\(([^)]+)\)/);
      if (!m) return colourValue;
      var parts = m[1].split(',').map(function (s) { return s.trim(); });
      return 'rgba(' + parts[0] + ',' + parts[1] + ',' + parts[2] + ',' + alpha + ')';
    }

    return {
      push: function (samples) { ring.push(samples); },
      draw: draw,
      clear: function () { ring.clear(); scale = MIN_SWING; draw(); },
      values: function (n) { return ring.last(n || capacity); },
      reset: function () { ring.clear(); scale = MIN_SWING; },
      resize: fit
    };
  }

  var api = {
    DEFAULT_SECONDS: DEFAULT_SECONDS,
    MIN_SWING: MIN_SWING,
    createRing: createRing,
    mean: mean,
    rms: rms,
    swing: swing,
    envelope: envelope,
    createScope: createScope
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.MYOSCOPE = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
