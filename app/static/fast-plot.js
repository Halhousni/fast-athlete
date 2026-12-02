/* Where the fatigue started: the plane, the median-frequency line, the onset.
 *
 * One card on the result screen, one channel at a time. Everything except
 * render() is pure, so node --test can check the geometry without a DOM. Every
 * number comes from result.strip; nothing here is tied to a recording.
 *
 * Colour comes in from the caller, read from the app's CSS tokens at paint time,
 * so the light theme is drawn as a light theme.
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FastPlot = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const ASPECT = 2.4;
  const PAD = { left: 26, right: 6, top: 8, bottom: 22 };
  const HZ_TICKS = [5, 15, 25, 35];
  const EDGE_S = 0.5;
  const WORD = { green: 'ready', amber: 'go easy', red: 'rest' };

  function layout(cssW) {
    const width = Math.round(cssW);
    const height = Math.max(96, Math.min(220, Math.round(width / ASPECT)));
    return {
      cssW: width,
      cssH: height,
      plot: {
        x: PAD.left,
        y: PAD.top,
        w: Math.max(1, width - PAD.left - PAD.right),
        h: Math.max(1, height - PAD.top - PAD.bottom),
      },
    };
  }

  function geometry(width, height, channel) {
    const p = PAD;
    const inner = {
      x: p.left,
      y: p.top,
      w: Math.max(1, width - p.left - p.right),
      h: Math.max(1, height - p.top - p.bottom),
    };
    const f0 = channel.f0;
    const f1 = channel.f1 > channel.f0 ? channel.f1 : channel.f0 + 1;
    const seconds = channel.seconds > 0 ? channel.seconds : 1;
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    return {
      inner,
      width,
      height,
      xOf(sec) { return inner.x + clamp(sec / seconds, 0, 1) * inner.w; },
      yOf(hz) {
        const t = clamp((hz - f0) / (f1 - f0), 0, 1);
        return inner.y + (1 - t) * inner.h;
      },
    };
  }

  function ticksHz(f0, f1) {
    return HZ_TICKS.filter((hz) => hz >= f0 && hz <= f1);
  }

  function ticksSeconds(seconds, plotW) {
    const base = plotW >= 250 ? [0, 10, 20, 30] : [0, 15, 30];
    const kept = base.filter((s) => s <= seconds);
    if (!kept.length) kept.push(0);
    const last = kept[kept.length - 1];
    if (seconds - last > 3) kept.push(Math.round(seconds));
    return kept;
  }

  // Median smoothing over a window of columns. Interior holes are bridged; a
  // hole at either end stays a hole, so the line never runs past the data.
  function smooth(series, k) {
    const out = new Array(series.length).fill(null);
    const half = Math.floor((k || 7) / 2);
    const finite = (v) => v !== null && v !== undefined && Number.isFinite(v);
    for (let i = 0; i < series.length; i++) {
      const window = [];
      let before = false;
      let after = false;
      for (let j = Math.max(0, i - half); j <= Math.min(series.length - 1, i + half); j++) {
        if (!finite(series[j])) continue;
        window.push(series[j]);
        if (j < i) before = true;
        if (j > i) after = true;
      }
      if (window.length && (finite(series[i]) || (before && after))) {
        window.sort((a, b) => a - b);
        out[i] = window[Math.floor(window.length / 2)];
      }
    }
    return out;
  }

  const isNum = (v) => v !== null && v !== undefined && Number.isFinite(v);

  function bracket(channel, geo) {
    if (!isNum(channel.onset_s)) return null;
    const end = isNum(channel.confirmed_s) ? channel.confirmed_s : channel.onset_s;
    const x1 = geo.xOf(channel.onset_s);
    const x2 = geo.xOf(end);
    return { x1, x2: Math.max(x2, x1 + 2), seconds: end };
  }

  function stopMark(channel, geo) {
    if (!isNum(channel.stop_s)) return null;
    if (channel.stop_s >= channel.seconds) return null;
    return { x: geo.xOf(channel.stop_s) };
  }

  // Fade the first and last half second, where the transform's edges smear.
  function columnAlpha(col, cols, seconds) {
    const n = Math.max(1, Math.round(EDGE_S * cols / (seconds || 1)));
    if (col < n) return (col + 0.5) / n;
    if (col >= cols - n) return (cols - col - 0.5) / n;
    return 1;
  }

  // The one grey check. A grey result has a strip too, so testing for the strip
  // is not enough: it would draw a plane for a muscle that could not be read.
  function readState(channel) {
    const reason = channel.tip || '';
    if (!channel || channel.status === 'grey' || !channel.status) return { draw: false, reason };
    if (typeof channel.grid !== 'string' || !channel.grid.length) return { draw: false, reason };
    if (!(channel.cols > 0) || !(channel.rows > 0)) return { draw: false, reason };
    if (!Array.isArray(channel.mdf) || channel.mdf.length !== channel.cols) {
      return { draw: false, reason };
    }
    return { draw: true, reason: '' };
  }

  function caption(channel, opts) {
    const options = opts || {};
    if (options.sample) {
      return { text: 'Sample data, dimmed. No onset is marked on a sample.', tone: null };
    }
    const stopped = stopMark(channel, { xOf: () => 0 }) ? 1 : 0;
    const tail = stopped ? ` Stopped at ${Math.round(channel.stop_s)} s.` : '';
    if (!isNum(channel.onset_s)) {
      return { text: 'Steady through the hold. The line does not fall.' + tail, tone: null };
    }
    return {
      text: `Started tiring ${Math.round(channel.onset_s)} s in.${tail}`,
      tone: channel.status,
    };
  }

  function aria(channel, opts) {
    const options = opts || {};
    const name = channel.name || channel.id || 'Muscle';
    const parts = [`${name} signal over ${Math.round(channel.seconds)} seconds.`];
    if (options.sample) parts.push('This is the sample recording.');
    if (isNum(channel.mdf_start) && isNum(channel.mdf_end)) {
      // "went", not "fell": the median frequency can rise, and the label should
      // not tell the reader which way it went before it says the numbers.
      parts.push(`Median frequency went from ${Number(channel.mdf_start).toFixed(1)} to `
        + `${Number(channel.mdf_end).toFixed(1)} hertz.`);
    }
    parts.push(isNum(channel.onset_s)
      ? `Fatigue started ${Number(channel.onset_s).toFixed(1)} seconds in.`
      : 'No fatigue started.');
    if (stopMark(channel, { xOf: () => 0 })) parts.push('The hold was stopped early.');
    parts.push(WORD[channel.status] ? `${WORD[channel.status]}.` : 'No reading.');
    return parts.join(' ');
  }

  // ── drawing ─────────────────────────────────────────────────────────────────

  function rgb(hex) {
    const clean = String(hex || '').trim().replace('#', '');
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
    const n = parseInt(full, 16);
    if (!Number.isFinite(n)) return [136, 136, 136];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function rgba(hex, alpha) {
    const [r, g, b] = rgb(hex);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  function decode(grid) {
    const binary = atob(grid);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function planeCanvas(channel, colours, sample) {
    const bytes = decode(channel.grid);
    const { cols, rows, seconds } = channel;
    const off = document.createElement('canvas');
    off.width = cols;
    off.height = rows;
    const ctx = off.getContext('2d');
    const img = ctx.createImageData(cols, rows);
    const from = rgb(colours.surface);
    const to = rgb(colours.text);
    for (let r = 0; r < rows; r++) {
      const row = rows - 1 - r;                      // high frequency at the top
      for (let c = 0; c < cols; c++) {
        const v = bytes[row * cols + c] / 255;
        const alpha = columnAlpha(c, cols, seconds);
        const i = (r * cols + c) * 4;
        img.data[i] = from[0] + v * (to[0] - from[0]);
        img.data[i + 1] = from[1] + v * (to[1] - from[1]);
        img.data[i + 2] = from[2] + v * (to[2] - from[2]);
        img.data[i + 3] = Math.round(255 * alpha);
      }
    }
    ctx.putImageData(img, 0, 0);
    return off;
  }

  function render(canvas, channel, opts) {
    const options = opts || {};
    const state = readState(channel);
    if (!state.draw) return null;
    const width = options.width !== undefined ? options.width : canvas.clientWidth;
    if (!(width >= 120)) return null;

    const colours = options.colours || {
      surface: '#16161F', text: '#F2EFE8', text2: '#A9A7B0', text3: '#8C8A94',
      line: '#2A2A38', verdict: '#7A7885',
    };
    const sample = !!options.sample;
    const { cssW, cssH } = layout(width);
    const dpr = Math.min(2, options.dpr || 1);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.height = `${cssH}px`;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    const geo = geometry(cssW, cssH, channel);
    const { inner } = geo;

    ctx.save();
    ctx.globalAlpha = 0.62 * (sample ? 0.45 : 1);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(planeCanvas(channel, colours, sample), inner.x, inner.y, inner.w, inner.h);
    ctx.restore();

    // The window the verdict compares against.
    const baseX = geo.xOf(isNum(channel.baseline_s) ? channel.baseline_s : 0);
    ctx.fillStyle = rgba(colours.text, 0.05);
    ctx.fillRect(inner.x, inner.y, baseX - inner.x, inner.h);
    ctx.strokeStyle = rgba(colours.text, 0.20);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(baseX) + 0.5, inner.y);
    ctx.lineTo(Math.round(baseX) + 0.5, inner.y + inner.h);
    ctx.stroke();

    ctx.strokeStyle = colours.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(inner.x + 0.5, inner.y + 0.5, inner.w - 1, inner.h - 1);

    // The line the athlete reads: surface underneath, text on top.
    const series = smooth(channel.mdf, 7);
    ctx.save();
    ctx.globalAlpha = sample ? 0.45 : 1;
    ctx.lineJoin = 'round';
    [{ c: colours.surface, w: 4 }, { c: colours.text, w: 1.6 }].forEach((pass) => {
      ctx.beginPath();
      let started = false;
      series.forEach((value, i) => {
        if (!isNum(value)) { started = false; return; }
        const x = geo.xOf((i + 0.5) * channel.seconds / channel.cols);
        const y = geo.yOf(value);
        if (!started) { ctx.moveTo(x, y); started = true; } else { ctx.lineTo(x, y); }
      });
      ctx.strokeStyle = pass.c;
      ctx.lineWidth = pass.w;
      ctx.stroke();
    });
    ctx.restore();

    const mark = sample ? null : bracket(channel, geo);
    if (mark) {
      ctx.fillStyle = rgba(colours.verdict, 0.18);
      ctx.fillRect(mark.x1, inner.y, mark.x2 - mark.x1, inner.h);
      ctx.strokeStyle = colours.verdict;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(mark.x1 + 0.5, inner.y);
      ctx.lineTo(mark.x1 + 0.5, inner.y + inner.h);
      ctx.moveTo(mark.x2 - 0.5, inner.y);
      ctx.lineTo(mark.x2 - 0.5, inner.y + inner.h);
      ctx.stroke();
    }

    const stop = sample ? null : stopMark(channel, geo);
    if (stop) {
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = rgba(colours.text, 0.55);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(stop.x + 0.5, inner.y);
      ctx.lineTo(stop.x + 0.5, inner.y + inner.h);
      ctx.stroke();
      ctx.restore();
    }

    const font = '11px ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = colours.text3;
    ctx.textAlign = 'right';
    ticksHz(channel.f0, channel.f1).forEach((hz) => {
      ctx.fillText(String(hz), inner.x - 5, geo.yOf(hz));
    });

    // Seconds along the bottom. The onset word takes priority, so a number that
    // would collide with it is skipped rather than overprinted.
    const times = ticksSeconds(channel.seconds, inner.w);
    const labelY = inner.y + inner.h + 11;
    const words = [];
    if (mark) {
      const label = 'onset';
      const half = ctx.measureText(label).width / 2 + 4;
      const cx = Math.min(inner.x + inner.w - half, Math.max(inner.x + half, (mark.x1 + mark.x2) / 2));
      words.push({ text: label, x: cx, half });
    }
    if (stop) {
      ctx.textAlign = 'right';
      ctx.fillStyle = colours.text2;
      ctx.fillText('stopped', stop.x - 4, inner.y + 6);
    }
    ctx.textBaseline = 'top';
    ctx.fillStyle = colours.text3;
    times.forEach((sec, i) => {
      const text = `${sec} s`;
      const w = ctx.measureText(text).width;
      let x = geo.xOf(sec);
      let align = 'center';
      if (i === 0) { align = 'left'; x = inner.x; }
      if (i === times.length - 1) { align = 'right'; x = inner.x + inner.w; }
      const left = align === 'center' ? x - w / 2 : (align === 'left' ? x : x - w);
      const right = left + w;
      const clash = words.some((word) => !(right < word.x - word.half || left > word.x + word.half));
      if (clash) return;
      ctx.textAlign = align;
      ctx.fillText(text, x, labelY);
    });

    if (mark) {
      const word = words[0];
      ctx.textAlign = 'center';
      ctx.fillStyle = colours.verdict;
      ctx.font = `600 ${font}`;
      ctx.fillText('onset', word.x, labelY);
    }

    ctx.font = font;
    ctx.fillStyle = colours.text2;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('start', inner.x + 4, inner.y + 3);

    if (sample) {
      ctx.fillStyle = colours.text3;
      ctx.textAlign = 'right';
      ctx.fillText('SAMPLE', inner.x + inner.w - 4, inner.y + 3);
    }

    canvas.setAttribute('aria-label', aria(channel, options));
    return { cssW, cssH };
  }

  return {
    ASPECT, PAD, HZ_TICKS, EDGE_S, WORD,
    layout, geometry, ticksHz, ticksSeconds, smooth,
    bracket, stopMark, columnAlpha, readState, caption, aria, render,
  };
});
