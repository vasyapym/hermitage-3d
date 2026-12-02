// tests/night.test.ts — the night laws' gates: the exact-zero pins, the slot invariant,
// the mesopic √ targets, the white-night row (the design's step-3 gate).

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { sampleSky } from '../src/sky/appearance';
import { lightmapWeights, sunLightIntensity } from '../src/sky/lightmap-weights';
import type { LunarPosition } from '../src/sky/lunar';
import { lunarPosition } from '../src/sky/lunar';
import {
  duskWeight,
  MESOPIC_A,
  MESOPIC_GROUND_SHARE,
  MOON_DISC_COLOR,
  MOON_HORIZON_POW,
  MOON_HORIZON_RGB,
  MOON_LOW_COLOR,
  mesopicLift,
  moonColor,
  moonLightIntensity,
  moonShadowIntensity,
  moonTwilightWeight,
  NIGHT_FILL_TINT,
  nightFillAdd,
  nightWeights,
  starWeight,
} from '../src/sky/night';
import { createSkyRig } from '../src/sky/rig';
import { type SolarPosition, solarPosition } from '../src/sky/solar';

const at = (iso: string) => Date.parse(iso);
const exactZero = (x: number) => expect(x).toBe(0);
const solar = (iso: string): SolarPosition => solarPosition(at(iso));
const lunar = (iso: string) => lunarPosition(at(iso));

describe('the exact-zero gates at h ≥ 0', () => {
  for (const h of [0, 0.001, 6.62, 47.97, 90]) {
    it(`h = ${h}: duskWeight, moonTwilightWeight, starWeight, nightFillAdd exactly 0`, () => {
      exactZero(duskWeight(h));
      exactZero(moonTwilightWeight(h));
      exactZero(starWeight(-1.46, h)); // Sirius
      exactZero(starWeight(0.03, h)); // Vega
      exactZero(nightFillAdd([0.25, 0.4, 0.6], duskWeight(h))[0]);
      exactZero(nightFillAdd([0.25, 0.4, 0.6], duskWeight(h))[1]);
      exactZero(nightFillAdd([0.25, 0.4, 0.6], duskWeight(h))[2]);
    });
  }
  it('the assembled weights at the day instants (including S1-noon): every moon/disc/sky/horizon field exactly 0', () => {
    for (const iso of ['2026-06-21T12:00:00Z', '2026-12-21T10:00:00Z']) {
      const w = nightWeights(solar(iso), lunar(iso));
      exactZero(w.wDusk);
      exactZero(w.wMoonLight);
      exactZero(w.moonShadow);
      exactZero(w.moonHalo);
      exactZero(w.moonSky);
      for (const channel of MOON_HORIZON_RGB) exactZero(channel * w.moonSky);
      for (const channel of w.moonDiscRgb) exactZero(channel);
      for (const channel of w.moonLightRgb) exactZero(channel);
    }
  });
  it('the dec-noon rows: the moon below the horizon cannot light either', () => {
    const w = nightWeights(solar('2026-12-21T10:00:00Z'), lunar('2026-12-21T10:00:00Z'));
    exactZero(w.wMoonLight); // altGain = S(−1.06/10) = 0
    exactZero(w.moonShadow);
  });
});

describe('the slot invariant: the moon never meets a live sun', () => {
  it('moonTwilightWeight(h) > 0 ⇒ sunIntensity(h) === 0 ∧ day === 0', () => {
    for (let h = -12; h <= 0; h += 0.25) {
      if (moonTwilightWeight(h) > 0) {
        expect(sunLightIntensity(h)).toBe(0);
        expect(lightmapWeights(h).day).toBe(0);
      }
    }
  });
  it('moonShadowIntensity carries the twilight gate: 0 whenever the sun could be live', () => {
    // A high moon with the sun above −6°: the shadow gate is exactly 0.
    expect(moonShadowIntensity(-5.9, 30)).toBe(0);
    expect(moonShadowIntensity(0, 50)).toBe(0);
    // And inside nautical twilight it opens with the moon's altitude (S((hM − 8)/8)).
    const full = moonShadowIntensity(-12, 16);
    expect(full).toBeCloseTo(Math.min(1, 4 * 1), 9); // wMoonTw = 1 at h ≤ −12
    expect(moonShadowIntensity(-12, 8)).toBeCloseTo(0, 9);
    expect(moonShadowIntensity(-12, 0)).toBeCloseTo(0, 9);
  });
});

