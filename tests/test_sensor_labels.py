"""The muscle the athlete picks has to mean the same muscle to the server.

The live card labels a capture with the muscle under the sensor, as a column
name, and the server decides what that channel is by matching the name. If the
two lists drift apart the athlete picks "Vastus lateralis" and the check offers
them "Unrecognised channel". This test reads the picker's list out of the page
and puts every entry through the real matcher.
"""
import os
import re
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'app'))

from ingest import match_muscles  # noqa: E402

LIVE_JS = os.path.join(os.path.dirname(__file__), '..', 'app', 'static', 'myoblue-live.js')

ENTRY = re.compile(r"\{\s*code:\s*'([A-Z]+)',\s*name:\s*'([^']+)',\s*side:\s*'(\w+)'\s*\}")


def picked_muscles() -> list[tuple[str, str, str]]:
    with open(LIVE_JS, encoding='utf-8') as handle:
        return ENTRY.findall(handle.read())


def test_the_picker_offers_muscles():
    found = picked_muscles()
    assert len(found) >= 8, found


def test_every_picked_muscle_is_matched_to_its_own_id():
    for code, name, _side in picked_muscles():
        matched = match_muscles([name])
        assert matched, f'{name} produced no channel'
        assert matched[0]['recognised'], f'{name} was not recognised'
        assert matched[0]['id'] == code, f'{name} matched {matched[0]["id"]}, expected {code}'


def test_the_capture_header_is_the_code_and_cannot_be_split():
    """toCsv writes the code as the header cell.

    The CSV reader sniffs its delimiter and includes a space in the candidates,
    so a single-column file headed "Vastus lateralis" is read as two words and
    arrives as a channel called "Vastus". The code has no space and matches
    exactly.
    """
    for code, _name, _side in picked_muscles():
        assert ' ' not in code and '\t' not in code and ',' not in code
        matched = match_muscles([code])
        assert matched[0]['recognised']
        assert matched[0]['id'] == code


def test_a_mislabelled_capture_is_offered_rather_than_dropped():
    matched = match_muscles(['Sensor 1'])
    assert matched[0]['recognised'] is False
    assert matched[0]['column'] == 'Sensor 1'
