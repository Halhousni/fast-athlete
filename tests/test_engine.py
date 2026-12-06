"""Engine tests: the rate is real hertz, and the colour always matches the score."""
import os
import sys

import numpy as np
import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'app'))

import engine  # noqa: E402


def tone(freq_hz: float, fs: float, seconds: float = 30.0) -> np.ndarray:
    t = np.arange(0, seconds, 1.0 / fs)
    return np.sin(2 * np.pi * freq_hz * t)


@pytest.mark.parametrize('fs_true', [200.0, 250.0, 300.0, 1000.0, 2000.0])
def test_reported_frequency_is_the_true_frequency(fs_true):
    """A 20 Hz tone must read 20 Hz whatever the device rate was.

    This is the regression test for the old `_run_fast`, which labelled any
    recording between 200 and 400 Hz as 200 Hz without resampling it: a 20 Hz
    tone read 15.9 Hz at 250 Hz and 13.4 Hz at 300 Hz.
    """
    sig = tone(20.0, fs_true)
    resampled, fs = engine.resample_to_200(sig, fs_true)
    Tx, freqs = engine.transform(resampled, fs)
    mif = engine.mean_instantaneous_frequency(Tx, freqs)
    measured = float(np.nanmedian(mif))
    assert measured == pytest.approx(20.0, rel=0.03), f'at {fs_true} Hz got {measured:.2f}'


@pytest.mark.parametrize('fs_true', [250.0, 300.0, 1000.0, 2000.0])
def test_resample_rate_is_truthful(fs_true):
    _, fs = engine.resample_to_200(tone(20.0, fs_true), fs_true)
    assert fs == pytest.approx(200.0, rel=0.001)


def test_low_rate_recording_keeps_its_rate():
    sig = tone(20.0, 150.0)
    resampled, fs = engine.resample_to_200(sig, 150.0)
    assert fs == 150.0
    assert len(resampled) == len(sig)


@pytest.mark.parametrize('nfi', [-10, 0, 7, 14.9, 15, 20, 34.9, 35, 40, 55, 80])
def test_score_and_status_cannot_disagree(nfi):
    score = engine.score_from_nfi(nfi)
    status = engine.status_from_score(score)
    assert 0 <= score <= 100
    assert (status == 'green') == (score >= 70)
    assert (status == 'amber') == (40 <= score < 70)
    assert (status == 'red') == (score < 40)


def test_threshold_edges():
    assert engine.status_from_score(engine.score_from_nfi(14.9)) == 'green'
    assert engine.status_from_score(engine.score_from_nfi(15.1)) == 'amber'
    assert engine.status_from_score(engine.score_from_nfi(34.9)) == 'amber'
    assert engine.status_from_score(engine.score_from_nfi(35.1)) == 'red'


def test_short_recording_is_grey_not_green():
    sig = tone(20.0, 200.0, seconds=3.0)
    Tx, freqs = engine.transform(sig, 200.0)
    result = engine.classify(Tx, freqs, 200.0)
    assert result['status'] == 'grey'
    assert 'at least' in result['tip']


def test_flat_signal_is_not_scored():
    sig = np.zeros(200 * 30)
    with pytest.raises(engine.EngineError):
        engine.analyse_channel(sig, 200.0, 'VL')


def test_overall_is_capped_by_the_worst_muscle():
    results = [dict(id='VL', status='green', score=100),
               dict(id='VM', status='green', score=98),
               dict(id='BF', status='red', score=12)]
    verdict = engine.overall(results)
    assert verdict['status'] == 'red'
    assert verdict['worst'] == 'BF'
    assert verdict['mean_score'] == 70


def test_overall_ignores_grey():
    results = [dict(id='VL', status='grey', score=0),
               dict(id='VM', status='amber', score=55)]
    verdict = engine.overall(results)
    assert verdict['status'] == 'amber'
    assert verdict['mean_score'] == 55


def test_overall_all_grey_is_grey():
    verdict = engine.overall([dict(id='VL', status='grey', score=0)])
    assert verdict['status'] == 'grey'
    assert verdict['mean_score'] is None


