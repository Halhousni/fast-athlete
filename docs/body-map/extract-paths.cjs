// Pull the MuscleMapJS anatomy path tables (MIT, v1.0.0) out of the vendored
// bundle without instantiating the widget: two arrays hold the front and the
// back view, each muscle as {slug, common[], left[], right[]} of SVG path data.
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', '..', 'app/static/vendor/musclemap.min.js');
let src = fs.readFileSync(file, 'utf8');

// expose the two dataset literals
const marks = [];
src = src.replace(/var V=\[\{slug:/, (m) => { marks.push('V'); return 'var V=globalThis.__FRONT=[{slug:'; });
src = src.replace(/var c1=\[\{slug:/, (m) => { marks.push('c1'); return 'var c1=globalThis.__BACK=[{slug:'; });
if (marks.join(',') !== 'V,c1') { console.error('dataset literals not found:', marks); process.exit(1); }

// the bundle only needs to be evaluated: the widget is never constructed
const body = src;

const sandbox = {
  window: {}, document: {}, devicePixelRatio: 1,
  Path2D: class {}, requestAnimationFrame: () => {}, console,
};
const fn = new Function(...Object.keys(sandbox), body);
fn(...Object.values(sandbox));

const front = globalThis.__FRONT;
const back = globalThis.__BACK;
if (!front || !back) { console.error('no data'); process.exit(1); }

function bbox(muscles) {
  let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9, n = 0;
  for (const m of muscles) for (const side of ['common', 'left', 'right']) for (const d of m[side] || []) {
    n++;
    for (const seg of d.matchAll(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g)) {
      const x = +seg[1], y = +seg[2];
      if (x < minX) minX = x; if (y < minY) minY = y;
      if (x > maxX) maxX = x; if (y > maxY) maxY = y;
    }
  }
  return { minX: +minX.toFixed(1), minY: +minY.toFixed(1), maxX: +maxX.toFixed(1), maxY: +maxY.toFixed(1), paths: n };
}

const out = {
  source: 'MuscleMapJS v1.0.0, MIT, github.com/abdofallah/MuscleMapJS',
  viewBox: { front: bbox(front), back: bbox(back) },
  front, back,
};
const dest = path.join(__dirname, 'anatomy-paths.json');
fs.writeFileSync(dest, JSON.stringify(out));
console.log(JSON.stringify({ viewBox: out.viewBox, frontMuscles: front.length, backMuscles: back.length, slugs: front.map(m => m.slug).join(' '), bytes: fs.statSync(dest).size }, null, 2));