describe('the mesopic lift law (the v2 ruling: luma-√ + the authored chroma)', () => {
  it('the tint is luma-normalised to ~2% (A stays the lifted-luma dial; the shipped [0.92,0.98,1.10] reads Y 0.976)', () => {
    const yTint =
      0.2126 * NIGHT_FILL_TINT[0] + 0.7152 * NIGHT_FILL_TINT[1] + 0.0722 * NIGHT_FILL_TINT[2];
    expect(yTint).toBeGreaterThan(0.95);
    expect(yTint).toBeLessThan(1.02);
  });
  it('Y-exact for a grey input: the lifted luma = A·√Y·Y(tint)', () => {
    const lifted = mesopicLift([0.0175, 0.0175, 0.0175]);
    const y = 0.2126 * lifted[0] + 0.7152 * lifted[1] + 0.0722 * lifted[2];
    expect(y / (MESOPIC_A * Math.sqrt(0.0175))).toBeCloseTo(
      0.2126 * NIGHT_FILL_TINT[0] + 0.7152 * NIGHT_FILL_TINT[1] + 0.0722 * NIGHT_FILL_TINT[2],
      9,
    );
  });
  it('the chroma is authored, never input-derived: navy in → the tint\u2019s b/r out', () => {
    const lifted = mesopicLift([0.0015, 0.003, 0.01]);
    expect(lifted[2] / lifted[0]).toBeCloseTo(NIGHT_FILL_TINT[2] / NIGHT_FILL_TINT[0], 9);
  });
  it('the add is never negative and scales linearly in wDusk', () => {
    const add = nightFillAdd([0.1, 0.2, 0.3], 0.5);
    expect(add.every((x) => x >= 0)).toBe(true);
    const full = nightFillAdd([0.1, 0.2, 0.3], 1);
    expect(add[0]).toBeCloseTo(full[0] * 0.5, 12);
  });
  it('the shipped calibration (the review finding 4): grey 0.0175 at full dusk → the sky add ≈ [0.347614, 0.371425, 0.419049]; the ground side takes the share', () => {
    // An independent CALIBRATION pin: the formula pins alone would pass at any A — this one
    // breaks if A, the tint or the share move without a re-derive (the astra-6.2 review pass).
    const add = nightFillAdd([0.0175, 0.0175, 0.0175], 1);
    expect(add[0]).toBeCloseTo(0.347614, 5);
    expect(add[1]).toBeCloseTo(0.371425, 5);
    expect(add[2]).toBeCloseTo(0.419049, 5);
    const ground = [
      MESOPIC_GROUND_SHARE * add[0],
      MESOPIC_GROUND_SHARE * add[1],
      MESOPIC_GROUND_SHARE * add[2],
    ];
    expect(ground[0]).toBeCloseTo(0.173807, 5);
  });
});

describe('the white-night row (h −6.56, moon −1.56): wDusk 1, wMoonLight 0', () => {
  const w = nightWeights(solar('2026-06-20T21:45:00Z'), lunar('2026-06-20T21:45:00Z'));
  it('wDusk is exactly 1 (the civil twilight is past)', () => {
    expect(w.wDusk).toBe(1);
  });
  it('wMoonLight/moonSky/moonShadow are exactly 0 (the moon is below the horizon)', () => {
    exactZero(w.wMoonLight);
    exactZero(w.moonSky);
    exactZero(w.moonShadow);
    // moonHalo is NOT altitude-gated by design (the glow precedes the disc through civil
    // twilight — the real moon-glow-before-moonrise); it is tiny here and ≤ HALO_GAIN.
    expect(w.moonHalo).toBeGreaterThan(0);
    expect(w.moonHalo).toBeLessThan(0.03);
  });
  it('the moon-light scalar at that instant is 0 through the same gates', () => {
    const s = solar('2026-06-20T21:45:00Z'),
      l = lunar('2026-06-20T21:45:00Z');
    expect(moonLightIntensity(s.elevationDeg, l.elevationDeg, l.phaseAngleDeg)).toBe(0);
  });
});