def test_missing_samples_are_rejected_before_the_transform():
    sig = tone(20.0, 200.0)
    sig[10] = np.nan
    with pytest.raises(engine.EngineError):
        engine.analyse_channel(sig, 200.0, 'VL')


def test_analyse_channel_reports_mdf_and_rms():
    """The indices the method reads: median frequency and amplitude per epoch."""
    sig = tone(20.0, 1000.0, seconds=45.0)
    result = engine.analyse_channel(sig, 1000.0, 'VL')
    assert result['analysed_seconds'] == pytest.approx(30.0, abs=0.1)
    # A 20 Hz tone has its median frequency at 20 Hz.
    assert result['mdf_start'] == pytest.approx(20.0, abs=2.5)
    assert result['delta_mdf'] == pytest.approx(0.0, abs=5.0)
    assert result['delta_rms'] == pytest.approx(0.0, abs=10.0)
    assert result['level'] == 'low'
    # The LOW centroid is not computed any more: it carries no fatigue direction.
    assert 'centroid' not in result


# ── the verdict itself ───────────────────────────────────────────────────────
# Without these, swapping `mif_baseline - mif_median` for the reverse would turn
# every fatigued muscle green and the suite would still pass.

def stationary(freq_hz: float, fs: float, seconds: float = 30.0) -> np.ndarray:
    return tone(freq_hz, fs, seconds)


def slowing(fs: float = 200.0, seconds: float = 30.0,
            start_hz: float = 25.0, end_hz: float = 15.0) -> np.ndarray:
    """A contraction whose spectral content slides down: what fatigue looks like."""
    n = int(fs * seconds)
    t = np.arange(n) / fs
    freq = np.linspace(start_hz, end_hz, n)
    phase = 2 * np.pi * np.cumsum(freq) / fs
    return np.sin(phase)


def test_a_steady_contraction_is_recovered():
    result = engine.analyse_channel(stationary(20.0, 200.0), 200.0, 'VL')
    assert result['nfi'] == pytest.approx(0.0, abs=5.0)
    assert result['status'] == 'green'
    assert result['score'] >= 70


def test_a_slowing_contraction_is_not_green():
    result = engine.analyse_channel(slowing(), 200.0, 'VL')
    assert result['nfi'] > 10, f"NFI came out {result['nfi']}"
    assert result['status'] in ('amber', 'red')


def test_a_steep_slowdown_is_red():
    """A contraction that drops quickly and stays low.

    The statistic compares the median of the recording with the median of the
    first five seconds, so a slow linear sweep only reaches about a third of its
    drop (the median of a ramp is its midpoint). A step-like loss of frequency
    is what reads as severe fatigue.
    """
    fs, seconds = 200.0, 30.0
    n = int(fs * seconds)
    t = np.arange(n) / fs
    freq = 12.0 + 23.0 * np.exp(-t / 2.0)
    sig = np.sin(2 * np.pi * np.cumsum(freq) / fs)
    result = engine.analyse_channel(sig, fs, 'VL')
    assert result['status'] == 'red', f"NFI came out {result['nfi']}"
    assert result['score'] < 40


def test_the_aggregate_stays_flat_on_a_flat_spectrum():
    """Bands must be summed with comparable scale, and nothing may be dropped.

    Two defects made the aggregate read high on a flat spectrum: each band's
    transform returns a different power for the same input variance, and writing
    the scattered rows with `out[cell] += row` kept only one of the rows that
    landed in a cell, which cost a low band about four fifths of its power. A
    flat spectrum must stay flat, so the aggregate's median frequency and one
    transform's over the same band have to agree.
    """
    rng = np.random.default_rng(3)
    sig = rng.standard_normal(int(30 * 200))
    aggregate, grid = engine.transform_fa(sig, 200.0)
    single, freqs = engine.transform_single(sig, 200.0)
    band = (freqs >= engine.BAND_LOW) & (freqs <= engine.BAND_HIGH)
    one = float(np.nanmedian(engine.median_frequency_series(single[band], freqs[band], 200.0)))
    many = float(np.nanmedian(engine.median_frequency_series(aggregate, grid, 200.0)))
    assert one == pytest.approx(18.0, abs=2.0), f'the reference itself moved: {one}'
    assert many == pytest.approx(one, abs=1.5), f'aggregate {many} Hz, single {one} Hz'


