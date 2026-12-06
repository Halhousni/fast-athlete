# Round 2: redo the four concepts on the real anatomy

The first pass hand-drew the figures and the anatomy is wrong (proportions,
muscle shapes) and the highlight is nearly invisible. Screenshots of what you
produced are in `critique/` (01-anatomy-plate-front.png through
04-under-skin-front.png). Read them before you start.

The real anatomy is now available and is mandatory for every concept.

## The asset

`docs/body-map/anatomy.js` — plain global
`window.FAST_ANATOMY`:

- `viewBox.front = "0 95 727 1280"`, `viewBox.back = "718 95 727 1280"`.
  Use these exact viewBoxes on the SVG.
- `front` and `back` are arrays of muscles:
  `{slug, common: [d...], left: [d...], right: [d...]}` of SVG path strings.
- Front slugs: chest abs biceps triceps deltoids obliques quadriceps calves
  adductors trapezius neck forearm hands knees tibialis ankles feet serratus
  hip-flexors upper-chest lower-chest inner-quad outer-quad upper-abs lower-abs
  front-deltoid head hair. Back slugs: neck trapezius head chest biceps triceps
  deltoids obliques abs hamstring gluteal calves adductors forearm hands ankles
  feet knees head hair.
- Draw order: `common`, then `left`, then `right`; parents first, sub-groups
  last (chest before upper-chest/lower-chest, quadriceps before inner-quad/
  outer-quad, abs before upper-abs/lower-abs, deltoids before front-deltoid).
- Only 16 muscles in the back set have shapes; a slug with no paths is simply
  skipped.

Include it with `<script src="anatomy.js"></script>` (same directory) and read
`window.FAST_ANATOMY`. It is offline, local, no network.

**Silhouette trick, use it.** The back set is muscle outlines with no skin
contour. To get a body shell, put every drawn path in one group and apply an
SVG filter with `feMorphology operator="dilate" radius="9"` (then a small blur
and a fill of the body colour) behind the muscle layer. On the front this gives
a smooth envelope with head and hands; on the back it gives a torso and limbs.
Tune the radius so joints just connect and fingers merge into a mitt. This is
the cheapest way to make the reference anatomy read as a lit body rather than
a wire drawing.

## Mapping (fixed, do not invent)

outer-quad ← vastus lateralis, inner-quad ← vastus medialis,
quadriceps ← rectus femoris, tibialis ← tibialis anterior,
hamstring ← biceps femoris and semitendinosus (same shape),
calves ← gastrocnemius and soleus (same shape), deltoids ← deltoid,
biceps ← biceps, forearm ← any forearm channel, hands ← hand.

## Sample state

Front: outer-quad left High, inner-quad left Low, quadriceps left Low,
tibialis left Low.
Back: calves left Medium, hamstring left Medium.
Everything else unmeasured: neutral body colour (bone at low alpha over the
navy), no glow, no label, no pulse.

## Fix these defects from round 1, in every file

1. Anatomy: hand-drawn figures are gone. Use `anatomy.js` only.
2. Highlight legibility: at 280 px wide the measured muscle must be obvious at a
   glance. That means a filled tint plus a rim/glow plus a label — not a thin
   streak. Check the screenshot at 280 px, not at 560 px.
3. Labels: no leader lines without text. Either label all measured muscles with
   short names and a status word, or none. Labels must not overlap each other or
   the body at 280 px; place them in the margins and keep them inside the card.
4. Head and hands: the anatomy asset already has correct proportions. Do not
   redraw a head.
5. `03-volume.html` had a grey rectangle across the legs (a ground plane drawn
   in the wrong place or a shadow that escaped its clip). Remove it or clip it.
6. No status colour invented: use only `#3FE0A8`, `#F6B73C`, `#F2505F`, and
   `#7A7885` for unmeasured.

## What the four concepts should now be

1. `01-anatomy-plate.html` — lit anatomical plate. SVG paths from the asset,
   each muscle given a top-lit vertical gradient, a rim light on the up-left
   edges (a second copy of the path offset by -0.6 px with a light stroke,
   clipped or simply stroke on one side), a subtle inner shadow between muscle
   groups, and a fine fibre texture. Measured muscle gets a status glaze plus a
   soft outer glow. Feels like an anatomical model lit from above left.
2. `02-clay-render.html` — painted sculpt on 2D canvas: draw the same paths,
   but shade them as volumes with radial highlights, contact shadows between
   forms, one key light, a soft ground shadow, and a 4-6 degree pointer
   parallax by layering (shadow, shell, muscles, highlights). Skin-tone body is
   allowed here; status tint must stay readable over it.
3. `03-volume.html` — real 3D, raw WebGL2, no library, no grey plate. Options:
   (a) extrude the 2D anatomy into a depth-displaced mesh and light it, or
   (b) raymarch SDF volumes that approximate the same muscle positions, aligned
   to the paths' silhouettes. Whichever you pick, the front silhouette must
   match the asset's proportions, the measured muscle must glow in its status
   colour, and it must hold 60 fps at 280x420. If extrusion: build the mesh by
   triangulating or by sampling the paths into points, and say how. Slow idle
   orbit of 6-8 degrees plus pointer tilt, no free spin.
4. `04-under-skin.html` — translucent skin over the muscle layer: a blurred,
   dimmed, desaturated muscle layer, then the dilated silhouette as a frosted
   skin (low alpha, inner rim light), then measured muscles composited on top
   with a soft glow so they read through the skin. The unmeasured anatomy stays
   visible but quiet.

## Keep

Card chrome: heading "On the body", Front/Back toggle, legend with dots and the
words Low / Medium / High, "Measured muscles only" note, a quiet Replay control,
scale toggle (280 / 390) so the card can be judged at both widths. Reveal +
idle motion + `prefers-reduced-motion`. `aria-label` on the drawing. Spec strip
above the card. Update `index.html` (gallery, 280x420 frames) and `NOTES.md`
(what changed, what you could not verify, recommendation, production cost).

Checks before finishing: every file parses (open it headless or lint the JS),
and screenshot each card at 280 px yourself if you can. Say what you ran.
