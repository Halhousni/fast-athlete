# Fix the "On the body" card

You are working in the FAST Athlete repository, a FastAPI app with a
vanilla-JS front end. The card called "On the body" shows a 3D muscle model.
It works on a phone but it is poor on a desktop and it does not respond to the
result it is showing. Fix it. Edit files in place.

## Files you may change

- `app/static/bodymap3d.js` — the ES module that builds the three.js scene
- `app/static/app.js` — only the body-map section (`MM_REGION`, `buildMap()`,
  the `#home-map` block inside `paintHome()`); do not touch anything else
- `app/static/app.css` — only `.mapcard`, `.mapcanvas`, `.maplegend`,
  `.segmented` and the `#home-map` rules
- `app/templates/index.html` — only if a wrapper element is genuinely needed

Do not change `app/engine.py`, `app/app.py`, tests, or any other module.

## What is wrong (measured, not guessed)

1. The result card is 1040 px wide on a 1280 px viewport, but the stage is a
   fixed `280 x 420` box centred in it. The figure floats in a sea of empty
   card, and the stage's own background gradient shows as a visible darker
   rectangle with hard edges inside the card. On a phone (390 px) the same
   280 x 420 box is right.
2. The Front/Back segmented control is a full-width pill spanning the whole
   card (`display:flex` on `.row`), which reads as a broken button bar on
   desktop.
3. The card does not respond to the result it is showing. The verdicts live in
   the rows above it; the card shows a body, a three-dot legend and nothing
   that ties the two together. It should name the measured muscles on this
   side with their colour, so the picture and the words agree.
4. The figure fills the stage but the stage does not fill the card, so at
   desktop width the whole element looks unfinished rather than composed.

## What it must do

- At card width >= 720 px: a composed two-column card — stage on the left at a
  size proportional to the card (roughly 340-420 px wide, 2:3 aspect), the
  measured-muscle list on the right, aligned top, with the legend under the
  list. No visible box around the stage: let the stage background match the
  card and use only a soft radial falloff.
- Below 720 px: single column as today, stage full width of the card, figure
  centred, legend and list below it. Keep it compact on a phone.
- The stage must follow the container: measure with a `ResizeObserver` and
  re-render on change; never hard-code 280 x 420 when the container is wider.
- The Front/Back control sits inline at the top right of the card (or under the
  heading), never stretched across the card.
- Name the measured muscles for the current side: a small list, colour dot,
  plain name ("Vastus lateralis"), verdict word ("Low"). Tapping a name turns
  the body to that side if needed and emphasises that muscle if the scene
  supports it; if emphasis is not possible, do not fake it.
- Keep everything already true: 30 fps cap, pause when off screen or hidden,
  `prefers-reduced-motion` draws one still frame, pixel ratio capped at 1.5,
  the `MuscleMapJS` fallback when `window.FAST3D` is missing or the model
  fails, no network requests other than `/static/`, no inline script (the page
  runs under `script-src 'self' 'wasm-unsafe-eval'`), and `app.js` stays a
  classic script while `bodymap3d.js` stays an ES module.
- The colour tokens in use are `--ok` (Low), `--warn` (Medium), `--bad`
  (High); read them with `getComputedStyle`, do not hard-code hex.

## How to check your work

The app is already running at <http://127.0.0.1:8511>. Static files are read
from disk, so a reload shows your edit. To see the card with real data: open
the page, choose `app/demo_recording.csv` in the file input, type `1000` into
the sampling-rate field (typing, not just setting `.value`), press
`Check 8 muscles`, wait about 30 s, then scroll to "On the body". Test at
1280x900 and at 390x844.

The demo reads VL, VM, RF, TA green; BF, ST amber; GM, GL red. The card must
show the front trio green first, then the back when Back is chosen.

## Report

Finish with a short report: what you changed, what you verified and how, and
anything you left undone. Do not commit, do not push, do not deploy.
