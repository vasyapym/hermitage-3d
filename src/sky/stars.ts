// src/sky/stars.ts — the bright-star catalogue + sidereal placement (the sq-night-law lane's
// free decoration; round-1/DECISION-1.md). Pure: no three, no DOM, no clock.
// The design's rule: V ≤ 2.2 and dec > −27° (what ever rises at 59.9°N) plus Polaris by name;
// precession ignored (≤ 0.4° over 26 y, under a dome pixel).
// DEVIATIONS RECORDED + the review's FIX 2/3 (round-1/FINDINGS.md):
// (1) the rule yields 40 candidates, not the design's 48 — the rule wins over the count;
// (2) the t0 frame ladder set the drawn count 40 → 24 (+40 % → +20 % frame ms);
// (3) the adopted sitting disposition: 0 = the SHIPPING default without hardware evidence —
//     STAR_COUNT 0 ships, the sitting's 24-star run flips the constant; the starless shader
//     must be valid (the rig omits the star declarations/loop at 0);
// (4) FIX 3: the cache writes directions from the CANONICAL minute start (minute·60000),
//     luminances from the CURRENT solar sample every refresh; the sentinel is null (never a
//     valid minute like −1).
import { SITE } from '../content/sky-time';
import { equatorialToHorizontal, gmstDeg } from './lunar';
import { STAR_PEAK, starWeight } from './night';

/** [raDeg, decDeg, vMag] — J2000, Hipparcos-catalogue rounded values, sorted by V ascending.
 * The drawn set is the first STAR_COUNT rows: the 23 brightest + Polaris (by name, the
 * design's «plus Polaris»; the sitting's 24-star run draws exactly these). */
export const BRIGHT_STARS: ReadonlyArray<readonly [number, number, number]> = [
  [101.287, -16.716, -1.46], // Sirius
  [213.915, 19.182, -0.05], // Arcturus
  [279.234, 38.784, 0.03], // Vega
  [79.172, 45.998, 0.08], // Capella
  [78.634, -8.202, 0.13], // Rigel
  [114.826, 5.225, 0.34], // Procyon
  [88.793, 7.407, 0.45], // Betelgeuse (var 0.3-0.6; the quiescent 0.45)
  [297.696, 8.868, 0.76], // Altair
  [68.98, 16.509, 0.86], // Aldebaran
  [201.298, -11.161, 0.97], // Spica
  [247.352, -26.432, 1.06], // Antares
  [116.329, 28.026, 1.14], // Pollux
  [310.358, 45.28, 1.25], // Deneb
  [152.093, 11.967, 1.35], // Regulus
  [113.658, 31.888, 1.58], // Castor
  [81.287, 6.35, 1.64], // Bellatrix
  [81.573, 28.608, 1.65], // Elnath
  [84.053, -1.202, 1.69], // Alnilam
  [85.19, -1.943, 1.74], // Alnitak
  [193.507, 55.96, 1.77], // Alioth
  [51.081, 49.861, 1.79], // Mirfak
  [165.932, 61.751, 1.79], // Dubhe
  [37.955, 89.264, 1.98], // Polaris (by name — inside the 24 drawn whatever the V order)
  [106.957, -26.393, 1.83], // Wezen
  [206.885, 49.313, 1.86], // Alkaid
  [89.882, 44.947, 1.9], // Menkalinan
  [99.428, 16.399, 1.92], // Alhena
  [95.68, -8.159, 1.98], // Mirzam
  [141.897, -8.659, 1.99], // Alphard
  [31.793, 23.462, 2.0], // Hamal
  [17.433, 35.621, 2.05], // Mirach
  [2.097, 29.091, 2.06], // Alpheratz
  [154.994, 19.841, 2.08], // Algieba
  [263.602, 12.56, 2.08], // Rasalhague
  [222.677, 74.155, 2.08], // Kochab
  [86.939, -9.67, 2.09], // Saiph
  [11.055, -17.987, 2.1], // Diphda
  [30.971, 42.33, 2.1], // Almach
  [47.042, 40.956, 2.12], // Algol (var; the quiescent 2.12)
  [177.265, 14.572, 2.14], // Denebola
];

/** The DRAWN star count — the dome loop's bound and the writers'/cache's array contract.
 * 0 = the shipping default (the adopted disposition: no hardware evidence for the frame
 * cost); the sitting's 24-star run sets 24. 0 must generate a valid starless shader (the
 * rig omits the star declarations and the loop entirely). */
