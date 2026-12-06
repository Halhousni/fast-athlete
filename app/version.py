"""What is running.

`VERSION` is bumped by hand when the deployed behaviour changes. `BUILD` is the
commit the image was built from, so a running container can be traced back to a
line of history:

    FAST_BUILD=$(git rev-parse --short HEAD) docker compose up -d --build

An unset `FAST_BUILD` reads as 'local', which is what a development copy
shows.
"""
from __future__ import annotations

import os

VERSION = '0.14'

# 0.01  one file, one transform per channel, a PIN, a traffic light
# 0.02  the paper's measure, accounts, four chapters, the etched dial
# 0.03  the aggregate plane loses no band power and sums the bands at one scale
# 0.04  the result screen says where the fatigue started, not only that it did
# 0.05  the result screen says where the energy sits across 8-200 hertz
# 0.06  the body is real geometry on the result and home screens, not line art
# 0.07  the body card follows its container, names what it colours, and opens on the worse side
# 0.08  the body card stays inside the home layout, and frees its scene when it leaves
# 0.09  a database written before the engine column can save a check again
# 0.10  infinite samples count as gaps, a time axis is never a muscle, and named muscles can be unticked
# 0.11  a phantom sensor cannot stall a capture, the serial port reconnects, and the results card survives Home and sign-in
# 0.12  the sensor card shows the live signal, and the capture is labelled with its muscle
# 0.13  the sensor card no longer claims Firefox cannot connect
# 0.14  the body is neutral grey, so amber muscle reads as amber and not as stone


def build_id() -> str:
    return os.environ.get('FAST_BUILD', 'local')


def info(engine_version: str | None = None) -> dict:
    data = {'version': VERSION, 'build': build_id()}
    if engine_version:
        data['engine'] = engine_version
    return data


def label(engine_version: str | None = None) -> str:
    parts = [f'FAST {VERSION}']
    if engine_version:
        parts.append(engine_version)
    build = build_id()
    if build and build != 'local':
        parts.append(build)
    return ' · '.join(parts)