def test_the_bundled_demo_gives_the_designed_verdict():
    """The demo was built with a known amount of fatigue in four muscles."""
    import ingest
    path = os.path.join(os.path.dirname(__file__), '..', 'app',
                        'demo_recording.csv')
    # The demo has no time column, so the rate is supplied, as the page does.
    parsed = ingest.load(open(path, 'rb').read(), 'demo_recording.csv', fs=1000.0)
    got = {}
    for channel in parsed.channels:
        if channel['drop_reason']:
            continue
        got[channel['name']] = engine.analyse_channel(channel['data'], parsed.fs,
                                                      channel['name'])
    expected = {'VL': 'green', 'VM': 'green', 'RF': 'green', 'TA': 'green',
                'BF': 'amber', 'ST': 'amber', 'GM': 'red', 'GL': 'red'}
    assert {k: v['status'] for k, v in got.items()} == expected
    # ... and the classes behind the colours.
    levels = {k: v['level'] for k, v in got.items()}
    assert levels == {'VL': 'low', 'VM': 'low', 'RF': 'low', 'TA': 'low',
                      'BF': 'medium', 'ST': 'medium', 'GM': 'high', 'GL': 'high'}
    # Fatigued channels lost frequency and gained amplitude, as the method expects.
    for muscle in ('BF', 'GM'):
        assert got[muscle]['delta_mdf'] < -5
        assert got[muscle]['delta_rms'] > 10
    # The four fresh muscles never cross, and the four fatigued ones do, before
    # the hold ends with room to spare.
    for muscle in ('VL', 'VM', 'RF', 'TA'):
        assert got[muscle]['strip']['onset_s'] is None, muscle
    for muscle in ('BF', 'ST', 'GM', 'GL'):
        onset = got[muscle]['strip']['onset_s']
        assert onset is not None and 5.0 <= onset <= 14.0, (muscle, onset)
        assert got[muscle]['strip']['confirmed_s'] > onset


def test_the_strip_carries_what_the_plot_needs():
    """Baseline and one amplitude value per column, on the plane's own columns."""
    sig = np.random.default_rng(11).standard_normal(20000) * 0.2
    result = engine.analyse_channel(sig, 1000.0, 'VL')
    strip = result['strip']
    assert strip['baseline_s'] == engine.REFERENCE_S
    assert len(strip['rms']) == strip['cols']
    assert all(v > 0 for v in strip['rms'])
    assert len(strip['mdf']) == strip['cols']
    assert strip['stop_s'] is None, 'a file recording has no stop time'


def test_the_amplitude_series_follows_the_signal():
    """A recording that doubles halfway must show it in the strip's rms."""
    rng = np.random.default_rng(3)
    quiet = rng.standard_normal(10000) * 0.1
    loud = rng.standard_normal(10000) * 0.3
    result = engine.analyse_channel(np.concatenate([quiet, loud]), 1000.0, 'VL')
    rms = result['strip']['rms']
    early = float(np.mean(rms[:5]))
    late = float(np.mean(rms[-5:]))
    assert late > 2.0 * early, f'early {early:.3f} late {late:.3f}'


def test_onset_reports_the_window_where_fatigue_starts():
    """Flat, then a step at 10 s: the detector must land on the step, not later."""
    t = np.arange(60) * engine.EPOCH_S
    mdf = np.where(t >= 10.0, 18.0, 20.0)        # a 10 % fall
    rms = np.where(t >= 10.0, 1.2, 1.0)          # and a 20 % rise
    out = engine.onset_series(mdf, rms)
    assert out['onset_s'] is not None
    assert abs(out['onset_s'] - 10.0) <= 1.5, out
    assert out['confirmed_s'] > out['onset_s']


