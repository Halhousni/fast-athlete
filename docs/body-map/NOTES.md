# On the body: four concept prototypes, round 2

Files: `01-anatomy-relief.html`, `02-clay-render.html`, `03-volume.html`,
`04-under-skin.html`, the gallery `index.html`, and the asset `anatomy.js`
(MuscleMapJS v1.0.0 path data, MIT; the licence line is kept in its header).
Each concept opens from `file://`, loads only `anatomy.js` next to it, and has
no network, no library and no image file. Add `?embed` to a URL to hide the
spec strip; the gallery uses this.

`01-anatomy-relief.html` replaced `01-anatomy-plate.html` after review: the
hand-painted plate read flat, the status glaze did not follow the muscle form,
and its labels carried leader lines with no text. The replacement shades every
muscle through an SVG `feSpecularLighting`/`feDiffuseLighting` pair, so the
status tint sits inside the lit surface. It also adds a measured-muscle list
under the legend (name + status word), because at 280 px the four labels of the
other concepts collide with the body and each other. The old file stays in
`round1-archive/` for comparison. `anatomy-check.html` draws the raw paths, and
`extract-paths.cjs` + `make-anatomy.cjs` regenerate `anatomy.js` from the
vendored bundle when the vendor copy changes.

### Known defects in 02-04 at the judged size

- Labels ("Vastus med. Low", "Vastus lat. High", ...) overlap the thigh and each
  other at 280 px; the leader lines cross muscles.
- `02-clay-render` and `03-volume` inflate the muscle forms, so the figure reads
  as a bodybuilder maquette rather than the athlete's anatomy.
- `03-volume` shows stipple/noise on the body at 280 px.
- `04-under-skin` is close to `01` in appearance; the skin layer adds little
  that the relief does not already carry.


## What changed from round 1

- **Anatomy.** The hand-drawn figures are gone. Every concept draws the real
  outlines from `window.FAST_ANATOMY`, with the viewBoxes from the asset
  (`0 95 727 1280` front, `718 95 727 1280` back).
- **Silhouette.** The back set has no skin contour, so each concept builds a
  body shell from all the paths. 01 and 04 use an SVG `feMorphology` dilate of
  radius 9; 02 and 03 use the same dilation as a 9-unit stroke on a canvas.
- **Highlight.** Measured muscles get a filled status tint, a rim or glow and a
  label. The labels are text, not colour alone, and sit in the margins, where
  the figure leaves about 80 px free at 280 px wide.
- **Labels.** Every measured muscle is labelled with a short name and its
  status word. Label positions are computed from each muscle's bounding box at
  run time, with spacing so they do not overlap. Each has a leader line that
  ends in a dot on the muscle.
- **Grey plate.** `03-volume.html` no longer draws a ground plane; the canvas
  background is transparent and the card shows through.
- **Colour.** Only `#3FE0A8`, `#F6B73C` and `#F2505F` mark status. `#7A7885` is
  used as the not-measured tone. No new status colours.
- **Card.** Heading, Front/Back toggle (shown only when both sides are
  measured), 280/390 width toggle, legend Low / Medium / High, "Measured
  muscles only", Replay, reveal (staggered by severity, then labels), pulse on
  measured muscles only, `prefers-reduced-motion` renders the final frame,
  `aria-label` on the drawing lists each measured muscle with its word.

Mapping, used as written in the brief: outer-quad = vastus lateralis (label
"Vastus lat."), inner-quad = vastus medialis, quadriceps = rectus femoris,
tibialis = tibialis anterior, calves = gastrocnemius and soleus (label "Calf"),
hamstring = biceps femoris and semitendinosus (label "Hamstring").

## Side convention

The brief's "left" is the asset's `left` array, and I drew it as the asset
gives it. In the front view those paths sit on the viewer's left (for example
the outer-quad `left` path spans x 254–298 with the body centre near 363). So
the highlighted leg is the figure's right leg, the one the viewer sees on the
left. The anatomical convention puts subject-left on the viewer's right. If
the owner wants anatomical side, change the `k === 'left'` test that marks a
measured path in each file (it is in `build` or `items`), then check the sample
state, which the brief defines by side.

## What was checked, and how

Ran:
- Syntax: the inline script of each of the four concept files and of the
  gallery was compiled with Node's `vm.Script`. All parse. The `<script src>`
  targets exist.
- Sizes (gzip level 9): `anatomy.js` 20.7 KB (47 KB raw); 01 5.9 KB; 02 7.0 KB;
  03 8.6 KB; 04 5.6 KB; index 1.6 KB.
- The asset: every slug, side and view was read and the viewBoxes matched.

Not checked. This is the important part:
- **No browser run.** Headless Firefox is on the machine, but running it needed
  an approval I did not get, so nothing here has been rendered or seen on a
  screen. Layout, label collisions, contrast, the stagger timing and the
  silhouette fit are all unverified. Treat every visual claim below as a
  prediction.
- **GLSL was not compiled.** The shader in `03-volume.html` has never run on a
  GPU or through a GLSL validator. If it fails to compile, the page falls back
  to a text note with the measured muscles listed, and no figure.
