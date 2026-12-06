# Third-party notices

FAST Athlete is MIT licensed. It uses the following.

## MuscleMapJS

`app/static/vendor/musclemap.min.js`

MIT. <https://github.com/abdofallah/MuscleMapJS>, a port of the MuscleMap
SwiftUI SDK by Melih Colpan.

Bundled unmodified except for one added method, `highlightSide(muscle, side,
colour, opacity)`, which tints one side of the body so a single leg can be
highlighted. The bundle is served as a static file and used as-is.

## three.js

`app/static/vendor/three/`

MIT. <https://threejs.org>. r180, vendored: the module build, `GLTFLoader`,
`BufferGeometryUtils`, `RoomEnvironment` and the meshopt decoder. The only edit
is that their bare `three` import is rewritten to a relative path, because the
page runs under `script-src 'self'` with no import map.

## The muscle mesh

`app/static/models/muscles.glb`

**CC BY-SA 4.0.** Derived from [écorché](https://github.com/Charleeh/ecorche)
(MIT-licensed pipeline), which merges two open anatomy datasets: BodyParts3D,
from the Database Center for Life Science, and Z-Anatomy, by Gauthier Kervyn
and the Z-Anatomy contributors. Charges for use: keep this notice, the licence
link and the modification statement below wherever the file is redistributed.

Modifications: reduced to the 203 superficial muscles, meshopt-compressed with
gltfpack (508k to 228k triangles), and the facial muscle group is not drawn.

## wsstpy

A pip dependency, pinned in `app/requirements.txt`.

MIT. <https://github.com/Halhousni/wsstpy>. Wavelet synchrosqueezing in NumPy and
SciPy that reproduces MATLAB's `wsst`. The version in use is reported by
`/healthz` and stored with every result.

## MYOblue-GUI

MIT. <https://github.com/ELEMYO/MYOBLUE-GUI>. The serial framing of the MYOblue
sensor, the battery scale and the choice of what a live view should show come
from this reference interface. No code is copied: FAST Athlete decodes the
stream and draws it in the browser, so nothing has to be installed.

## The method

Daubechies, Lu and Wu, *Applied and Computational Harmonic Analysis* 30(2), 2011.
Thakur, Brevdo, Fuckar and Wu, *Signal Processing* 93(5), 2013.

Zhao, Charoonsrisawad, Ichiyama and Chakrabarty, 2025, for the fatigue measure
itself: the change in median frequency and in RMS across a hold.
