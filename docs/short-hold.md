# Short holds: using the time axis FAST already produces

Status: proposal, not implemented. Every number below was measured on this
machine with the shipped engine (`app/engine.py`) and the bundled demo, or on
synthetic signals with a known answer. Where a number comes from synthetic data
only, it says so.

## 1. What the build already does

The FAST transform is in the app. `engine.py` imports `wsstpy` (pinned to
commit `9d8f81b` in `requirements.txt`) and runs the filter-and-aggregate form:
34 overlapping bands between 1 and 35 Hz, each band decimated to eight times its
own top edge, each band transformed with `wsstpy.wsst`, the band powers summed
onto one 0.5 Hz grid, then one mask at 0.9 times the mean power of the plane.
`transform_single` exists behind `FAST_TRANSFORM=single` for comparison.

So "integrate the FAST algorithm" is done. What the app does not use is the
thing FAST is for: the time axis. The plane is computed frame by frame, then
collapsed into two numbers at the two ends of the recording. Every frame in
between is drawn as a strip and then discarded.

There was one integration defect in that plane, and it is now fixed. On a
flat-spectrum signal the aggregate's median frequency read 22.8 Hz where a single
transform of the same signal gives 17.3 to 18.4 Hz and the band midpoint is 18 Hz.
Two faults on the same path: the scatter wrote `out[cell] += row`, which keeps
only the last wavelet row landing in each grid cell, and the 1-3 Hz band puts 32
rows into 7 cells, so it lost about four fifths of its power; and each band's
transform returns about five times more power for the same input variance at
20 Hz than at 2 Hz, while the bands were summed as they came. Both are fixed in
`_band_power`, the plane now reads 17.6 Hz (18.1 masked) on white noise, and the
eight demo verdicts did not move. The consequence of the old tilt was that a real
fall at low frequency, which is the direction fatigue moves, was under-weighted.

Measured on the eight-channel demo, 30 s at 1 kHz: 21.9 s total, 2.4 to 3.2 s
per channel. Before the fix it was 43.8 s, 4.9 to 6.7 s per channel.

| recording length | one channel, aggregate |
|---|---|
| 6 s | 0.46 s |
| 8 s | 0.71 s |
| 10 s | 0.75 s |
| 12 s | 0.87 s |
| 15 s | 1.2 s |
| 20 s | 1.7 s |
| 30 s | 2.4 s |

## 2. Three things hold the app at 30 seconds

1. `MIN_WINDOW_S = 15` refuses anything shorter before a number is computed.
   Every recording under 15 s returns grey with "FAST needs at least 15 s".
2. The verdict is a comparison of the first 5 s with the last 5 s. The answer
   only exists when the hold has ended, so a 60 s hold and a 30 s hold answer a
   different question from a 10 s hold, and the athlete cannot stop early and
   still be graded.
3. The page is written for a fixed 30 s hold: "A 30-second hold shows whether
   this muscle tires early", "Start a check · 30 s", "analyses the first 30
   seconds". The sensor capture is built the same way: `myoblue-live.js` records
   `SECONDS = 30` and `myoblue-capture.js` fills a 30 s buffer.

## 3. The method change

Four pieces. Each one is small on its own, and the first one is a promise not to
move anything that is already right.

### 3.1 Keep the method

Same transform, same two measures (median frequency and RMS), same two limits
(10 % RMS rise, 5 % MDF fall), same `r` and same score scale. Nothing about what
constitutes fatigue changes. What changes is when it is allowed to be read and
over what window it is measured.

### 3.2 Onset: the first time both measures pass and stay past

Replace "compare the ends" with a running test on the series the transform
already produces:

- Baseline: first 2.5 s, median of the MDF and of the RMS epochs, plus their
  MAD. The MAD is the noise floor for that recording, in hertz. It is what makes
  a threshold that means something on a noisy signal.
- Window: 2 s, moved 0.5 s at a time, so every epoch is judged in context
  rather than alone.
- Criterion: change in MDF at or below −5 %, change in RMS at or above +10 %,
  both measured against the baseline medians.
- Confirmation: two consecutive windows, so a single noisy epoch cannot fire it.
- Output: `onset_s`, the first instant the pair passed, and `confirmed_s`, the
  instant the app could first have acted on it.

Measured on the demo by the code in `app/engine.py`, per channel, against the
verdict the app gives today. The detector runs on the epoch series the verdict
uses, so a marker can sit half an epoch away from the 0.25 s trace the plot
draws. That is under two pixels at any phone width.

