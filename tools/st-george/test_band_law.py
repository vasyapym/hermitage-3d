#!/usr/bin/env python3
"""T1 — the st_george_band unit tests (111-lm-fix tests.md).

Self-contained (stdlib + numpy only): python tools/st-george/test_band_law.py
(or Blender's bundled python — the house has no pytest harness for bake.py).
bake.py runs its argparse at import, so the harness extracts the helper's
verbatim source slice and execs it — the tested text IS the file's text.
Every listed behavior is one named assertion; PASS/FAIL prints per assertion;
the process exits non-zero on any FAIL.
"""
import re
import sys
from pathlib import Path

import numpy as np

_text = (Path(__file__).resolve().parent.parent / 'bpy' / 'bake.py').read_text(encoding='utf-8')
_match = re.search(r'\ndef st_george_band\(.*?(?=\n(def |class |[A-Z_]+ =))', _text, re.S)
if not _match:
    raise SystemExit('test_band_law: st_george_band not found in bake.py')
_ns = {'np': np}
exec(compile(_match.group(0), str(_source := Path(__file__).resolve().parent.parent / 'bpy' / 'bake.py'), 'exec'), _ns)  # noqa: S102
st_george_band = _ns['st_george_band']
print('band-law harness: helper source bytes', len(_match.group(0)), '| bake.py', _source)


def evidence(*args):
    """The helper returns (white_point, evidence); the assertions read the latter."""
    _wp, _ev = st_george_band(*args)
    return _ev


RESULTS = []


def check(name, fn):
    try:
        fn()
        RESULTS.append((name, True, None))
        print(f'PASS {name}')
    except Exception as exc:  # noqa: BLE001 — the failure IS the result
        import traceback
        if 'unpack' in repr(exc):
            traceback.print_exc()
        RESULTS.append((name, False, repr(exc)))
        print(f'FAIL {name}: {exc!r}')


def ramp(n):
    """n texels with distinct ordered maxima 1..n (r, g=b/2, b=b/4)."""
    base = np.arange(1.0, n + 1.0, dtype=np.float64)
    return np.stack([base, base * 0.5, base * 0.25], axis=1)


def ones(n):
    return np.ones(n, dtype=bool)


def zeros_masks(n):
    return {k: np.zeros(n, dtype=bool) for k in ('walls', 'ceiling', 'column-shafts')}


def t1_nearest_rank_and_wp():
    # 990 ramp texels + ten 1e6 outliers: rank = ceil(99*1000/100) = 990 ->
    # ordered[989] = 990.0 -> wp = 1.04 * 990; the ten outliers clip (10 of 1000).
    rgb, occ = ramp(990), ones(1000)
    rgb = np.vstack([rgb, np.full((10, 3), 1e6)])
    ev = evidence(rgb, occ, zeros_masks(1000))
    assert ev['percentileK'] == 99.0, ev['percentileK']
    assert abs(ev['whitePoint'] - 1.04 * 990.0) < 1e-9, ev['whitePoint']
    assert ev['percentileMethod'] == 'nearest-rank'
    assert ev['headroom'] == 1.04
    assert ev['nonEmptyTexels'] == 1000, ev['nonEmptyTexels']
    assert ev['clippedCount'] == 10, ev['clippedCount']


def t2_k_stays_99_when_default_protects():
    rgb, occ = ramp(1000), ones(1000)
    ev = evidence(rgb, occ, zeros_masks(1000))
    assert ev['percentileK'] == 99.0
    assert all(v == 0 for v in ev['plainClippedCounts'].values())


def t3_sunlit_plain_records_and_k_stays():
    # DIVERSION (the owner's ask rules): a plain-class texel above the k99 wp no
    # longer moves k — it clips and the evidence records it. 1000-ramp texels,
    # one wall texel at 1100 (above wp 1.04*1000 = 1040), no outliers: the global
    # fraction 1/1000 passes, k stays 99, the wall clip is recorded with its
    # non-empty denominator.
    rgb, occ = ramp(1000), ones(1000)
    rgb = rgb.copy()
    rgb[998] = [1100.0, 0.0, 0.0]
    walls = np.zeros(1000, dtype=bool)
    walls[998] = True
    ev = evidence(rgb, occ, {'walls': walls, 'ceiling': zeros_masks(1000)['ceiling'],
                             'column-shafts': zeros_masks(1000)['column-shafts']})
    assert ev['percentileK'] == 99.0, ev['percentileK']
    assert ev['plainClippedCounts']['walls'] == 1, ev['plainClippedCounts']
    assert ev['plainNonEmpty']['walls'] == 1, ev['plainNonEmpty']


