# Brief: four concept prototypes for the "On the body" panel

You are a design engineer. Build four standalone HTML prototypes of one
UI element, so the owner can pick a direction. Do not touch the app.

## The app

FAST Athlete is a surface-EMG fatigue checker (fast.ptrehab.icu). An athlete
uploads a short hold from up to eight electrodes; the engine verdicts each
muscle: Low / Medium / High / None. The result screen ends with a card titled
"On the body" that currently shows a 2D line-art male figure from a vendored
widget (`app/static/vendor/musclemap.min.js`) with measured muscles tinted.
The owner says it looks flat and wants this element to read as a cool,
three-dimensional, realistic body.

Current state screenshot:
`the screenshot the owner supplied`

Read these before designing:
- `app/static/app.js` — `buildMap()` near
  line 728, `MM_REGION`, `MM_LABEL`, `WORDS`, `STATUS_TOKEN`.
- `app/static/app.css` — `.mapcard`,
  `.mapcanvas`, `.maplegend`, `.segmented`, and the tokens at the top.
- `app/static/fast-plot.js` — the house
  pattern for testable drawing code (geometry functions separate from paint).

## Fixed facts (do not redesign these)

- Palette, dark theme: ground `#0E0E18`, surface `#16161F`, raised `#1E1E29`,
  line `#2A2A38`, line-strong `#6E6E85`, text `#F2EFE8`, text-2/text-3 as in
  app.css. Status hues are the only saturated colour allowed:
  `--ok #3FE0A8`, `--warn #F6B73C`, `--bad #F2505F`, `--grey #7A7885`.
  There is no accent hue; ink is the accent.
- Status words are Low / Medium / High / None. Measured muscles carry the
  word somewhere (legend and/or label); colour is never the only carrier.
- The card's drawing area is **280 px wide x 420 px tall** on desktop, and the
  same card appears on a 390 px phone. That is the size the design is judged
  at. Detail that only exists at 560 px does not count.
- Card radius 6 px, control radius 3 px (the segmented pill is the one
  exception, it is already 999 px).
- Only measured muscles may be marked. Unmeasured muscle stays neutral and
  gets no glow, label or pulse. No invented measurements, no invented
  percentages, no fake anatomy claims.
- Front/back views are separate; the toggle appears only when both sides have
  a measurement. Keep the toggle and the legend working.
- No CDN, no network, no build step, no external fonts, no image files that
  are not inlined. Each prototype must open from `file://` and work offline.
  Raw WebGL is allowed. No libraries.
- Avoid the generic dark-dashboard look: no cyan or violet glow, no gradient
  text, no emoji, no glassmorphism panels, no sci-fi HUD clutter.

## Sample state to draw

Front: vastus lateralis (left, outer quad) High; vastus medialis Low;
rectus femoris Low; tibialis anterior Low.
Back: gastrocnemius (left calf) Medium; biceps femoris (left hamstring) Medium.
Everything else unmeasured.

Show the card on the app ground, with the real heading "On the body", the
Front/Back toggle, and a legend using the app's dot + word pattern.

## Four directions (one file each)

1. `01-anatomy-plate.html` — anatomical atlas. Hand-built SVG of the muscle
   groups, sculpted with layered shading: base fill, top-lit gradient, rim
   light on the edges facing the key light, soft occlusion between groups,
   fine fibre striations masked inside each shape, a cast shadow on the
   ground. Measured muscles gain a tinted glaze and an inner light. Target:
   reads like a lit anatomical model, not a diagram.

2. `02-clay-render.html` — painted sculpt on a 2D canvas. Body as overlapping
   anatomical volumes with soft shading, contact shadows where forms meet,
   speculars, a studio background falloff, and a 4-6 degree parallax that
   follows the pointer, with layers offset by depth. Target: a photograph of
   a clay maquette; warm and physical, not a render.

3. `03-volume.html` — real 3D, raw WebGL2, no library. Raymarch a signed
   distance field: torso, limbs and head as smooth unions of capsules and
   ellipsoids, each measured muscle its own ellipsoid volume coloured and
   emissive by status. Key light plus rim light, soft shadowing, a slow idle
   orbit of a few degrees and a pointer tilt. Target: an actual volume with
   real perspective; must still separate the quadriceps, hamstring and calf
   at 280 px.

4. `04-under-skin.html` — translucent skin. A dim, detailed muscle layer seen
   through a frosted skin silhouette (SVG filters or canvas compositing).
   Unmeasured muscle is present but quiet; measured muscle lights through the
   skin with its status hue, brightest at the muscle belly. Target: a medical
   visualisation you want to touch, honest about what was and was not measured.

Each file must contain, above the card, a compact spec strip: concept name,
one sentence of idea, what makes it cool, and production cost (rough KB, GPU
load, mobile risk, fallback if WebGL or filters are unavailable). Keep it
plain text, no marketing.

## Motion

One idle behaviour and one reveal, no more. Reveal plays once per view:
muscle lighting fades in over ~500 ms, staggered by severity, then the labels.
Idle: a slow breath (0.5-1 % scale) and a status-dependent pulse on measured
muscles only — steady for Low, slow for Medium, faster for High. Respect
`prefers-reduced-motion` by rendering the final frame. Provide a quiet replay
control.

## Accessibility

Each drawing is focusable with an `aria-label` that names the view and every
measured muscle with its word ("Front. Vastus lateralis high. Vastus medialis
low..."). Toggle buttons are real buttons with `aria-pressed`. Contrast of any
label text on the card meets 4.5:1.

## Deliverables

- `docs/body-map/01-anatomy-plate.html`
- `docs/body-map/02-clay-render.html`
- `docs/body-map/03-volume.html`
- `docs/body-map/04-under-skin.html`
- `docs/body-map/index.html` — a gallery: each concept in a same-size frame at
  280x420 on the app ground, plus a one-line description and a link to open
  the file full size. No iframe scripting needed; plain iframes are fine.
- `docs/body-map/NOTES.md` — for each concept, what you built, what you could
  not verify, and its failure mode at 280 px. End with your own recommendation
  of one concept for this app and what productionising it would touch.

Budget: each HTML file under 120 KB. Write only inside `docs/body-map/`.
Self-check every file in a headless browser or by parsing the JS for syntax
errors before you finish; say which check you ran.