def test_onset_is_silent_when_only_one_measure_moves():
    """The method reads fatigue from the pair, so half the evidence is not enough."""
    n = 60
    mdf = np.where(np.arange(n) >= 20, 18.0, 20.0)   # frequency falls
    flat_rms = np.full(n, 1.0)                       # amplitude unchanged
    assert engine.onset_series(mdf, flat_rms)['onset_s'] is None
    steady_mdf = np.full(n, 20.0)
    rising = np.where(np.arange(n) >= 20, 1.3, 1.0)  # amplitude alone
    assert engine.onset_series(steady_mdf, rising)['onset_s'] is None


def test_onset_bails_out_on_a_series_too_short_to_judge():
    """A hold shorter than baseline plus two windows cannot have an onset."""
    out = engine.onset_series(np.full(6, 20.0), np.full(6, 1.0))
    assert out == {'onset_s': None, 'confirmed_s': None}


# ── the wide band profile ───────────────────────────────────────────────────

def _noise_band(lo, hi, fs, seconds, seed):
    """White noise shaped to sit between lo and hi."""
    from scipy.signal import butter, sosfiltfilt
    rng = np.random.default_rng(seed)
    raw = rng.standard_normal(int(seconds * fs))
    sos = butter(4, [lo / (0.5 * fs), hi / (0.5 * fs)], btype='band', output='sos')
    return sosfiltfilt(sos, raw)


def test_energy_moving_down_is_called_down():
    fs = 1000.0
    high = _noise_band(100, 200, fs, 5.0, 1)
    low = _noise_band(10, 40, fs, 5.0, 2)
    profile = engine.band_profile(np.concatenate([high, low]), fs, 10.0)
    assert profile['direction'] == 'down'
    assert profile['centre_end_hz'] < profile['centre_start_hz']
    assert profile['js'] > engine.PROFILE_FLAT


def test_energy_moving_up_is_called_up():
    fs = 1000.0
    low = _noise_band(10, 40, fs, 5.0, 3)
    high = _noise_band(100, 200, fs, 5.0, 4)
    profile = engine.band_profile(np.concatenate([low, high]), fs, 10.0)
    assert profile['direction'] == 'up'
    assert profile['centre_end_hz'] > profile['centre_start_hz']


@pytest.mark.parametrize('seed', [100, 101, 102, 103, 104, 105])
def test_a_steady_spectrum_is_flat(seed):
    """Six independent stationary recordings, because one lucky seed proves
    nothing about a threshold that sits on the estimator's own noise."""
    fs = 1000.0
    sig = _noise_band(20, 180, fs, 10.0, seed)
    profile = engine.band_profile(sig, fs, 10.0)
    assert profile['direction'] == 'flat'


def test_a_quiet_tail_gets_no_profile():
    """A release at the end must not be described as a spectral change."""
    fs = 1000.0
    loud = _noise_band(20, 180, fs, 8.0, 9)
    quiet = 0.01 * _noise_band(20, 180, fs, 2.0, 10)
    assert engine.band_profile(np.concatenate([loud, quiet]), fs, 10.0) is None


def test_the_profile_is_a_share_of_one():
    fs = 1000.0
    sig = _noise_band(20, 180, fs, 10.0, 6)
    profile = engine.band_profile(sig, fs, 10.0)
    assert sum(profile['start']) == pytest.approx(1.0, abs=1e-3)
    assert sum(profile['end']) == pytest.approx(1.0, abs=1e-3)


def test_bands_stop_below_nyquist():
    """At 300 Hz the top edge cannot be 200 Hz, so the list is cut."""
    fs = 300.0
    sig = _noise_band(20, 120, fs, 10.0, 7)
    profile = engine.band_profile(sig, fs, 10.0)
    assert profile['edges'][-1][1] <= 135.0
    assert len(profile['edges']) == 6


def test_a_short_recording_has_no_profile():
    fs = 1000.0
    assert engine.band_profile(np.random.default_rng(8).standard_normal(3000), fs, 3.0) is None