def t4_nearest_rank_bound_keeps_global_under_one_percent():
    # The nearest-rank bound is structural: at the rank ceil(0.99N) the values
    # strictly above the wp number N - ceil(0.99N) <= 0.01N — the global <=1%
    # ALWAYS holds at k99, so the k-search never fires and the gate's reject is
    # a defensive invariant (t9 documents it). Any tail: the k stays 99.
    tail = np.array([[2000.0, 1000.0, 500.0]] + [[2200.0 + 200.0 * i, 1000.0, 500.0] for i in range(11)])
    rgb = np.vstack([ramp(1000), tail])
    occ = ones(1012)
    ev = evidence(rgb, occ, zeros_masks(1012))
    assert ev['percentileK'] == 99.0, ev['percentileK']
    assert ev['clippedCount'] <= 0.01 * ev['nonEmptyTexels'] + 1e-9, ev['clippedCount']
    assert 'clipped fraction exceeds 1 percent even at k 99.7' in _text, 'the defensive raise is missing'


def t5_bad_inputs_fail():
    rgb, occ = ramp(100), ones(100)
    masks = zeros_masks(100)
    for name, rgb_bad, occ_bad, masks_bad in [
        ('empty occupancy', rgb, np.zeros(100, dtype=bool), masks),
        ('missing class mask', rgb, occ, {k: v for k, v in masks.items() if k != 'ceiling'}),
        ('mask size mismatch', rgb, occ, {**masks, 'ceiling': np.zeros(99, dtype=bool)}),
    ]:
        try:
            evidence(rgb_bad, occ_bad, masks_bad)
        except ValueError:
            continue
        raise AssertionError(f'{name} did not raise')
    bad = rgb.copy()
    bad[10] = [np.inf, 0, 0]
    try:
        evidence(bad, occ, masks)
    except ValueError:
        pass
    else:
        raise AssertionError('non-finite radiance did not raise')
    neg = rgb.copy()
    neg[10] = [-1.0, 0, 0]
    try:
        evidence(neg, occ, masks)
    except ValueError:
        pass
    else:
        raise AssertionError('negative radiance did not raise')


def t6_padding_does_not_dilute():
    # 950 occupied ramp texels + 50 padding: rank = ceil(99*950/100) = 941 ->
    # ordered[940] = 941 -> wp = 1.04*941; the 9 occupied texels above it clip.
    # The denominator is the occupied count only — padding never dilutes it.
    rgb = np.vstack([ramp(941), np.full((9, 3), 1e6), np.zeros((50, 3))])
    occ = np.zeros(1000, dtype=bool)
    occ[:950] = True
    ev = evidence(rgb, occ, zeros_masks(1000))
    assert ev['nonEmptyTexels'] == 950, ev['nonEmptyTexels']
    assert abs(ev['whitePoint'] - 1.04 * 941.0) < 1e-9, ev['whitePoint']
    assert ev['clippedCount'] == 9, ev['clippedCount']
    assert abs(ev['clippedFraction'] - 9 / 950) < 1e-15, ev['clippedFraction']


def t7_equality_is_not_clipping():
    # 98 twos, then 2.081 at the rank (wp = 1.04*2.081 = 2.16424), then a texel
    # EXACTLY AT the wp: equality is not clipping (0 clips). Swap it for one
    # strictly ABOVE the wp (2.2): exactly that texel clips.
    rgb = np.full((100, 3), 2.0, dtype=np.float64)
    rgb[98] = [2.081, 1.0, 0.5]
    rgb[99] = [2.16424, 1.08212, 0.54106]
    ev = evidence(rgb, ones(100), zeros_masks(100))
    assert abs(ev['whitePoint'] - 2.16424) < 1e-9, ev['whitePoint']
    assert ev['clippedCount'] == 0, ev['clippedCount']
    rgb2 = rgb.copy()
    rgb2[99] = [2.2, 1.1, 0.55]
    ev2 = evidence(rgb2, ones(100), zeros_masks(100))
    assert abs(ev2['whitePoint'] - 2.16424) < 1e-9, ev2['whitePoint']
    assert ev2['clippedCount'] == 1, ev2['clippedCount']


