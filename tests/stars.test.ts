// tests/stars.test.ts — the catalogue's rule pins, the writers' contracts, the FIX 2 starless
// default and the FIX 3 cache law (the canonical minute; the current-sample luminances).
import { describe, expect, it } from 'vitest';
import { SITE } from '../src/content/sky-time';
import { gmstDeg } from '../src/sky/lunar';
import { STAR_PEAK, starWeight } from '../src/sky/night';
import {
  BRIGHT_STARS,
  createStarCache,
  STAR_COUNT,
  starCacheRefresh,
  starDirectionVector,
  starLuminance,
  writeStarDirections,
  writeStarLuminances,
} from '../src/sky/stars';

const at = (iso: string) => Date.parse(iso);

describe('the catalogue and the design rule', () => {
  it('every star is V ≤ 2.2 and dec > −27°, with Polaris present by name', () => {
    // The catalogue holds the RULE's yield (40); the drawn set is STAR_COUNT (0 ships).
    expect(BRIGHT_STARS.length).toBe(40);
    for (const [ra, dec, v] of BRIGHT_STARS) {
      expect(v).toBeLessThanOrEqual(2.2);
      expect(dec).toBeGreaterThan(-27);
      expect(ra).toBeGreaterThanOrEqual(0);
      expect(ra).toBeLessThan(360);
    }
    const polaris = BRIGHT_STARS.find(([, dec]) => dec > 89);
    expect(polaris).toBeDefined();
    expect(polaris?.[2]).toBeLessThanOrEqual(2.2);
  });
  it('STAR_COUNT is the shipping 0 (the adopted disposition: the sitting flips to 24)', () => {
    expect(STAR_COUNT).toBe(0);
    // Polaris stays inside the first 24 rows, so the sitting's 24-star run draws it by name.
    const polarisIndex = BRIGHT_STARS.findIndex((star) => star !== undefined && star[1] > 89);
    expect(polarisIndex).toBeGreaterThanOrEqual(0);
    expect(polarisIndex).toBeLessThan(24);
  });
});

describe('the star laws (the helpers the writers apply)', () => {
  it('the direction vector: unit length, the equinox identity, the sidereal advance', () => {
    const jd = at('2026-12-21T18:00:00Z') / 86400000 + 2440587.5;
    const lst = gmstDeg(jd) + SITE.longitudeDeg;
    const [x, y, z] = starDirectionVector(0, 0, lst, SITE.latitudeDeg);
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 9);
    // The vernal equinox at LST 0 stands due south at 90 − φ; south is +Z in the world frame.
    const culm = starDirectionVector(0, 0, 0, SITE.latitudeDeg);
    expect(culm[1]).toBeCloseTo(Math.sin((90 - SITE.latitudeDeg) * (Math.PI / 180)), 9);
    expect(culm[2]).toBeCloseTo(Math.cos((90 - SITE.latitudeDeg) * (Math.PI / 180)), 9);
    // Four sidereal minutes move a star's x by ≈ sin(el)·ΔHA.
    const lst2 = lst + 0.9856;
    const [x2] = starDirectionVector(0, 0, lst2, SITE.latitudeDeg);
    expect(Math.abs(x - x2)).toBeGreaterThan(0.0001);
  });
  it('the luminance law: Sirius dominates at night; every entry exactly 0 at hSun ≥ 0', () => {
    const sirius = starLuminance(-1.46, -20);
    expect(sirius).toBeCloseTo(STAR_PEAK * 10 ** (0.4 * 1.46) * starWeight(-1.46, -20), 8);
    expect(starLuminance(0.03, -20)).toBeLessThan(sirius);
    for (const h of [0, 0.001, 6.62, 47.97, 90]) {
      expect(starLuminance(-1.46, h)).toBe(0);
      expect(starLuminance(1.98, h)).toBe(0);
    }
  });
  it('the white-night row: Vega/Capella/Arcturus luminous, Polaris faint', () => {
    // Vega V 0.03: 0.6 · 10^(−0.012) · S((6.56 − 3 − 0.048)/4) ≈ 0.557.
    expect(starLuminance(0.03, -6.56)).toBeGreaterThan(0.5);
    expect(starLuminance(0.03, -6.56)).toBeLessThan(0.65);
    expect(starLuminance(1.98, -6.56)).toBeLessThan(0.05);
  });
});

describe('the writers at STAR_COUNT 0 (the starless shipping default)', () => {
  it('the writers are exact no-ops on the empty arrays the rig allocates', () => {
    const dirs = new Float32Array(STAR_COUNT * 3);
    const lums = new Float32Array(STAR_COUNT);
    expect(() => writeStarDirections(at('2026-12-21T18:00:00Z'), dirs)).not.toThrow();
    expect(() => writeStarLuminances(-20, lums)).not.toThrow();
    expect(dirs.length).toBe(0);
    expect(lums.length).toBe(0);
  });
});

describe('the FIX 3 cache law', () => {
  it('the two arrival orders produce identical directions (the canonical minute start)', () => {
    // The rig REUSES its uniform arrays — the cache must too (the same-minute refresh is a
    // no-op on the directions: the canonical 18:00:00.000 values stand whatever the arrival).
    const cacheA = createStarCache();
    const dirsA = new Float32Array(24 * 3);
    const lumsA = new Float32Array(24);
    starCacheRefresh(cacheA, at('2026-12-21T18:00:00.000Z'), -20, dirsA, lumsA);
    const first = [...dirsA];
    starCacheRefresh(cacheA, at('2026-12-21T18:00:59.900Z'), -20, dirsA, lumsA);
    expect([...dirsA]).toEqual(first); // the same minute: no rewrite, the canonical values stand
    const cacheB = createStarCache();
    const dirsB = new Float32Array(24 * 3);
    starCacheRefresh(cacheB, at('2026-12-21T18:00:59.900Z'), -20, dirsB, new Float32Array(24));
    expect([...dirsB]).toEqual(first); // a late FIRST arrival writes from 18:00:00.000 anyway
  });
  it('a first sample at a negative minute initialises (the null sentinel, not −1)', () => {
    const cache = createStarCache();
    expect(cache.minute).toBeNull();
    starCacheRefresh(
      cache,
      Date.parse('1950-06-21T12:00:00Z'),
      -20,
      new Float32Array(0),
      new Float32Array(0),
    );
    expect(cache.minute).toBe(Math.floor(Date.parse('1950-06-21T12:00:00Z') / 60000));
    expect(cache.minute).toBeLessThan(0);
  });
  it('the luminances rewrite EVERY call from the current solar sample', () => {
    const cache = createStarCache();
    const lums = new Float32Array(24);
    starCacheRefresh(cache, at('2026-12-21T18:00:00.000Z'), -20, new Float32Array(24 * 3), lums);
    const night = [...lums];
    starCacheRefresh(cache, at('2026-12-21T18:00:30.000Z'), 47.97, new Float32Array(24 * 3), lums);
    const day = [...lums];
    expect(night.some((v) => v > 0)).toBe(true);
    expect(day.every((v) => v === 0)).toBe(true); // the same minute: only the luminances moved
  });
});
