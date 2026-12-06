/*
 * Live MYOblue input in the browser, through the Web Serial API.
 *
 * What it does:
 *  - The athlete clicks "Connect sensor" once and grants the port. After that,
 *    the browser reopens the port when the device is plugged in, with no click.
 *  - While the port is open the card shows the signal itself: a rolling trace,
 *    its RMS and its peak-to-peak, the burst rate and the battery. That is the
 *    live view; without it the athlete is recording blind.
 *  - The athlete says which muscle the sensor sits on, and the capture is
 *    labelled with it, so the analysis names the muscle instead of "Sensor 1".
 *  - "Start capture" records about 30 seconds. The recording is turned into a
 *    CSV file and handed to the normal upload path, so the rest of the app
 *    (channel matching, the analysis) is unchanged.
 *
 * Needs a browser with Web Serial, on https or localhost.
 * Depends on myoblue-decoder.js, myoblue-scope.js and myoblue-capture.js.
 */
(function (root) {
  'use strict';

  var SECONDS = 30;
  var MIN_SECONDS = 15;
  var BUFFER_BYTES = 16384;
  var SEEN_WINDOW_MS = 2000;
  var TICK_MS = 250;
  var SCOPE_MS = 100;
  var RATE_WINDOW_MS = 1000;
  var STORE_MUSCLE = 'fast.muscle';

  // The muscles FAST Athlete can analyse, grouped the way the body card groups
  // them. `name` is also the channel label written into the capture, and the
  // server matches on it (see MUSCLE_ALIASES in ingest.py).
  var MUSCLES = [
    { code: 'VL', name: 'Vastus lateralis', side: 'Front' },
    { code: 'VM', name: 'Vastus medialis', side: 'Front' },
    { code: 'RF', name: 'Rectus femoris', side: 'Front' },
    { code: 'TA', name: 'Tibialis anterior', side: 'Front' },
    { code: 'MD', name: 'Middle deltoid', side: 'Front' },
    { code: 'BB', name: 'Biceps brachii', side: 'Front' },
    { code: 'BR', name: 'Brachioradialis', side: 'Front' },
    { code: 'FCR', name: 'Flexor carpi radialis', side: 'Front' },
    { code: 'ECR', name: 'Extensor carpi radialis', side: 'Front' },
    { code: 'FDI', name: 'First dorsal interosseous', side: 'Front' },
    { code: 'FDS', name: 'Flexor digitorum superficialis', side: 'Front' },
    { code: 'BF', name: 'Biceps femoris', side: 'Back' },
    { code: 'ST', name: 'Semitendinosus', side: 'Back' },
    { code: 'GM', name: 'Gastrocnemius medialis', side: 'Back' },
    { code: 'GL', name: 'Gastrocnemius lateralis', side: 'Back' }
  ];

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
    timer: null,
    scopeTimer: null,
    scope: null,
    scopeSensor: null,  // the sensor the live view and the label belong to
    dirty: false,
    arrivals: [],       // {t, n} per burst, for the samples/second readout
    demoTimer: null,
    demoTick: 0
  };

  function supported() {
    return typeof navigator !== 'undefined' && 'serial' in navigator &&
      typeof window !== 'undefined' && window.isSecureContext;
  }

  function setStatus(text) { if (els.status) els.status.textContent = text; }
  function setNote(text) { if (els.note) els.note.textContent = text || ''; }

  function chosenMuscle() {
    var code = els.muscle && els.muscle.value;
    for (var i = 0; i < MUSCLES.length; i++) if (MUSCLES[i].code === code) return MUSCLES[i];
    return null;
  }

  function muscleName() {
    var m = chosenMuscle();
    return m ? m.name : '';
  }

  function fillMuscleChoices() {
    if (!els.muscle) return;
    var groups = {};
    MUSCLES.forEach(function (m) {
      if (!groups[m.side]) {
        groups[m.side] = document.createElement('optgroup');
        groups[m.side].label = m.side;
        els.muscle.appendChild(groups[m.side]);
      }
      var option = document.createElement('option');
      option.value = m.code;
      option.textContent = m.name;
      groups[m.side].appendChild(option);
    });
    var saved = null;
    try { saved = window.localStorage.getItem(STORE_MUSCLE); } catch (e) { /* private mode */ }
    if (saved && MUSCLES.some(function (m) { return m.code === saved; })) {
      els.muscle.value = saved;
    }
    els.muscle.addEventListener('change', function () {
      try { window.localStorage.setItem(STORE_MUSCLE, els.muscle.value); } catch (e) { /* ignore */ }
      updateLive();
    });
  }

  function updateButtons() {
    if (els.connect) els.connect.hidden = state.open;
    if (els.capture) {
      els.capture.hidden = !state.open;
      els.capture.disabled = !state.open;
      els.capture.textContent = state.recording
        ? 'Stop capture'
        : 'Start ' + SECONDS + ' s capture';
    }
    if (els.live) els.live.hidden = !state.open;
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
    if (state.demoTimer) return 'Demo signal. No sensor is connected.';
    var seen = sensorsSeenRecently();
    if (!seen.length) return 'Connected. Waiting for the sensor to send data…';
    var parts = seen.map(function (s) {
      var v = state.battery[s];
      return 'sensor ' + s + (v !== undefined ? ' (' + v.toFixed(2) + ' V)' : '');
    });
    return 'Connected. Sending: ' + parts.join(', ') + '.';
  }

  function rateNow() {
    var cut = Date.now() - RATE_WINDOW_MS;
    var total = 0;
    for (var i = state.arrivals.length - 1; i >= 0; i--) {
      if (state.arrivals[i].t < cut) break;
      total += state.arrivals[i].n;
    }
    return total;
  }

  function updateLive() {
    if (!state.open || !els.live) return;
    var sensor = state.scopeSensor;
    var seen = sensorsSeenRecently();

    if (els.liveName) {
      els.liveName.textContent = sensor === null ? 'No data yet'
        : 'Sensor ' + sensor + (muscleName() ? ' · ' + muscleName() : '');
    }
    if (els.batt) {
      var volts = sensor !== null ? state.battery[sensor] : undefined;
      els.batt.textContent = volts !== undefined ? volts.toFixed(2) + ' V' : '—';
    }
    if (els.dot) {
      els.dot.classList.toggle('is-live', seen.length > 0);
    }
    if (!state.scope) return;

    var recent = state.scope.values(600);
    if (els.rms) els.rms.textContent = recent.length ? Math.round(MYOSCOPE.rms(recent)) : '—';
    if (els.peak) els.peak.textContent = recent.length ? Math.round(MYOSCOPE.swing(recent)) : '—';
    if (els.rate) els.rate.textContent = recent.length ? String(rateNow()) : '—';

    if (state.dirty) {
      state.dirty = false;
      state.scope.draw();
    }
  }

  function tick() {
    var text = describe();
    if (state.recording && state.capture) {
      var secs = state.capture.length() / MYOBLUE.SAMPLE_RATE_HZ;
      text = 'Recording ' + secs.toFixed(1) + ' of ' + SECONDS + ' s from sensor' +
        (state.capture.sensors().length === 1 ? ' ' : 's ') + state.capture.sensors().join(', ') +
        (muscleName() ? ' (' + muscleName() + ')' : '') + '.';
    }
    if (text) setStatus(text);
    updateLive();
  }

  function startTimer() {
    if (!state.timer) state.timer = setInterval(tick, TICK_MS);
    if (!state.scopeTimer && state.scope) {
      state.scopeTimer = setInterval(function () {
        if (state.dirty) {
          state.dirty = false;
          state.scope.draw();
        }
      }, SCOPE_MS);
    }
  }

  function stopTimer() {
    if (state.timer) { clearInterval(state.timer); state.timer = null; }
    if (state.scopeTimer) { clearInterval(state.scopeTimer); state.scopeTimer = null; }
  }

  function ingestFrames(frames) {
    var now = Date.now();
    for (var i = 0; i < frames.length; i++) {
      var f = frames[i];
      state.lastSeen[f.sensor] = now;
      state.battery[f.sensor] = f.battery;
      if (state.scopeSensor === null) state.scopeSensor = f.sensor;
      if (f.sensor === state.scopeSensor) {
        if (state.scope) {
          state.scope.push(f.samples);
          state.dirty = true;
        }
        state.arrivals.push({ t: now, n: f.samples.length });
      }
      if (state.recording && state.capture) state.capture.add(f);
    }
    // Keep a second and a bit of arrivals, no more.
    if (state.arrivals.length > 64) state.arrivals = state.arrivals.slice(-32);
    if (state.recording && state.capture && state.capture.done()) finishCapture();
  }

  function handleBytes(bytes) {
    ingestFrames(state.decoder.push(bytes));
  }

  // A synthetic burst: a resting floor with a contraction every two seconds, so
  // the live card can be checked, and the whole capture path exercised, before
  // a sensor is on the desk. Not a measurement; there is no sensor behind it.
  function demoFrame() {
    var n = MYOBLUE.SAMPLES_PER_FRAME;
    var samples = new Uint16Array(n);
    var phase = ((state.demoTick * n) / MYOBLUE.SAMPLE_RATE_HZ) % 2;
    var amp = phase < 0.6 ? 1100 : 90;
    for (var i = 0; i < n; i++) {
      samples[i] = 30000 + Math.round((Math.random() - 0.5) * 2 * amp);
    }
    return { sensor: 1, counter: state.demoTick++, battery: 3.62, samples: samples, lost: 0 };
  }

  function demo(on) {
    var want = on !== false;
    if (want && !state.demoTimer) {
      state.open = true;
      state.port = { demo: true };
      state.scopeSensor = 1;
      state.arrivals = [];
      state.demoTick = 0;
      if (state.scope) state.scope.reset();
      updateButtons();
      startTimer();
      setStatus('Demo signal. No sensor is connected.');
      state.demoTimer = setInterval(function () {
        ingestFrames([demoFrame()]);
        tick();
      }, MYOBLUE.SAMPLES_PER_FRAME);
      return true;
    }
    if (!want && state.demoTimer) {
      clearInterval(state.demoTimer);
      state.demoTimer = null;
      closeState('Demo stopped.');
      return false;
    }
    return !!state.demoTimer;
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
    state.scopeSensor = null;
    state.arrivals = [];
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
    if (state.scope) state.scope.reset();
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
    state.scopeSensor = null;
    state.arrivals = [];
    // The port can only close once the reader has let go of its stream.
    var released = reader ? reader.cancel().catch(function () { /* already closed */ })
                          : Promise.resolve();
    if (port && typeof port.close === 'function') {
      released.then(function () { return port.close(); })
        .catch(function () { /* already gone */ });
    }
    stopTimer();
    if (state.scope) { state.scope.clear(); state.dirty = false; }
    setStatus(message);
    setNote(wasRecording ? 'The capture was discarded because the sensor was disconnected.' : '');
    updateButtons();
  }

  function startCapture() {
    if (!state.open || state.recording) return;
    state.capture = MYOCAPTURE.createCapture({ seconds: SECONDS });
    state.recording = true;
    setNote(muscleName()
      ? 'Recording ' + muscleName() + '. Hold steady, then relax.'
      : 'Recording. Pick the muscle above so the check names it.');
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

  // Name the channels after the muscle the athlete picked, so the upload is
  // matched to it instead of arriving as "Sensor 1".
  // The header cell is the muscle code, not its full name: a single-column CSV
  // with a space in the header is read as space-separated, and "Vastus
  // lateralis" arrives as a channel called "Vastus". The server turns the code
  // back into the full name, and the file name carries the readable label.
  function labelChannels(built) {
    var muscle = chosenMuscle();
    if (!muscle || !built.channels.length) return;
    if (built.channels.length === 1) {
      built.channels[0].name = muscle.code;
      return;
    }
    built.channels.forEach(function (channel) {
      var n = Number(String(channel.name).replace(/[^0-9]/g, ''));
      if (n === state.scopeSensor) channel.name = muscle.code;
      else channel.name = 'Sensor_' + n;
    });
  }

  function finishCapture() {
    var built = state.capture.build();
    labelChannels(built);
    state.recording = false;
    state.capture = null;
    updateButtons();
    tick();

    if (!built.channels.length || built.samples < MIN_SECONDS * MYOBLUE.SAMPLE_RATE_HZ) {
      setNote('Not enough data to analyse. Try a longer capture.');
      return;
    }

    var stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    var slug = muscleName() ? muscleName().toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' : '';
    var file = new File([MYOCAPTURE.toCsv(built.channels)],
      'myoblue-' + slug + stamp + '.csv', { type: 'text/csv' });
    var parts = ['Captured ' + built.seconds.toFixed(1) + ' s from ' +
      built.channels.length + ' sensor' + (built.channels.length === 1 ? '' : 's') + '.'];
    if (muscleName()) parts.push('Muscle: ' + muscleName() + '.');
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
      capture: document.getElementById('sensor-capture'),
      live: document.getElementById('sensor-live'),
      scope: document.getElementById('sensor-scope'),
      muscle: document.getElementById('sensor-muscle'),
      liveName: document.getElementById('sensor-live-name'),
      batt: document.getElementById('sensor-batt'),
      rms: document.getElementById('sensor-rms'),
      peak: document.getElementById('sensor-peak'),
      rate: document.getElementById('sensor-rate'),
      dot: document.getElementById('sensor-dot')
    };
    if (!els.status) return;

    fillMuscleChoices();
    if (els.scope && window.MYOSCOPE) {
      state.scope = MYOSCOPE.createScope(els.scope, { seconds: 3, sampleRate: MYOBLUE.SAMPLE_RATE_HZ });
      if (typeof ResizeObserver !== 'undefined') {
        new ResizeObserver(function () { state.scope.resize(); state.scope.draw(); })
          .observe(els.scope);
      }
    }

    if (!supported()) {
      setStatus('This browser has no Web Serial API. Chrome, Edge or a Firefox ' +
        'build with Web Serial can connect a sensor, over https or on localhost.');
      if (els.connect) els.connect.hidden = true;
      if (els.capture) els.capture.hidden = true;
      if (els.live) els.live.hidden = true;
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

  var api = {
    init: init,
    SECONDS: SECONDS,
    MIN_SECONDS: MIN_SECONDS,
    MUSCLES: MUSCLES,
    // Development aid, called from the console: a synthetic signal so the live
    // card and the capture path can be checked without hardware on the desk.
    demo: demo
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.MYOLIVE = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
