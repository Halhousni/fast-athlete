# Where the energy moved

A reading on the result screen. It says how the balance of energy across the
spectrum changed between the start of a recording and the end. It does not
decide anything, and the verdict above it does not read it.

## Why it exists

The plane stops at 35 Hz because that is where the FAST bands are defined. On
the lab recordings the difference between a fresh muscle and a tired one is
clearest between 40 and 200 Hz. A user who sees only the 1–35 Hz plane is
seeing the quiet end of the evidence. This section reports the wide band, in
plain numbers, next to the plane.

## What is measured

Eight bands, fixed edges, hertz:

    8–15, 15–25, 25–40, 40–60, 60–90, 90–130, 130–170, 170–200

For each band, the share of the total energy between 8 and 200 Hz. The first
two seconds of the recording are compared with the last two seconds. Each share
is a fraction of one, so electrode gain cancels: a loud recording and a quiet
one with the same spectral shape give the same eight numbers. That property is
why the comparison is worth showing at all, because absolute amplitude cannot
be compared between people.

The top edge is cut below Nyquist, so a device sampling at 300 Hz gets six
bands and a device at 500 Hz gets seven. A recording shorter than six seconds,
or one whose first or last two seconds sit below a fifth of the recording's
average level, gets no profile at all. A release at the end of a hold must not
be described as a spectral change.

## The threshold, measured rather than chosen

Two adjacent two second windows inside one hold differ by a Jensen–Shannon
distance of 0.069 at the median and 0.116 at the ninety-fifth percentile. That
is the estimator's own noise on this kind of signal, not physiology. So:

- a move is reported only when the distance exceeds 0.12
- and the energy centre moves at least five per cent
- otherwise the answer is "the balance barely moved", which is the usual
  answer inside a single hold

The measured distributions overlap: first against last two seconds of a whole
hold gives 0.084 at the median against the null's 0.069. Within one hold at a
fixed nominal force, the band shape moves very little. Any screen that
dramatised this would be showing noise, so the copy does not dramatise it.

## What it looks like on real recordings

On the bundled demo, gastrocnemius medialis moves from an energy centre of 21
to 12 Hz, a distance of 0.68, with the 8–15 band gaining 14 points of share and
15–25 losing 12. The other six channels in the file read "barely moved", which
is right: the demo was built to fatigue one muscle pair.

On the lab recordings, nine of ten holds read "barely moved". That is the
honest result for one hold. The state difference that the data does support is
between a fresh and a fatigued muscle, not within a single hold, and it needs a
reference to compare against.

## Where a decision could come from later

At matched force, a fresh muscle and a tired one differ by 40 to 50 points of
share in the edge bands, in opposite directions at light and heavy load. A
classifier on the eight shares separates them with a leave-one-subject-out
accuracy of 0.85 at ten per cent of maximum force, against 0.19 for the median
frequency alone, when the force level is held out. That is a real result and it
is the reason this section was built rather than an MDF tweak.

It cannot run on one recording with no reference. The natural next step is a
baseline stored per athlete, comparing each new check against their own earlier
one, which is the only form in which the band pattern carries information the
median does not.

## What drawing it changed

The first layout compared the first two seconds of the thirty second analysis
window with the last two, and on the lab data that produced moves smaller than
the estimator noise. Reading from the whole recording rather than the cap was
the fix, together with the measured threshold. The card also has to survive a
result where nothing moves, which is why the empty state is written copy rather
than a blank chart.