| channel | verdict over 30 s | score | onset_s | confirmed_s |
|---|---|---|---|---|
| GM | rest | 0 | 7.0 s | 7.5 s |
| GL | rest | 0 | 7.5 s | 8.0 s |
| BF | go easy | 54 | 11.5 s | 12.0 s |
| ST | go easy | 44 | 11.5 s | 12.0 s |
| VL, VM, RF, TA | ready | 99-100 | never | never |

`onset_s` is the end of the first passing window and `confirmed_s` the end of the
second, one step apart, so the bracket the plot draws is half a second wide and
sits where the line visibly leaves the baseline. The floor is 5.0 s, since a
2.5 s baseline and two 2 s windows cannot finish sooner.

On synthetic signals with a known onset, the same detector:

| fatigue | onset in signal | confirmed |
|---|---|---|
| strong (35 % drop, amplitude ×1.45) | 4.0 s | 6.5 s |
| moderate (20 % drop, ×1.20) | 4.0 s | 7.0 s |
| mild (12 % drop, ×1.12) | 4.0 s | 8.5 s |
| fresh, 12 s, ten seeds | none | never (0 of 10) |
| amplitude up 25 %, frequency flat | none | never |
| frequency −12 %, amplitude flat | none | never |

The last two matter. A contact change that lifts the amplitude, and a frequency
shift with no amplitude compensation, both leave the detector silent, because
the method says neither is fatigue. The score the app uses today does not have
that property: it combines the two changes into one number, so a frequency fall
can be cancelled by an amplitude fall.

### 3.3 Stop: when the verdict stops moving

A first crossing is a weak grade. On the demo the leading edge of GM's fatigue
crosses at 7.5 s, where the endpoint verdict would have been go easy, and the
muscle is a clear rest by 9 s. The light is not wrong at 7.5 s, it is early.
Severity is still growing.

So the hold should end when the verdict stops changing, not at the first
crossing. Endpoint verdict computed on the recording truncated at t, per demo
channel:

| t | GM | BF |
|---|---|---|
| 7 s | ready 76 | ready 98 |
| 8 s | rest 38 | ready 94 |
| 9 s | rest 10 | ready 86 |
| 10 s | rest 0 | ready 76 |
| 12 s | rest 0 | go easy 59 |
| 15 s | rest 0 | go easy 55 |
| 20 s | rest 0 | go easy 53 |
| 30 s | rest 0 | go easy 50 |

The light settles before the score does. GM is red from 8 s and still falling
from 38 to 0 by 10 s. BF is go easy from 12 s and moves 59 to 50 by 30 s. So the
rule has to wait for both.

Stopping rule: the light has been the same on three consecutive 1 s updates and
the score has moved 5 points or less over the last 3 s. Minimum hold 8 s,
maximum 30 s.

Applied to the demo, per second, on the series sliced from one transform:

| channel | stop | light and score at the stop | light and score at 30 s |
|---|---|---|---|
| GM | 13 s | rest, 0 | rest, 0 |
| GL | 13 s | rest, 0 | rest, 0 |
| BF | 15 s | go easy, 55 | go easy, 50 |
| ST | 17 s | go easy, 42 | go easy, 41 |
| VL, VM, RF, TA | never cross | none | ready, 98-100 |

The four fatigued channels close at 13 to 17 s with the light the 30 s hold
gives and a score within 5 points of it. That is the saving: about half the
hold, and the same verdict.

A channel that never crosses has no event to close on, so it runs to the cap and
reports "no fatigue in 30 s". Shortening that is a separate decision, and the
claim with it: a green from 15 s would have to say "no fatigue in 15 s", which is
a weaker statement about recovery. Section 9 keeps it as an open question.

### 3.4 One transform per channel, not one per stop time

The stopping rule needs the verdict at every second, which naively means
re-running the transform on each truncation: 22 transforms of up to 30 s, about
33 s per channel.

It does not. The verdict at time t is a function of the MDF and RMS series, and
those series come from one transform of the whole recording. On the demo the two
routes agree exactly at the reported precision, at every t tried:

| t | transform of the truncation | slicing the full series |
|---|---|---|
| GM 8 s | rest, 38 (MDF −13.4 %, RMS +14.9 %) | rest, 38 (MDF −13.4 %, RMS +14.9 %) |
| GM 12 s | rest, 0 (MDF −41.0 %, RMS +46.0 %) | rest, 0 (MDF −41.0 %, RMS +46.0 %) |
| BF 12 s | go easy, 59 (MDF −7.9 %, RMS +11.5 %) | go easy, 59 (MDF −7.9 %, RMS +11.5 %) |
| BF 30 s | go easy, 50 (MDF −8.1 %, RMS +16.8 %) | go easy, 50 (MDF −8.1 %, RMS +16.8 %) |

The demo signal is synthetic and strongly peaked, so this agreement is the best
case. On real recordings the whole-plane mask and the end-of-window edge effects
will separate the two slightly. The design still holds if the difference is
small: check it on the first twenty real recordings before relying on it.

Cost after the change: one transform per channel, unchanged at about 2.4 s for
30 s, plus a few hundred microseconds of series arithmetic. The shortest useful
check costs 0.46 s of transform.

### 3.5 The mask has to become causal

Today the mask threshold is 0.9 times the mean power of the whole plane. During
a live hold the plane is not known, so the threshold would move as the recording
grows and early frames would be judged against a threshold set by later data.

On the demo, masking with the baseline window's mean instead of the whole
plane's changes the median frequency by at most 0.01 Hz, and the endpoint delta
by nothing (−41.0 % either way). So the baseline-derived mask is safe, and it
makes a live window and a file analysis describe the same thing.

## 4. What a short hold cannot claim

- A ready from an 8 s hold is weaker evidence than a ready from 30 s. Eight
  seconds says the muscle is not tiring at this load yet. It does not say the
  muscle is recovered from yesterday.
- The two limits were characterised on sustained holds. A short hold measures
  the same two things over a smaller change, so the same 5 % and 10 % limits are
  being applied where the change has had less time to develop. Expect the
  distribution of scores to shift down, and set the limits from short holds once
  there are enough of them, not by importing the 30 s ones.
- Every synthetic number here is a harmonic mixture with additive noise. A real
  EMG has an interference pattern, so its per-epoch median frequency wanders far
  more than the 0.01 % seen here. There are no real human recordings on this
  machine, so the noise floor and the false-alarm rate of the detector are
  unmeasured. Twenty real holds, ten fresh and ten after a hard set, would
  settle both. Without them the detector ships with a confidence flag rather
  than a promise.
- Fatigue onset at 8 s of a submaximal hold does not mean the muscle is fatigued
  for the session. It means it is tiring at that load. The wording on screen has
  to keep that difference.

## 5. Result contract

New fields per channel, additive, so nothing on the client breaks:

```
onset_s         float | None   first crossing, seconds from the start of the hold
confirmed_s     float | None   when the app could first have acted
onset_mdf       float | None   change at the crossing, per cent
onset_rms       float | None
stop_s          float | None   where the stopping rule closed the hold
verdict_at_stop dict           {status, score, delta_mdf, delta_rms} at stop_s
mode            str            'onset' or 'sustained'
noise_hz        float          baseline MAD of the MDF epochs, in hertz
```

Unchanged: `status`, `score`, `level`, `delta_mdf`, `delta_rms`, `mdf_start`,
`mdf_end`, `k_mdf`, `k_rms`, `nfi`, `strip`, `analysed_seconds`.

Storage needs no migration. `results.detail` is free-form JSON and the client
already stores whole result objects.

`/save` has to change one line. It refuses a result set whose `nfi` is null,
which today is the same thing as "nothing measured" because NFI is computed on
the same path. Once the verdict comes from the onset path, a valid result can
carry `nfi = null` for a recording under the NFI's own minimum. The gate belongs
on "no channel produced a verdict", not on NFI.

## 6. Client changes

Small, and mostly copy:

1. Hide the fixed 30 s where it is a promise: "Start a check", "Hold for 15
   seconds". A live count replaces the countdown only at stage B, when the app
   really can say stop.
2. The result screen gains one line: "Fatigue started 8 seconds in", and the
   hold length it actually used. Five lines above the fold is the budget, and
   this one earns its place because it is the new information.
3. `whyPlain` must read `level`, not `status`, because it tests a value the
   server never sends. Fix it in the same change, since the new screen gives
   `level` more weight.
4. The plane plot's green region is drawn as "RMS under 10 and MDF above −5".
   The server's `level = 'low'` is not that rule, so the plot and the verdict can
   disagree on the same data. Make them one rule.

## 7. Protocol

