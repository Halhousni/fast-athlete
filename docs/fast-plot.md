# The FAST plot

Status: design, not implemented. This is the visual design for showing the FAST
plane on the result screen. The method it has to serve is in `docs/short-hold.md`.

## What the plot is for

One question, the one the app cannot answer today: did this muscle start tiring,
and when. The verdict says rest or go easy. The plot says where in the hold that
came from, which is the information a 30 s comparison throws away.

It is not a laboratory figure. It is read by the athlete in three seconds, and by
their coach on a phone. Everything below follows from that.

## Where it sits

The dial stays the home screen instrument. It is one word, one colour, and it
works from across a room. The plot belongs beside the verdict on the result
screen, because it is evidence for a claim, and evidence has a reader who has
already decided to look.

- One muscle in the recording: the plot is the first card under the verdict.
- Several muscles: the scatter ("Where each muscle moved") stays as the overview,
  and a row of muscle chips above the plot picks which one is drawn. The first
  chip is the worst muscle, because that is the one the verdict is about.
- No reading: no plot. A grid of noise under a grey light invites the athlete to
  read a shape into nothing.

## Anatomy

```
  frequency
 35 │..........      ┆ ┆                                             │
    │..........      ┆ ┆                                             │
    │..........      ┆ ┆                                             │
 25 │..........      ┆ ┆                                             │
    │................┆ ┆                                             │
    │++++++++++++++++┆-┆.                                            │
    │━━━━━━━━━━━━━━━━━━┆+=-:.                                        │
 15 │++++++++++++++++┆#━━━#*+=-:.                                    │
    │::::::::::::::::┆-┆+*━━━━#*+=-----------------------------------│
    │..........      ┆ ┆.:-=+*━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━│
    │..........      ┆ ┆    .:-=+************************************│
  5 │..........      ┆ ┆        .:-----------------------------------│
    │..........      ┆ ┆                                             │
    │..........      ┆ ┆                                             │
    └────────────────────────────────────────────────────────────────┘
     0 s                  10 s                 20 s              30 s
          start    onset
```

Six layers, drawn in this order.

1. **The plane.** The masked power as brightness, 120 columns by 68 rows, exactly
   as `strip_payload` ships it. It is the evidence, so it is never smoothed away
   or replaced by a line.
2. **Baseline tint.** A faint wash over the first `baseline_s` seconds, with the
   word "start" under its right edge. This is the reference the whole verdict is
   measured against, and showing it answers the first question a reader has:
   compared with what.
3. **The trace.** The median frequency per column, from `strip.mdf`, smoothed
   with the existing 7 column median. It is the one line the athlete reads, and
   it must be the same series the verdict came from, not a second calculation.
4. **The onset bracket.** A vertical band from `onset_s` to `confirmed_s`, not a
   hairline. The crossing is detected at 7.5 s and confirmed at 8.0 s on the
   demo, and a 1 px line would claim a precision the detector does not have. The
   label sits under the axis at the bracket, nudged left when the bracket is near
   the right edge so it cannot run off the canvas.
5. **Axis marks.** Four ticks, at 5, 15, 25 and 35 Hz, one number each. No minor
   ticks, no gridlines, no unit on the axis. The unit belongs to the caption,
   once.
6. **The caption.** One sentence, in the verdict colour only when it reports an
   onset.

## Encoding, precisely

- **Brightness** comes from the existing 0-255 grid, which is already mapped from
  dB relative to the plane's peak with a -40 dB floor. Do not re-map it in the
  client. If the mapping changes, it changes in `strip_payload`.
- **Vertical mapping** is linear in frequency between `f0` and `f1`, because the
  band is narrow enough that a log axis would spend most of its height on the
  1-8 Hz region the verdict barely uses.
- **The trace is clamped** to the plot box. `mdf` can step outside on a column
  where the mask removed everything, and a line that swings off the chart reads
  as an artefact.
- **The bracket** is drawn only when `onset_s` is present. Its colour is the
  verdict colour. Nothing else on the chart is coloured.
- **The stop** (when the stopping rule closes a hold early) is a hairline with a
  right-facing tick, labelled "stopped". It is drawn only for recordings that
  stopped before the analysed window ended, so a full 30 s hold has no line.

## Size

| context | height | aspect |
|---|---|---|
| phone, 360 px wide | 150 px | 2.4:1 |
| phone, 430 px wide | 180 px | 2.4:1 |
| desktop card | 220 px | 2.6:1 |

The canvas backing store is `120 x 68` cells scaled to the display box at device
pixel ratio, so the plane never resamples. Text is drawn at display size, not at
cell size, and every font size and stroke width is multiplied by
`canvasWidth / clientWidth` at draw time. That trap has already shipped once in
this app, on the dial.

## States

Every state is derived from the one value the screen already computes, never from
a separate flag.

