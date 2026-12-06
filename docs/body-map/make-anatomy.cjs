// Emit docs/body-map/anatomy.js: the MuscleMapJS path tables with the sprite
// sheet viewBox resolved, as a plain global for the offline prototypes.
const fs = require('fs');
const path = require('path');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'anatomy-paths.json'), 'utf8'));

// o1 in the bundle: male-front originX 0 / originY 95, male-back originX 718 /
// originY 95, both 727 x 1280. The shape coordinates are in sheet space.
const view = {
  front: '0 95 727 1280',
  back: '718 95 727 1280',
};

const out = `/* Anatomy path data: MuscleMapJS v1.0.0 (MIT, github.com/abdofallah/MuscleMapJS),
   extracted from app/static/vendor/musclemap.min.js by extract-paths.cjs.
   Each muscle: {slug, common[], left[], right[]} of SVG path strings in sprite
   coordinates; use the viewBox below to show one view. */
window.FAST_ANATOMY = ${JSON.stringify({
  source: data.source,
  viewBox: view,
  front: data.front,
  back: data.back,
})};
`;

const dest = path.join(__dirname, 'anatomy.js');
fs.writeFileSync(dest, out);
console.log('wrote', dest, fs.statSync(dest).size, 'bytes');
