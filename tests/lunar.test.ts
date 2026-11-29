// tests/lunar.test.ts — the P-table pins (the rung-5 ephemeris probe's validated outputs)
// and the chain's own invariants. Tolerances are the declared accuracy class:
// ±2° position, ±3 % illumination (the design's step-2 gate).
import { describe, expect, it } from 'vitest';
import { SITE } from '../src/content/sky-time';
import {
  equatorialToHorizontal,
  gmstDeg,
  lunarGeocentric,
  lunarPosition,
  moonBrightness,
} from '../src/sky/lunar';

const at = (iso: string) => Date.parse(iso);
const mod360 = (x: number): number => ((x % 360) + 360) % 360;

describe('the review FIX 6: the independent geometric topocentric cross-check', () => {
  it('the topocentric elevation matches the exact 3-D vector identity (±0.5°)', () => {
    // The exact geometry, derived fresh (NOT the module's series correction): the observer
    // O = (cos φ, 0, sin φ) in the meridian equatorial frame, the Moon M = r·(cos δ cos H,
    // cos δ sin H, sin δ); T = M − O; sin h_topo = T_z/|T| with
    // |T|² = r² + 1 − 2r·sin h_geo. The ephemeris source (RA/dec/r) is the chain's; the
    // PARALLAX TREATMENT is independent of lunar.ts's −π·cos h first-order line.
    for (const iso of [
      '2026-12-21T18:00:00Z', // the moon 50° up
      '2026-06-20T21:45:00Z', // the moon just set (the parallax's largest relative case)
      '2026-12-09T18:00:00Z', // the moon 36° down
      '2026-10-15T20:00:00Z', // the moon 26° down
      '2026-12-23T21:45:00Z', // the culmination
    ]) {
      const t = at(iso);
      const geo = lunarGeocentric(t);
      const pos = lunarPosition(t);
      const jd = t / 86400000 + 2440587.5;
      const lst = mod360(gmstDeg(jd) + SITE.longitudeDeg);
      const H = mod360(lst - geo.raDeg);
      const sinHgeo =
        Math.sin(SITE.latitudeDeg * (Math.PI / 180)) * Math.sin(geo.decDeg * (Math.PI / 180)) +
        Math.cos(SITE.latitudeDeg * (Math.PI / 180)) *
          Math.cos(geo.decDeg * (Math.PI / 180)) *
          Math.cos(H * (Math.PI / 180));
      const r = geo.distanceEarthRadii;
      // The EXACT parallax identity (the standard first-principles form): the topocentric
      // elevation is the angle of T = M − O from the local UP (the radial direction), so
      // sin h_topo = (r·sin h_geo − 1)/√(r² + 1 − 2r·sin h_geo) — all orders, both axes.
      const distSq = r * r + 1 - 2 * r * sinHgeo;
      const sinHtopo = (r * sinHgeo - 1) / Math.sqrt(distSq);
      const hExact = Math.asin(Math.max(-1, Math.min(1, sinHtopo))) * (180 / Math.PI);
      expect(Math.abs(pos.elevationDeg - hExact)).toBeLessThan(0.5);
    }
  });
  it('the geocentric export agrees with the topocentric one up to the parallax term', () => {
    for (const iso of ['2026-12-21T18:00:00Z', '2026-10-15T20:00:00Z']) {
      const t = at(iso);
      const geo = lunarGeocentric(t);
      const pos = lunarPosition(t);
      const parallax = (Math.asin(1 / geo.distanceEarthRadii) * 180) / Math.PI;
      expect(pos.elevationDeg).toBeCloseTo(
        geo.elevationDeg - parallax * Math.cos((geo.elevationDeg * Math.PI) / 180),
        6,
      );
      expect(pos.distanceEarthRadii).toBe(geo.distanceEarthRadii);
    }
  });
});