export const STAR_COUNT = 0;

/** One star's dome direction in the appearance.ts az/el→vector convention
 * ([cos el·sin az, sin el, −cos el·cos az]) — the law the writer applies per row. */
export function starDirectionVector(
  raDeg: number,
  decDeg: number,
  lstDeg: number,
  latDeg: number,
): readonly [number, number, number] {
  const { elevationDeg, azimuthDeg } = equatorialToHorizontal(raDeg, decDeg, lstDeg, latDeg);
  const elRad = elevationDeg * (Math.PI / 180);
  const azRad = azimuthDeg * (Math.PI / 180);
  const cosEl = Math.cos(elRad);
  return [cosEl * Math.sin(azRad), Math.sin(elRad), -cosEl * Math.cos(azRad)];
}

/** One star's dome luminance at the sun's depth: STAR_PEAK·10^(−0.4·V)·starWeight(V, hSun) —
 * exactly 0 at hSun ≥ 0 (starWeight's clamp). */
export function starLuminance(vMag: number, hSunDeg: number): number {
  return STAR_PEAK * 10 ** (-0.4 * vMag) * starWeight(vMag, hSunDeg);
}

/** The stars' dome directions at an epoch, flat into out (3·STAR_COUNT) — written from the
 * CANONICAL minute start (the cache's law; the rig passes minute·60000). Below-horizon stars
 * keep their true below-horizon direction: the dome's loop only reads d.y > 0. */
export function writeStarDirections(epochMs: number, out: Float32Array): void {
  if (out.length !== STAR_COUNT * 3) throw new RangeError('out must be 3·STAR_COUNT');
  const jd = epochMs / 86400000 + 2440587.5;
  const lst = gmstDeg(jd) + SITE.longitudeDeg;
  for (let i = 0; i < STAR_COUNT; i++) {
    const star = BRIGHT_STARS[i];
    if (star === undefined) throw new Error('stars: the catalogue shrank under STAR_COUNT');
    const [x, y, z] = starDirectionVector(star[0], star[1], lst, SITE.latitudeDeg);
    out[i * 3] = x;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = z;
  }
}

/** The stars' dome luminances at the sun's depth — every entry exactly 0 at hSun ≥ 0. */
export function writeStarLuminances(hSunDeg: number, out: Float32Array): void {
  if (out.length !== STAR_COUNT) throw new RangeError('out must be STAR_COUNT');
  for (let i = 0; i < STAR_COUNT; i++) {
    const star = BRIGHT_STARS[i];
    if (star === undefined) throw new Error('stars: the catalogue shrank under STAR_COUNT');
    out[i] = starLuminance(star[2], hSunDeg);
  }
}

/** The star cache's state: the minute the directions were written for, or null (never a
 * valid minute like −1 — 1969-12-31T23:59Z is a real minute the old −1 sentinel skipped). */
export type StarCache = { minute: number | null };

export function createStarCache(): StarCache {
  return { minute: null };
}

/** The refresh law (the review's FIX 3): the directions rewrite ONLY when the minute changed,
 * from the CANONICAL minute start (minute·60000 — the first visitor's exact epoch must not
 * set the sky); the luminances rewrite EVERY call from the CURRENT solar sample. The row
 * count comes from the CALLER's arrays (the rig passes STAR_COUNT-shaped ones; the tests
 * may pass a 24-shaped pair to exercise the sitting's flip without touching the constant). */
export function starCacheRefresh(
  cache: StarCache,
  epochMs: number,
  hSunDeg: number,
  dirs: Float32Array,
  lums: Float32Array,
): void {
  const minute = Math.floor(epochMs / 60000);
  const count = Math.min(Math.floor(dirs.length / 3), lums.length);
  if (cache.minute === null || cache.minute !== minute) {
    cache.minute = minute;
    const jd = (minute * 60000) / 86400000 + 2440587.5;
    const lst = gmstDeg(jd) + SITE.longitudeDeg;
    for (let i = 0; i < count; i++) {
      const star = BRIGHT_STARS[i];
      if (star === undefined) break;
      const [x, y, z] = starDirectionVector(star[0], star[1], lst, SITE.latitudeDeg);
      dirs[i * 3] = x;
      dirs[i * 3 + 1] = y;
      dirs[i * 3 + 2] = z;
    }
  }
  for (let i = 0; i < count; i++) {
    const star = BRIGHT_STARS[i];
    if (star === undefined) break;
    lums[i] = starLuminance(star[2], hSunDeg);
  }
}