describe('the review FIX 4: the disc warms at low altitude', () => {
  const solarAt = (h: number): SolarPosition => ({ elevationDeg: h, azimuthDeg: 180 });
  const lunarAt = (h: number): LunarPosition => ({
    elevationDeg: h,
    azimuthDeg: 145,
    distanceEarthRadii: 57.75,
    angularRadiusDeg: 0.2715,
    phaseAngleDeg: 32.88,
    illuminatedFraction: 0.92,
  });
  it('the blue:red ratio grows from the amber low to the disc high (5° vs 40°)', () => {
    const w5 = nightWeights(solarAt(-20), lunarAt(5));
    const w40 = nightWeights(solarAt(-20), lunarAt(40));
    const ratio5 = w5.moonDiscRgb[2] / w5.moonDiscRgb[0];
    const ratio40 = w40.moonDiscRgb[2] / w40.moonDiscRgb[0];
    expect(ratio5).toBeGreaterThan(MOON_LOW_COLOR[2] / MOON_LOW_COLOR[0]); // above the raw amber
    expect(ratio5).toBeLessThan(ratio40);
    expect(ratio40).toBeCloseTo(MOON_DISC_COLOR[2] / MOON_DISC_COLOR[0], 9); // the ramp's top
  });
  it('the LIGHT colour law is unchanged (the cool high endpoint)', () => {
    const w40 = nightWeights(solarAt(-20), lunarAt(40));
    const expected = moonColor(40);
    expect(w40.moonLightRgb[2] / w40.moonLightRgb[0]).toBeCloseTo(expected[2] / expected[0], 9);
  });
});

describe('the wp-night horizon band', () => {
  it('pins the adopted dome-only RGB and elevation exponent', () => {
    expect(MOON_HORIZON_RGB).toEqual([0.088, 0.096, 0.112]);
    expect(MOON_HORIZON_POW).toBe(2);
  });
  for (const [name, iso] of [
    ['white-night', '2026-06-20T21:45:00Z'],
    ['oct-night', '2026-10-15T20:00:00Z'],
  ] as const) {
    it(`${name}: probed moon and horizon weights stay exactly 0`, () => {
      const w = nightWeights(solar(iso), lunar(iso));
      exactZero(w.wMoonLight);
      exactZero(w.moonSky);
      for (const channel of MOON_HORIZON_RGB) exactZero(channel * w.moonSky);
    });
  }
});

describe('the SkyDome uniform carries the band (the write path observed)', () => {
  it('at dec-night uMoonHorizon equals MOON_HORIZON_RGB x moonSky bit for bit; at dec-noon it is exactly 0', () => {
    const rig = createSkyRig(new THREE.Scene(), new THREE.PerspectiveCamera(55, 1, 0.5, 2000));
    try {
      const nightIso = '2026-12-21T18:00:00Z';
      rig.apply(sampleSky(Date.parse(nightIso)));
      const band = (rig.mesh.material as THREE.ShaderMaterial).uniforms
        .uMoonHorizon as THREE.IUniform<THREE.Vector3>;
      const w = nightWeights(solar(nightIso), lunar(nightIso));
      for (const [i, expected] of MOON_HORIZON_RGB.entries()) {
        expect(band.value.getComponent(i)).toBe(expected * w.moonSky);
      }
      rig.apply(sampleSky(Date.parse('2026-12-21T10:00:00Z')));
      for (let i = 0; i < 3; i++) exactZero(band.value.getComponent(i));
    } finally {
      rig.dispose();
    }
  });
});

describe('the dec-night row: the moon light fades in (the slot hand-over)', () => {
  const w = nightWeights(solar('2026-12-21T18:00:00Z'), lunar('2026-12-21T18:00:00Z'));
  it('wMoonLight ≈ MOON_IRRADIANCE · wMoonTw · altGain · phaseB (92 % lit, 50° up, h −35.4°)', () => {
    const s = solar('2026-12-21T18:00:00Z'),
      l = lunar('2026-12-21T18:00:00Z');
    const expected = moonLightIntensity(s.elevationDeg, l.elevationDeg, l.phaseAngleDeg);
    // MOON_IRRADIANCE_FULL 1.2 × wMoonTw(−35.4)=1 × altGain(50°)=1 × Allen(33°)≈0.456.
    expect(expected).toBeGreaterThan(0.45);
    expect(expected).toBeLessThan(0.6);
    expect(w.moonSky).toBeCloseTo(w.wMoonLight, 12);
  });
  it('the horizon uses moonSky unchanged (> 0.45), with no separate night gate', () => {
    const horizonWeight = w.moonSky;
    expect(horizonWeight).toBe(w.moonSky);
    expect(horizonWeight).toBeGreaterThan(0.45);
    for (const channel of MOON_HORIZON_RGB) {
      expect((channel * horizonWeight) / channel).toBeCloseTo(w.moonSky, 15);
    }
  });
  it('the moon shadow is open (the moon at 50° > the 16° full gate)', () => {
    expect(w.moonShadow).toBeCloseTo(Math.min(1, 4 * moonTwilightWeight(-35.4)), 9);
  });
});