- **Frame rate.** The 60 fps target for 03 is not measured.
- **Gallery height.** The 620 px frame height is an estimate of the card.
- **Contrast.** The label colours were reasoned from the tokens. The status
  words on `--surface` are the closest to the 4.5:1 line.

## Deviations from the brief

- **Gallery frames** hold the whole card (312 px wide, with chrome), not a
  280 x 420 drawing alone, because the toggle and legend are part of what is
  being judged. The drawing inside is 280 x 420.
- **03 is a height field, not an SDF or a closed mesh.** The silhouette is
  turned into a height map: a dome from its edge, plus a ridge for each muscle,
  with the measured weight in a channel. A fragment shader raymarches it. It is
  a depth-displaced surface, so it has no back, and the orbit is limited to
  about ±7° idle, plus up to ±5° from the pointer. Within that range the
  perspective is real.
- **Pointer parallax** in 02 is a 2D layer offset (1.5, 3, 4.5 and 6 px by
  depth), not a true 4–6° rotation. In 2D a rotation of that size cannot be
  shown without a 3D model.
- **Label anchors** are computed in the rest pose. In 03 the orbit moves a
  muscle by up to about 2 px, so a leader may miss its dot by that much.

## Concepts

### 01 Anatomy plate (`01-anatomy-plate.html`)

Built: each asset path has a top-lit fill, a fibre pattern, a light rim on its
upper-left edge (a clipped copy offset by -1.6 units), and a dark outline. A
drop shadow separates the groups. Measured muscles get a soft outer glow, a
radial inner light and a status glaze, with a status outline.
**Failure at 280 px:** the rim is about 0.5 px and may vanish. The fibre cells
are about 3 px, so the texture reads as noise. The quadriceps strip sits under
the outer and inner quad, so their glazes may overlap. Leader lines may cross
the thigh.

### 02 Clay render (`02-clay-render.html`)

Built: a canvas drawing. Five layers are pre-drawn (background, cast shadow,
clay shell, shaded muscles with contact shadows, specular and form shading)
and the measured layer is redrawn per frame for reveal and pulse. The layers
are composited with a breath of 0.75% scale and per-layer pointer offsets.
**Failure at 280 px:** the clay tone is skin-coloured, so the figure may read
as a person rather than a maquette. The status tint is strong, but it competes
with the warm shell. The shadows are small, so the 280 px figure may look
flat.

### 03 Volume (`03-volume.html`)

Built: a WebGL2 raymarch of the height field described above. The key light
comes from the upper left, with a rim light, a 10-step soft shadow, and each
measured muscle emissive in its status colour and pulsing by severity.
**Failure at 280 px:** the height field is sampled one texel per CSS pixel, so
at DPR 2 the normals step and the muscle edges look blocky. The muscle
ridges are about 5 to 7 grid px high, so the quadriceps, hamstring and calf may
separate by shading only, and that may not be enough. The shader has not been compiled, so the
probable failure is no figure, not a wrong one.

### 04 Under skin (`04-under-skin.html`)

Built: a blurred, dimmed and desaturated muscle layer; a frosted skin made from
the dilated silhouette (low alpha, inner rim light); then measured muscles on
top with a soft glow and a radial belly brightness.
**Failure at 280 px:** the skin is a 3 px dilation and the frost is only a low
alpha, so the skin edge may not read against the card. The muscle glow is a
2.6 px spread, so a thin muscle's glow runs into its neighbours. Unmeasured
anatomy may be too quiet to show the form at all.

## Recommendation

Productionise **01 Anatomy plate**. It is the only one that can be checked
without a GPU: it is SVG, so it sits in the DOM, degrades to plain shapes
without filters, and has the most predictable failure. Its cost is about 6 KB
of code plus the asset at about 21 KB gzipped, which the app can serve as a
static file. 03 is the more 3D option, but the shader is unverified and the
orbit is shallow, so it would need a GPU check before any decision.

What productionising 01 would touch:
- `app/static/app.js`: replace `buildMap()` (around line 728) and its
  `MM_REGION`/`MM_LABEL` tables with the asset-based drawing. Keep the status
  and word tables (`WORDS`, `STATUS_TOKEN`) as the source of truth.
- `app/static/vendor/`: add `anatomy.js` (or only the paths used), keep the MIT
  licence line, and remove `musclemap.min.js` once nothing else uses it.
- `app/static/app.css`: `.mapcard`, `.mapcanvas`, `.maplegend` and the label
  styles, with the 280/390 widths.
- Tests: split the label placement (margin positions, spacing, leader ends)
  into pure functions, as `fast-plot.js` does, and test them. Add one
  headless check of the card at 280 px before merging, since nothing here has
  been rendered.

## Production cost (rough)

- Assets: `anatomy.js` 47 KB raw, 21 KB gzipped, once per page.
- 01 code: 16.6 KB raw, 5.9 KB gzipped.
- GPU load: low. Static SVG; the filters are repainted on reveal only.
- Mobile risk: moderate for the blur filters on about 100 paths. Measure on a
  mid-range phone before shipping.
- Fallback: without SVG filters, the glaze, rim and labels still show. Without
  SVG, the card shows the legend words only.