Stage A, file. The athlete exports from the amplifier's own software and uploads
the file. The app cannot say stop during a hold it never sees until the end, so
stage A shortens the protocol without interrupting anything: the athlete holds
15 s instead of 30, and the result reports where fatigue started. On the demo all
eight channels give the same light at 15 s as at 30 s, and the score is within
5 points. A 15 s default is the one number to change in the copy, and the 30 s
hold stays available.

Stage B, live. The browser already reads the sensor. `myoblue-live.js` connects
over Web Serial, `myoblue-capture.js` collects the bursts into a recording, and
the finished capture is turned into a CSV and handed to the normal upload path.
So the samples are already in the page during the hold, and nothing has to tail
an amplifier's export from outside.

What is missing is that the capture is only looked at when it is finished. The
capture object already exposes `length()`, `sensors()`, `done()` and `build()`,
so a live mode is a loop that calls `build()` on the partial capture once a
second and posts it, with the onset detector and the stopping rule answering on
the growing buffer. One sensor at 1 kHz is about 2 kB per second, so the traffic
is trivial, and the stopping rule decides when the athlete can let go while the
Stop button stays as their override.

Two things this changes in the app's own constants. `myoblue-live.js` records a
fixed `SECONDS = 30` and `myoblue-capture.js` aims for the same, so the 15 s
default in stage A is one constant in each. And the capture already removes each
channel's median before upload, because the raw values sit on a large offset,
which is the same defect the file path has and does not fix.

## 8. Tests

The suite has 69 tests and no test of `strip_payload`, of a short recording, or
of the `level` to `status` mapping. Add:

1. A 12 s fixture with a known drop reads the same light as its 30 s version.
2. A 7 s fixture reads a verdict, and a 6 s one returns grey with the floor in
   the tip. By construction the floor is 5.5 s (2.5 s baseline, a 2 s window,
   one confirming window); measured, a 7 s hold fires and a 6 s hold does not.
3. Flip the sign of the MDF change in the detector and confirm the suite fails.
   Same for RMS.
4. A fresh 12 s fixture never reports an onset.
5. An amplitude-only change and a frequency-only change never report an onset.
6. The stopping rule closes the demo's GM at 13 s and BF at 15 s, within 1 s.
7. The demo's eight channels still give the same light and score as today, to
   the point, so the change is additive to the existing verdict.
8. `strip_payload` runs on a 69 by 6000 plane and its MDF trace stays in band.

## 9. Open questions

1. Stage A default: 15 s, or keep 30 s and only add the onset line? On the demo
   a 15 s hold gives the same light and a score within 5 points for all eight
   channels, so it halves the hold at no cost in verdict. I recommend 15 s, with
   30 s still offered. The variable hold waits for stage B. Fifteen is also the
   floor: a fixed 10 s hold calls BF ready where 30 s says go easy, so a shorter
   default would fail the gradual case.
2. Should a green result be allowed to stop early, or does it run the cap? A
   green from 15 s has to be worded as "no fatigue in 15 s". Shortening every
   check is the better product; it is a weaker claim about recovery, and the
   wording has to carry that.
3. The verdict at the stop, or the worst light the whole hold ever showed? They
   differ for a muscle that crosses and then recovers, which is exactly the
   compensation pattern the paper describes.
4. Is `onset_s` a number the lab wants to publish, or an internal detail? It is
   the one new quantity, and it needs its own validation before it appears in a
   paper.
5. Where do twenty real holds come from? Without them the noise floor is a
   guess, and the detector's false-alarm rate is unknown.

## 10. Order of work

Each step ships on its own and leaves the app working.

1. Fix the audit findings, calibration first. The band calibration changes the
   plane everything else is read from; the DC offset and the `r` cancellation are
   verdict-level. The new detector should not be built on top of any of them.
2. Add the onset detector and the stopping rule to `engine.py` as new functions
   beside `fatiguability`, return the new fields, and add tests 1 to 6. No
   client change yet. The verdict does not move.
3. Move the verdict onto the onset path for recordings under 15 s, and on the
   endpoint for 15 s and over, then compare the two on every recording that has
   both. Client copy change.
4. Stage B, live capture, only if the lab has a watcher for its amplifier.

## Appendix: the audit

An audit of this build ran alongside the design. It found six defects on the path
the onset work builds on, all of them in the verdict and the plane rather than in
the client. They are being fixed before step 2, and their reproductions are held
outside this repository until they are. The one that mattered most for this
design was in the aggregate plane, and it is fixed: see section 1.
