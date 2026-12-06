"""The 3D body card ships as static assets and one module.

These tests only check what the server promises: the page links the module and
its import map, the module is served as JavaScript, and the muscle model is
served intact as glTF. The rendering itself is covered by looking at it.
"""
import importlib
import os
import struct
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'app'))

from fastapi.testclient import TestClient  # noqa: E402


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv('FAST_DATA_DIR', str(tmp_path))
    import app as app_module
    importlib.reload(app_module)
    return TestClient(app_module.app)


def test_page_loads_the_body_module(client):
    html = client.get('/').text
    assert '/static/bodymap3d.js' in html


def test_body_module_is_served_as_javascript(client):
    response = client.get('/static/bodymap3d.js')
    assert response.status_code == 200
    assert 'javascript' in response.headers['content-type']
    body = response.text
    assert 'export function mount' in body
    assert 'window.FAST3D' in body
    # The page runs under script-src 'self', so nothing may be a bare specifier
    assert "from './vendor/three/three.module.min.js'" in body


def test_muscle_model_is_a_glb(client):
    response = client.get('/static/models/muscles.glb')
    assert response.status_code == 200
    data = response.content
    magic, version, length = struct.unpack('<III', data[:12])
    assert magic == 0x46546C67          # 'glTF'
    assert version == 2
    assert length == len(data)
    assert len(data) > 500_000          # the pruned muscle layer, not a stub


def test_three_is_vendored(client):
    response = client.get('/static/vendor/three/three.module.min.js')
    assert response.status_code == 200
    assert len(response.content) > 100_000