| state | plot |
|---|---|
| measured, no onset | plane, trace, baseline tint, no bracket. Caption: "Steady through the hold. The line does not fall." |
| measured, onset | plane, trace, baseline tint, bracket. Caption: "Started tiring 8 s in." |
| measured, onset, stopped early | as above, plus the stop hairline. Caption: "Started tiring 8 s in. Stopped at 13 s." |
| sample data | dimmed 45 %, word SAMPLE over the corner, no bracket even if the sample crosses |
| unreadable | not drawn. The screen shows the engine's reason instead |
| grey | not drawn |

## Copy

- Title of the card: "Where the fatigue started".
- Caption, no onset: "Steady through the hold. The line does not fall."
- Caption, onset: "Started tiring 8 s in."
- Caption, stopped: "Started tiring 8 s in. Stopped at 13 s."
- Axis word: "Hz" once, in the disclosure, never on the axis. The time labels
  keep their "s" on the last one only, because 0, 10 and 20 are clear on a
  seconds axis and 30 s says where the recording ends.
- Accessibility label, set on every render:
  "Calf signal over 30 seconds. Median frequency fell from 19 to 11 hertz. Fatigue
  started 8 seconds in. Rest."
- Disclosure line, under the chart: "Stronger colour means more signal at that
  frequency. The line is the muscle's median frequency." It says stronger, not
  brighter, because the light theme draws more signal darker.

No word from the method on the chart itself. No "spectrogram", no "MDF", no
"centroid", no "band".

## The mockup, and what drawing it changed

`docs/fast-plot-mock.html` is the design drawn in plain HTML against the real
demo recording, with the detector from `docs/short-hold.md` applied to it. Open it
in a browser, flip the muscle chips and the three state buttons, and argue with
it before any of this reaches `app.js`.

Building it changed four things here:

- **Onset is defined against the window, not the instant.** `onset_s` is the end
  of the first passing window and `confirmed_s` the end of the second, half a
  second apart. The demo measures GM 7.5 s, GL 7.5 s, BF 11.5 s, ST 11.5 s, and
  the floor is 5.0 s. The first draft said 5.5 s, which the arithmetic does not
  support at a 0.5 s step.
- **The plane must sit behind the trace.** On a broadband plane at full
  brightness the median-frequency line disappears into the ink. The mockup holds
  the plane at 0.62 opacity and strokes the trace twice, 5 px of near-black under
  1.6 px of paper. Without that, the one line the athlete is meant to read is the
  least legible thing on the card.
- **The demo cannot judge the plane.** Four synthetic tones fill 8 % of the grid,
  so it reads as stripes no matter what floor is used; a deeper floor changes
  nothing. Real broadband sEMG fills about 45 %. The mockup therefore carries a
  ninth chip, an illustrative synthetic EMG labelled as such, so the card can be
  judged on something shaped like the data it will meet.
- **The transform has edge artefacts.** The first and last half second of the
  plane carry a bright smear. Either crop them or fade them; the mockup leaves
  them visible so the choice is yours.

## What not to draw

- The 34 bands. They are an implementation detail, and drawing them would invite
  the reader to interpret one band as a muscle property.
- A dB legend, or any colourbar.
- Absolute threshold lines. The two limits are 5 % and 10 % *changes*, so a
  horizontal line at a fixed frequency would be a different claim from the one
  the verdict makes.
- Hover tooltips. There is no hover on a phone, and a tooltip turns a chart that
  answers one question into a chart that invites twelve.
- Animation, including a reveal sweep. The plot is a record of something that
  already happened.

## Data

`strip_payload` has to grow three fields, all per channel and all additive:

```
baseline_s    float   the reference window, first 5 s today, 2.5 s in the short-hold design
onset_s       float | None
confirmed_s   float | None
stop_s        float | None
```

Today the payload carries `cols`, `rows`, `f0`, `f1`, `seconds`, `mdf` and `grid`,
and no baseline. `demo-strip.json` has `baseline_s` because it was written by
hand for the home screen illustration, which is how the omission survived. The
plot cannot be drawn without it.

`onset_s` and `confirmed_s` are the fields the short-hold design adds. Until that
lands, the plot ships in its no-onset state, and the bracket draws nowhere. That
is a complete design, not a stub: a plot that only ever says "steady" is still
true.

## Tests

1. A measured channel draws one canvas at the card's box size, and `cols` and
   `rows` come from the payload, not from hardcoded numbers.
2. The bracket's left edge is at `onset_s / seconds` of the plot width, within
   one pixel, for a known onset.
3. A channel with `onset_s = None` draws no bracket, and its caption is the
   steady one.
4. A grey result renders no canvas at all.
5. The accessibility label contains the start and end median frequency and the
   onset time, to one decimal.
6. Redrawing after a theme change produces a different background pixel and the
   same trace pixel count.

## Open questions

1. Should the plot also show the RMS as a faint second line? It is the other half
   of the evidence, and the method requires both. Two lines on a phone may be one
   too many. My view: not yet, and the disclosure carries the RMS numbers.
2. Does the coach want absolute hertz on the axis, or only the shape? The design
   above keeps three labelled ticks because a supervisor reading a screenshot
   will ask for them.
3. For a multi-muscle recording, does the chip row belong above the chart, or
   should the chart follow the selected row in the table below it?
