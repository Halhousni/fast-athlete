/*
 * Turns decoded MYOblue bursts into a recording the existing upload path reads.
 *
 * Pure functions, no browser APIs, so they can be tested under Node.
 *
 * Two things are done here that the server does not do:
 *  - A burst the counter says was lost is replaced by a straight line between
 *    the samples either side. The server interpolates gaps only up to 50 ms,
 *    and one lost burst is 119 ms, so it would reject the channel.
 *  - Each channel has its median removed. The raw values sit on a large offset
 *    and the server's RMS measure works on the signal as it is.
 */
(function (root) {
  'use strict';

  var SAMPLE_RATE_HZ = 1000;
  var SAMPLES_PER_BURST = 119;

  // Collects frames for one capture. `seconds` is the length to aim for.
  function createCapture(options) {
    var seconds = (options && options.seconds) || 30;
    var target = Math.round(seconds * SAMPLE_RATE_HZ);
    var series = {};     // sensor -> array of samples
    var filled = 0;      // samples inserted for lost bursts
    var lostBursts = 0;

    function add(frame) {
      var arr = series[frame.sensor] || (series[frame.sensor] = []);
      if (frame.lost > 0 && arr.length) {
        var from = arr[arr.length - 1];
        var to = frame.samples[0];
        var n = frame.lost * SAMPLES_PER_BURST;
        for (var k = 1; k <= n; k++) arr.push(from + (to - from) * k / (n + 1));
        filled += n;
        lostBursts += frame.lost;
      }
      for (var i = 0; i < frame.samples.length; i++) arr.push(frame.samples[i]);
    }

    // Sensors that are really sending. A corrupted burst can carry a valid-looking
    // sensor id and open a series of one burst; counting it would hold the minimum
    // length at 0.1 s and the capture could never finish. A sensor counts once it
    // has at least half the samples of the longest series.
    function live() {
      var keys = Object.keys(series);
      var longest = 0;
      for (var i = 0; i < keys.length; i++) longest = Math.max(longest, series[keys[i]].length);
      return keys.filter(function (k) { return series[k].length * 2 >= longest; });
    }

    // Samples every sensor has, which is the length the recording can use.
    function length() {
      var min = Infinity;
      var keys = live();
      for (var i = 0; i < keys.length; i++) min = Math.min(min, series[keys[i]].length);
      return keys.length && isFinite(min) ? min : 0;
    }

    function sensors() {
      return live().map(Number).sort(function (a, b) { return a - b; });
    }

    function done() {
      var keys = live();
      if (!keys.length) return false;
      return keys.every(function (k) { return series[k].length >= target; });
    }

    // Channels trimmed to the same length, median removed, ready for CSV.
    function build() {
      var n = Math.min(length(), target);
      var names = sensors();
      var channels = names.map(function (sensor) {
        var values = series[sensor].slice(0, n);
        var baseline = median(values);
        return {
          name: 'Sensor ' + sensor,
          values: values.map(function (v) { return v - baseline; })
        };
      });
      return {
        channels: channels,
        samples: n,
        seconds: n / SAMPLE_RATE_HZ,
        filledSamples: filled,
        lostBursts: lostBursts
      };
    }

    return {
      add: add,
      done: done,
      length: length,
      sensors: sensors,
      build: build,
      target: target
    };
  }

  function median(values) {
    if (!values.length) return 0;
    var copy = values.slice().sort(function (a, b) { return a - b; });
    var mid = copy.length >> 1;
    return copy.length % 2 ? copy[mid] : (copy[mid - 1] + copy[mid]) / 2;
  }

  // One header row of channel names, then one row per sample.
  function toCsv(channels) {
    if (!channels.length) return '';
    var n = channels[0].values.length;
    var lines = [channels.map(function (c) { return c.name; }).join(',')];
    for (var i = 0; i < n; i++) {
      var row = new Array(channels.length);
      for (var c = 0; c < channels.length; c++) {
        row[c] = channels[c].values[i].toFixed(3);
      }
      lines.push(row.join(','));
    }
    return lines.join('\n') + '\n';
  }

  var api = {
    SAMPLE_RATE_HZ: SAMPLE_RATE_HZ,
    createCapture: createCapture,
    median: median,
    toCsv: toCsv
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.MYOCAPTURE = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