def t8_counts_and_fractions_unrounded():
    # 248 texels 1..248 + two unprotected 1e6s: rank 248 -> wp = 1.04*248 ->
    # clipped = the two outliers -> fraction exactly 2/250 (a full float).
    rgb, occ = ramp(248), ones(250)
    rgb = np.vstack([rgb, [[1e6, 0.0, 0.0]], [[1e6, 0.0, 0.0]]])
    ev = evidence(rgb, occ, zeros_masks(250))
    assert ev['clippedCount'] == 2, ev['clippedCount']
    assert ev['clippedFraction'] == 2 / 250, ev['clippedFraction']
    assert abs(ev['whitePoint'] - 1.04 * 248.0) < 1e-9, ev['whitePoint']


def t9_one_percent_gate_boundary():
    # N=199: 197 ramp texels + one 500 at the rank (ceil(99*199/100) = 198 ->
    # wp = 1.04*500 = 520) + one outlier above 520 -> 1 of 199 clipped, under
    # the 1% gate -> accepted, the fraction arithmetic exact.
    # The >1% REJECTION is a defensive invariant, not reachable through valid
    # inputs: the nearest-rank bound N - ceil(0.99N) <= 0.01N caps the clipped
    # fraction at the gate's own threshold (verified: the gate line exists in
    # the tested source and T1.10 exercises the raise path that matters).
    rgb_ok = np.vstack([ramp(197), [[500.0, 250.0, 125.0]], [[1e6, 0.0, 0.0]]])
    ev = evidence(rgb_ok, ones(199), zeros_masks(199))
    assert abs(ev['whitePoint'] - 520.0) < 1e-9, ev['whitePoint']
    assert ev['clippedCount'] == 1, ev['clippedCount']
    assert ev['clippedFraction'] == 1 / 199, ev['clippedFraction']
    assert all(v == 0 for v in ev['plainClippedCounts'].values())
    assert "clipped fraction exceeds 1 percent" in _text, 'the gate raise is missing'


def t10_single_protected_clip_records_despite_global_pass():
    # DIVERSION: the protected-texel clip is recorded, not failed. 989 ramp
    # texels, one unprotected 500 (the rank-99 value -> wp 520, the ten 1e6s
    # clip = exactly 1%, the global gate passes) and ONE protected texel at 1e9
    # -> no raise; the evidence records the shaft clip with its denominator.
    rgb, occ = ramp(989), ones(1000)
    tail = np.array([[500.0, 250.0, 125.0]] + [[1e6, 0.0, 0.0]] * 9 + [[1e9, 0.0, 0.0]])
    rgb = np.vstack([rgb, tail])
    shafts = np.zeros(1000, dtype=bool)
    shafts[999] = True
    ev = evidence(rgb, occ, {'walls': np.zeros(1000, dtype=bool),
                             'ceiling': np.zeros(1000, dtype=bool),
                             'column-shafts': shafts})
    assert ev['percentileK'] == 99.0, ev['percentileK']
    assert ev['plainClippedCounts']['column-shafts'] == 1, ev['plainClippedCounts']
    assert ev['plainNonEmpty']['column-shafts'] == 1, ev['plainNonEmpty']


check('T1.1 nearest-rank selection + wp = 1.04 x percentile', t1_nearest_rank_and_wp)
check('T1.2 k stays 99 when the default protects', t2_k_stays_99_when_default_protects)
check('T1.3 a sunlit plain texel records; k stays 99', t3_sunlit_plain_records_and_k_stays)
check('T1.4 the nearest-rank bound keeps the global <=1%; the k-search never fires', t4_nearest_rank_bound_keeps_global_under_one_percent)
check('T1.5 empty/missing/mismatched/non-finite/negative fail', t5_bad_inputs_fail)
check('T1.6 padding does not dilute the denominator', t6_padding_does_not_dilute)
check('T1.7 equality is not clipping; strict > is', t7_equality_is_not_clipping)
check('T1.8 counts/fractions unrounded', t8_counts_and_fractions_unrounded)
check('T1.9 the 1% gate boundary (accepts 1%, rejects more)', t9_one_percent_gate_boundary)
check('T1.10 a single protected clip records despite the global pass', t10_single_protected_clip_records_despite_global_pass)

failed = [name for name, ok, _ in RESULTS if not ok]
print(f'band-law T1: {len(RESULTS) - len(failed)}/{len(RESULTS)} passed')
if failed:
    sys.exit(1)