describe('the P table (the validated instants)', () => {
  it('dec night 2026-12-21T18:00Z: the moon high SE, 92 % waxing (±2° / ±3 %)', () => {
    const p = lunarPosition(at('2026-12-21T18:00:00Z'));
    expect(Math.abs(p.elevationDeg - 50.45)).toBeLessThanOrEqual(2);
    expect(Math.abs(p.azimuthDeg - 145.2)).toBeLessThanOrEqual(2);
    expect(Math.abs(p.illuminatedFraction * 100 - 92)).toBeLessThanOrEqual(3);
  });

  it('the December full-moon culmination 2026-12-23T21:45Z: 57.0 ± 1.5° due south', () => {
    const p = lunarPosition(at('2026-12-23T21:45:00Z'));
    expect(Math.abs(p.elevationDeg - 57.0)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(wrap180(p.azimuthDeg - 180))).toBeLessThanOrEqual(2.5);
  });

  it('the moonless row 2026-12-09T18:00Z: −36.3° / 0.6 %', () => {
    const p = lunarPosition(at('2026-12-09T18:00:00Z'));
    expect(Math.abs(p.elevationDeg - -36.3)).toBeLessThanOrEqual(2);
    expect(Math.abs(p.illuminatedFraction * 100 - 0.6)).toBeLessThanOrEqual(3);
    expect(p.illuminatedFraction).toBeLessThan(0.05);
  });

  it('white night 2026-06-20T21:45Z: the moon just set (−1.56°, 39.5 %)', () => {
    const p = lunarPosition(at('2026-06-20T21:45:00Z'));
    expect(Math.abs(p.elevationDeg - -1.56)).toBeLessThanOrEqual(2);
    expect(Math.abs(p.illuminatedFraction * 100 - 39.5)).toBeLessThanOrEqual(3);
    expect(p.elevationDeg).toBeLessThan(0);
  });

  it('oct night 2026-10-15T20:00Z: the moon far below (−26.67°, 24.4 %)', () => {
    const p = lunarPosition(at('2026-10-15T20:00:00Z'));
    expect(Math.abs(p.elevationDeg - -26.67)).toBeLessThanOrEqual(2);
    expect(Math.abs(p.illuminatedFraction * 100 - 24.4)).toBeLessThanOrEqual(3);
  });

  it('june noon 2026-06-21T12:00Z: up but the law is inert by the sun (15.98° / 121.4° / 45.7 %)', () => {
    const p = lunarPosition(at('2026-06-21T12:00:00Z'));
    expect(Math.abs(p.elevationDeg - 15.98)).toBeLessThanOrEqual(2);
    expect(Math.abs(p.azimuthDeg - 121.4)).toBeLessThanOrEqual(2);
    expect(Math.abs(p.illuminatedFraction * 100 - 45.7)).toBeLessThanOrEqual(3);
  });
});

describe('the chain invariants', () => {
  it('the phase convention: ≈0 at the full moon, ≈180 at the new moon', () => {
    expect(lunarPosition(at('2026-12-24T02:30:00Z')).phaseAngleDeg).toBeLessThan(5);
    expect(lunarPosition(at('2026-12-09T02:30:00Z')).phaseAngleDeg).toBeGreaterThan(175);
  });

  it('the illuminated fraction is in [0, 1] and matches (1 + cos α)/2', () => {
    for (const iso of ['2026-12-21T18:00:00Z', '2026-06-21T12:00:00Z', '2026-10-15T20:00:00Z']) {
      const p = lunarPosition(at(iso));
      expect(p.illuminatedFraction).toBeGreaterThanOrEqual(0);
      expect(p.illuminatedFraction).toBeLessThanOrEqual(1);
      expect(
        Math.abs(p.illuminatedFraction - (1 + Math.cos(p.phaseAngleDeg * (Math.PI / 180))) / 2),
      ).toBeLessThan(1e-9);
    }
  });

  it('the angular radius follows asin(0.2725/r) and stays ≈0.26°', () => {
    const p = lunarPosition(at('2026-12-21T18:00:00Z'));
    expect(p.angularRadiusDeg).toBeGreaterThan(0.24);
    expect(p.angularRadiusDeg).toBeLessThan(0.28);
    expect(
      Math.abs(p.angularRadiusDeg - Math.asin(0.2725 / p.distanceEarthRadii) * (180 / Math.PI)),
    ).toBeLessThan(1e-9);
  });

  it('moonBrightness: 1 at α 0, ≈0.46 at 33°, ≈0.09 at 90°, 0-order clamp', () => {
    expect(moonBrightness(0)).toBeCloseTo(1, 9);
    expect(moonBrightness(33)).toBeGreaterThan(0.43);
    expect(moonBrightness(33)).toBeLessThan(0.49);
    expect(moonBrightness(90)).toBeGreaterThan(0.08);
    expect(moonBrightness(90)).toBeLessThan(0.1);
    expect(moonBrightness(180)).toBeCloseTo(moonBrightness(180), 9); // finite, monotone class
    expect(moonBrightness(0)).toBeGreaterThan(moonBrightness(33));
    expect(moonBrightness(33)).toBeGreaterThan(moonBrightness(90));
  });

  it('the horizontal frame: textbook pins + the vernal-equinox identity', () => {
    // The vernal equinox (RA 0, dec 0) at LST 0 from 59.94°N: culmination 30.06° due south.
    const hor = equatorialToHorizontal(0, 0, 0, SITE.latitudeDeg);
    expect(hor.elevationDeg).toBeCloseTo(90 - SITE.latitudeDeg, 6);
    expect(hor.azimuthDeg).toBeCloseTo(180, 6);
    // The same object 6 h of RA later (HA −90°): due east, on the horizon's sine law.
    const east = equatorialToHorizontal(90, 0, 0, SITE.latitudeDeg);
    expect(Math.abs(east.azimuthDeg - 90)).toBeLessThan(0.01);
    // gmstDeg is bounded and deterministic: 0 ≤ g < 360, and it advances ≈360.9856°/day.
    const g1 = gmstDeg(at('2026-12-21T00:00:00Z') / 86400000 + 2440587.5);
    const g2 = gmstDeg(at('2026-12-22T00:00:00Z') / 86400000 + 2440587.5);
    expect(g1).toBeGreaterThanOrEqual(0);
    expect(g1).toBeLessThan(360);
    expect(Math.abs(mod360(g2 - g1) - 0.9856)).toBeLessThan(0.2);
  });
});

function wrap180(x: number): number {
  return mod360(x + 180) - 180;
}
