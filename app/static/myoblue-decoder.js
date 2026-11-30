/*
 * MYOblue serial decoder.
 *
 * The MYOblue sensors share one serial port at 1,000,000 baud. The stream is a
 * sequence of 246-byte bursts, one per sensor send, and each sensor sends about
 * 8.4 bursts per second at 1 kHz:
 *
 *   bytes 0-1   preamble (not used by the decoder; 0xFF 0xFF in the reference GUI)
 *   byte  2     sensor number, 1 to 8
 *   bytes 3-5   message counter, 24-bit little-endian
 *   bytes 6-7   battery ADC, little-endian
 *   bytes 8-245 119 samples, uint16 little-endian
 *
 * The framing comes from the reference GUI (ELEMYO MYOBLUE-GUI, readFromSerial).
 * The preamble is not relied on: the decoder finds the frame boundary by
 * requiring several consecutive bursts to carry a valid sensor number, so a
 * noisy start or a corrupted byte costs a few bursts, not the session.
 *
 * Use it from the page as the global MYOBLUE, or from Node as a module.
 */
(function (root) {
  'use strict';

  var FRAME_BYTES = 246;
  var SAMPLES_PER_FRAME = 119;
  var SENSOR_MAX = 8;
  var SYNC_FRAMES = 6;          // consecutive valid bursts needed to lock on (~0.1 s of traffic)
  var COUNTER_MOD = 0x1000000;  // 24-bit counter
  var BATTERY_SCALE = 0.6 * 6 * 2 / 16384; // as in the reference GUI

  function sensorOk(buf, at) {
    var s = buf[at + 2];
    return s >= 1 && s <= SENSOR_MAX;
  }

  // True when the bursts starting at `start` look like a stream of frames.
  function lockedAt(buf, start) {
    for (var k = 0; k < SYNC_FRAMES; k++) {
      if (!sensorOk(buf, start + k * FRAME_BYTES)) return false;
    }
    return true;
  }

  function parseFrame(buf, at) {
    var view = new DataView(buf.buffer, buf.byteOffset + at, FRAME_BYTES);
    var samples = new Uint16Array(SAMPLES_PER_FRAME);
    for (var i = 0; i < SAMPLES_PER_FRAME; i++) {
      samples[i] = view.getUint16(8 + 2 * i, true);
    }
    var battRaw = view.getUint16(6, true);
    return {
      sensor: view.getUint8(2),
      counter: view.getUint8(3) | (view.getUint8(4) << 8) | (view.getUint8(5) << 16),
      battery: Math.round(battRaw * BATTERY_SCALE * 100) / 100, // volts
      samples: samples,
      lost: 0 // filled in by the decoder from the counter
    };
  }

  function createDecoder() {
    var pending = new Uint8Array(0);
    var synced = false;
    var lastCounter = {};   // sensor -> last counter seen
    var stats = { frames: 0, skippedBytes: 0, resyncs: 0, lostBursts: 0 };

    function append(chunk) {
      var merged = new Uint8Array(pending.length + chunk.length);
      merged.set(pending, 0);
      merged.set(chunk, pending.length);
      pending = merged;
    }

    function drop(n) {
      pending = pending.slice(n);
      stats.skippedBytes += n;
    }

    function track(frame) {
      var last = lastCounter[frame.sensor];
      if (last !== undefined) {
        var delta = (frame.counter - last + COUNTER_MOD) % COUNTER_MOD;
        // A delta of 0 or a huge jump is a counter reset or a repeat: no loss count.
        if (delta >= 2 && delta < 1000) {
          frame.lost = delta - 1;
          stats.lostBursts += frame.lost;
        }
      }
      lastCounter[frame.sensor] = frame.counter;
    }

    // Find the offset (0..245) at which the stream locks, or -1 if none is
    // found yet. Only offsets with enough bytes for the full lock window count.
    function findLock() {
      var need = FRAME_BYTES * SYNC_FRAMES;
      for (var off = 0; off < FRAME_BYTES; off++) {
        if (off + need > pending.length) break;
        if (lockedAt(pending, off)) return off;
      }
      return -1;
    }

    function push(chunk) {
      var out = [];
      if (chunk && chunk.length) append(chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk));

      while (true) {
        if (!synced) {
          var off = findLock();
          if (off < 0) {
            // Not enough bytes yet to decide, or the stream is not framed here.
            // Keep at most a full window of lookahead and slide one byte at a time
            // once there is enough data to be sure.
            if (pending.length >= FRAME_BYTES * (SYNC_FRAMES + 1)) {
              drop(1);
              continue;
            }
            break;
          }
          if (off > 0) drop(off);
          synced = true;
          stats.resyncs++;
        }

        if (pending.length < FRAME_BYTES) break;

        if (!sensorOk(pending, 0)) {
          // Lost the boundary mid-stream: go back to searching.
          synced = false;
          continue;
        }

        var frame = parseFrame(pending, 0);
        pending = pending.slice(FRAME_BYTES);
        track(frame);
        stats.frames++;
        out.push(frame);
      }
      return out;
    }

    return {
      push: push,
      stats: function () { return Object.assign({}, stats, { synced: synced }); },
      reset: function () {
        pending = new Uint8Array(0);
        synced = false;
        lastCounter = {};
        stats = { frames: 0, skippedBytes: 0, resyncs: 0, lostBursts: 0 };
      }
    };
  }

  var api = {
    FRAME_BYTES: FRAME_BYTES,
    SAMPLES_PER_FRAME: SAMPLES_PER_FRAME,
    BAUD_RATE: 1000000,
    SAMPLE_RATE_HZ: 1000,
    createDecoder: createDecoder
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.MYOBLUE = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
