/*
 * Live MYOblue input in the browser, through the Web Serial API.
 *
 * What it does:
 *  - The athlete clicks "Connect sensor" once and grants the port. After that,
 *    the browser reopens the port when the device is plugged in, with no click.
 *  - Bytes go through MYOBLUE (the decoder) while the port is open, so the
 *    status line can show which sensors are sending and their battery.
 *  - "Start capture" records about 30 seconds. The recording is turned into a
 *    CSV file and handed to the normal upload path, so the rest of the app
 *    (channel matching, the analysis) is unchanged.
 *
 * Needs Chrome or Edge on a secure connection (https, or localhost).
 * Depends on myoblue-decoder.js and myoblue-capture.js, loaded first.
 */
(function (root) {
  'use strict';

  var SECONDS = 30;
  var MIN_SECONDS = 15;
  var BUFFER_BYTES = 16384;
  var SEEN_WINDOW_MS = 2000;
  var TICK_MS = 250;

  var els = {};
  var onCaptured = null;
  var state = {
    port: null,
    open: false,
    decoder: null,
    reader: null,
    recording: false,
    capture: null,
    lastSeen: {},     // sensor -> ms timestamp of its last burst
    battery: {},      // sensor -> volts
    timer: null
  };

  function supported() {
    return typeof navigator !== 'undefined' && 'serial' in navigator &&
      typeof window !== 'undefined' && window.isSecureContext;
  }

  function setStatus(text) { if (els.status) els.status.textContent = text; }
  function setNote(text) { if (els.note) els.note.textContent = text || ''; }

  function updateButtons() {
    if (els.connect) els.connect.hidden = state.open;
    if (els.capture) {
      els.capture.hidden = !state.open;
      els.capture.disabled = !state.open;
      els.capture.textContent = state.recording
        ? 'Stop capture'
        : 'Start ' + SECONDS + ' s capture';
    }
  }

  function sensorsSeenRecently() {
    var now = Date.now();
    return Object.keys(state.lastSeen)
      .map(Number)
      .filter(function (s) { return now - state.lastSeen[s] < SEEN_WINDOW_MS; })
      .sort(function (a, b) { return a - b; });
  }

  function describe() {
    if (!state.open) return null;
    var seen = sensorsSeenRecently();
    if (!seen.length) return 'Connected. Waiting for the sensor to send data…';
    var parts = seen.map(function (s) {
      var v = state.battery[s];
      return 'sensor ' + s + (v !== undefined ? ' (' + v.toFixed(2) + ' V)' : '');
    });
    return 'Connected. Sending: ' + parts.join(', ') + '.';
  }

  function tick() {
    if (state.recording && state.capture) {
      var secs = state.capture.length() / MYOBLUE.SAMPLE_RATE_HZ;
      setStatus('Recording ' + secs.toFixed(1) + ' of ' + SECONDS + ' s from sensor' +
        (state.capture.sensors().length === 1 ? ' ' : 's ') + state.capture.sensors().join(', ') + '.');
      return;
    }
    var text = describe();
    if (text) setStatus(text);
  }

  function startTimer() {
    if (!state.timer) state.timer = setInterval(tick, TICK_MS);
  }

  function stopTimer() {
    if (state.timer) { clearInterval(state.timer); state.timer = null; }
  }

  function handleBytes(bytes) {
    var frames = state.decoder.push(bytes);
    for (var i = 0; i < frames.length; i++) {
      var f = frames[i];
      state.lastSeen[f.sensor] = Date.now();
      state.battery[f.sensor] = f.battery;
      if (state.recording && state.capture) state.capture.add(f);
    }
    if (state.recording && state.capture && state.capture.done()) finishCapture();
  }

  async function readLoop(port) {
    try {
      while (port.readable && state.port === port) {
        var reader = port.readable.getReader();
        state.reader = reader;
        try {
          while (true) {
            var result = await reader.read();
            if (result.done) break;
            if (result.value && result.value.length) handleBytes(result.value);
          }
        } catch (error) {
          // A buffer overrun, framing or parity error leaves port.readable in
          // place: release the lock so the loop can take a new reader. A lost
          // device sets readable to null and ends the loop.
        } finally {
          try { reader.releaseLock(); } catch (e) { /* already released */ }
          if (state.reader === reader) state.reader = null;
        }
      }
    } catch (error) {
      // A read error means the port went away. The teardown below handles it.
    }
    if (state.port === port) {
      closeState('The sensor was disconnected.');
    }
  }

  async function openPort(port, quiet) {
    if (state.open || state.port) return;
    state.port = port;
    state.decoder = MYOBLUE.createDecoder();
    state.lastSeen = {};
    state.battery = {};
    try {
      await port.open({ baudRate: MYOBLUE.BAUD_RATE, bufferSize: BUFFER_BYTES });
      await port.setSignals({ dataTerminalReady: true, requestToSend: true });
    } catch (error) {
      try { await port.close(); } catch (e) { /* not open */ }
      state.port = null;
      if (!quiet) {
        setNote('Could not open the sensor (' + error.message +
          '). Close any other app or tab that is using it, then try again.');
      } else {
        setStatus('No sensor connected.');
      }
      updateButtons();
      return;
    }
    state.open = true;
    setNote('');
    updateButtons();
    startTimer();
    tick();
    readLoop(port);
  }

  function closeState(message) {
    var wasRecording = state.recording;
    state.recording = false;
    state.capture = null;
    var reader = state.reader;
    state.reader = null;
    var port = state.port;
    state.port = null;
    state.open = false;
    // The port can only close once the reader has let go of its stream.
    var released = reader ? reader.cancel().catch(function () { /* already closed */ })
                          : Promise.resolve();
    if (port) {
      released.then(function () { return port.close(); })
        .catch(function () { /* already gone */ });
    }
    stopTimer();
    setStatus(message);
    setNote(wasRecording ? 'The capture was discarded because the sensor was disconnected.' : '');
    updateButtons();
  }

  function startCapture() {
    if (!state.open || state.recording) return;
    state.capture = MYOCAPTURE.createCapture({ seconds: SECONDS });
    state.recording = true;
    setNote('');
    updateButtons();
    tick();
  }

  function stopCapture() {
    if (!state.recording || !state.capture) return;
    var secs = state.capture.length() / MYOBLUE.SAMPLE_RATE_HZ;
    if (secs < MIN_SECONDS) {
      setNote('Hold for at least ' + MIN_SECONDS + ' seconds before stopping. ' +
        'The capture is still running.');
      return;
    }
    finishCapture();
  }

  function finishCapture() {
    var built = state.capture.build();
    state.recording = false;
    state.capture = null;
    updateButtons();
    tick();

    if (!built.channels.length || built.samples < MIN_SECONDS * MYOBLUE.SAMPLE_RATE_HZ) {
      setNote('Not enough data to analyse. Try a longer capture.');
      return;
    }

    var stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    var file = new File([MYOCAPTURE.toCsv(built.channels)],
      'myoblue-' + stamp + '.csv', { type: 'text/csv' });
    var parts = ['Captured ' + built.seconds.toFixed(1) + ' s from ' +
      built.channels.length + ' sensor' + (built.channels.length === 1 ? '' : 's') + '.'];
    if (built.lostBursts) {
      parts.push(built.lostBursts + ' lost burst' + (built.lostBursts === 1 ? '' : 's') +
        ' filled by interpolation.');
    }
    setNote(parts.join(' '));
    if (onCaptured) onCaptured(file, built);
  }

  function requestAndOpen() {
    // Called from the click handler, so the browser allows the chooser.
    navigator.serial.requestPort().then(function (port) {
      openPort(port, false);
    }, function (error) {
      // NotFoundError is the athlete closing the chooser. Anything else is shown.
      if (error && error.name !== 'NotFoundError') {
        setNote('The sensor could not be selected: ' + error.message);
      }
    });
  }

  function init(options) {
    onCaptured = (options && options.onCaptured) || null;
    els = {
      status: document.getElementById('sensor-status'),
      note: document.getElementById('sensor-note'),
      connect: document.getElementById('sensor-connect'),
      capture: document.getElementById('sensor-capture')
    };
    if (!els.status) return;

    if (!supported()) {
      setStatus('Connecting a sensor needs Chrome or Edge on a secure connection (https).');
      if (els.connect) els.connect.hidden = true;
      if (els.capture) els.capture.hidden = true;
      return;
    }

    if (els.connect) els.connect.addEventListener('click', requestAndOpen);
    if (els.capture) els.capture.addEventListener('click', function () {
      if (state.recording) stopCapture(); else startCapture();
    });

    // Plugging in a device the athlete has already allowed reopens it here.
    navigator.serial.addEventListener('connect', function (event) {
      if (!state.open && !state.port && event.target) openPort(event.target, true);
    });
    navigator.serial.addEventListener('disconnect', function (event) {
      if (state.port && event.target === state.port) {
        closeState('The sensor was unplugged.');
      }
    });

    // A device that is already plugged in and allowed opens without a click.
    navigator.serial.getPorts().then(function (ports) {
      if (ports.length && !state.open && !state.port) openPort(ports[0], true);
    }, function () { /* no permission state yet */ });

    setStatus('No sensor connected. Plug the MYOblue device in, then connect it.');
    updateButtons();
  }

  var api = { init: init, SECONDS: SECONDS, MIN_SECONDS: MIN_SECONDS };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.MYOLIVE = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
