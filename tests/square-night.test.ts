// tests/square-night.test.ts — the review's FIX 1 pins (the slot's restore/replay at the
// room-entry flip) and the FIX 5 pin (the mesopic add's inputs = the base channels ×
// hemi.intensity — the lift of the INCIDENT fill; the v2: luma-√ + the authored tint).

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { sampleSky } from '../src/sky/appearance';
import { fillIntensity } from '../src/sky/fill';
import { lightmapWeights } from '../src/sky/lightmap-weights';
import type { LunarPosition } from '../src/sky/lunar';
import {
  duskWeight,
  MESOPIC_A,
  MESOPIC_GROUND_SHARE,
  NIGHT_FILL_TINT,
  nightWeights,
} from '../src/sky/night';
import type { SolarPosition } from '../src/sky/solar';
import { applySolarLight, createSquareNight, solarLightValues } from '../src/world/square-night';

const at = (iso: string) => Date.parse(iso);
const SUN_DISTANCE = 1000; // main.ts:252's constant (the tests pass it; the production site does too)

const syntheticSolarAt = (h: number): SolarPosition => ({ elevationDeg: h, azimuthDeg: 180 });
const syntheticLunarAt = (h: number): LunarPosition => ({
  elevationDeg: h,
  azimuthDeg: 145,
  distanceEarthRadii: 57.75,
  angularRadiusDeg: 0.2715,
  phaseAngleDeg: 32.88,
  illuminatedFraction: 0.92,
});

describe('the review FIX 1: the slot never writes the moon where the sun must stand', () => {
  it('the replay: the moon-up apply writes the lunar four (intensity, colour, shadow, position)', () => {
    const sample = sampleSky(at('2026-12-21T18:00:00Z')); // the moon 50° up, 92 % lit
    const night = nightWeights(sample.solar, sample.lunar);
    expect(night.wMoonLight).toBeGreaterThan(0.4);
    const root = new THREE.Group();
    const rig = createSquareNight(root);
    const hemi = new THREE.HemisphereLight(0x000000, 0x000000, 1);
    const sun = new THREE.DirectionalLight(0xffffff, 0);
    // The production order: the host's solar write precedes every moon apply (the magnitude
    // the moon position inherits lives on the light).
    applySolarLight(solarLightValues(sample, 1, SUN_DISTANCE), sun);
    rig.apply(sample, hemi, sun, 1);
    expect(sun.intensity).toBeCloseTo(1.2 * night.wMoonLight, 12);
    const mc = {
      r: 0.8,
      g: 0.86,
      b: 1.0,
    };
    void mc;
    expect(sun.shadow.intensity).toBeCloseTo(night.moonShadow, 12);
    expect(sun.position.length()).toBeCloseTo(SUN_DISTANCE, 6);
    expect(sun.position.x / sun.position.length()).toBeCloseTo(sample.moonDirection[0], 9);
    // The colour: the low-mix blend at 50° is the cool endpoint.
    expect(sun.color.b / sun.color.r).toBeGreaterThan(1);
  });

  it('the restore: the solar four at the moon-up instant are NOT the lunar values', () => {
    const sample = sampleSky(at('2026-12-21T18:00:00Z')); // the sun is 35.4° down: the solar zero row
    const solar = solarLightValues(sample, 1, SUN_DISTANCE);
    expect(solar.intensity).toBe(0); // sunLightIntensity(−35.4°) — the sun's own zero
    expect(solar.shadowIntensity).toBe(0);
    expect(solar.colorRgb[0]).toBeCloseTo(1, 12); // white at day = 0
    expect(solar.colorRgb[2]).toBeCloseTo(1, 12);
    expect(solar.position[0]).toBeCloseTo(sample.sunDirection[0] * SUN_DISTANCE, 12);
    // The written light after the restore carries the SOLAR values, not the lunar ones.
    const sun = new THREE.DirectionalLight(0xffffff, 0);
    applySolarLight(solar, sun);
    expect(sun.intensity).toBe(0);
    expect(sun.color.r).toBeCloseTo(1, 12);
    const moonIntensity = 1.2 * nightWeights(sample.solar, sample.lunar).wMoonLight;
    expect(sun.intensity).not.toBeCloseTo(moonIntensity, 1);
  });

  it('the daylight restore carries the warm day colour (the arithmetic the goldens pin)', () => {
    const sample = sampleSky(at('2026-06-21T12:00:00Z')); // the sun 47.97° up: full day
    const solar = solarLightValues(sample, 1, SUN_DISTANCE);
    expect(solar.intensity).toBeCloseTo(6, 9); // DAYLIGHT_SUN_INTENSITY_MAX 6 · S(4.797) = 6
    expect(solar.shadowIntensity).toBe(1); // min(1, 4·1)·1
    // The warm lerp at h ≥ 25° is SUN_WARM exactly (the low-sun mix is 1 → pure SUN_COLOR).
    const warmReference: readonly number[] = [1, 0.92, 0.78];
    expect(solar.colorRgb.every((c, i) => Math.abs(c - (warmReference[i] ?? 0)) < 1e-9)).toBe(true);
  });

  it('the unmount replay: after a restore, the apply writes the lunar values back', () => {
    const sample = sampleSky(at('2026-12-21T18:00:00Z'));
    const root = new THREE.Group();
    const rig = createSquareNight(root);
    const hemi = new THREE.HemisphereLight(0x000000, 0x000000, 1);
    const sun = new THREE.DirectionalLight(0xffffff, 0);
    applySolarLight(solarLightValues(sample, 1, SUN_DISTANCE), sun); // the room entry's restore
    expect(sun.intensity).toBe(0);
    rig.apply(sample, hemi, sun, 1); // the square return replays the lunar override
    const night = nightWeights(sample.solar, sample.lunar);
    expect(sun.intensity).toBeCloseTo(1.2 * night.wMoonLight, 12);
    expect(sun.intensity).toBeGreaterThan(0.4);
  });
});

describe('the review FIX 5: the add inputs are the incident channels (L × intensity)', () => {
  it('the combined fill at h −2° is the lift of the INCIDENT fill (intensity ≈1.08)', () => {
    const day = lightmapWeights(-2).day;
    const intensity = fillIntensity(day);
    expect(intensity).toBeGreaterThan(1.05);
    expect(intensity).toBeLessThan(1.12); // the finding's ≈1.08
    const dusk = duskWeight(-2);
    expect(dusk).toBeCloseTo(0.2098765432, 6); // S(2/6): the civil ramp is partial at −2°
    const base: [number, number, number] = [0.1, 0.12, 0.15];
    const hemi = new THREE.HemisphereLight(
      new THREE.Color(base[0], base[1], base[2]),
      new THREE.Color(0, 0, 0),
      intensity,
    );
    const sun = new THREE.DirectionalLight(0xffffff, 0);
    const root = new THREE.Group();
    const rig = createSquareNight(root);
    const solar: SolarPosition = syntheticSolarAt(-2);
    const lunar: LunarPosition = syntheticLunarAt(-40); // no moon: the light row stays the host's
    const sample: Parameters<typeof rig.apply>[0] = {
      epochMs: 0,
      solar,
      exposure: 1,
      lightmaps: lightmapWeights(-2),
      atmosphere: { zenithRgb: [0, 0, 0], horizonRgb: [0, 0, 0], glowStrength: 0, sunIntensity: 0 },
      sunDirection: [0, 1, 0],
      horizonSunDirection: [0, 0, -1],
      lunar,
      moonDirection: [0, -1, 0],
      night: nightWeights(solar, lunar),
    };
    rig.apply(sample, hemi, sun, 1);
    // The v2 law: the combined incident per channel = L·I + wDusk·max(0, A·√Y·TINT[i] − L·I) —
    // the add's INPUT luma is the INCIDENT fill (the reviewer's FIX 5 line, kept); the chroma
    // is the authored tint, never input-derived (the v2 ruling R1).
    const colour = rig.fill.color;
    const add = [colour.r, colour.g, colour.b];
    const y =
      0.2126 * (base[0] ?? 0) * intensity +
      0.7152 * (base[1] ?? 0) * intensity +
      0.0722 * (base[2] ?? 0) * intensity;
    for (let i = 0; i < 3; i++) {
      const incident = (base[i] ?? 0) * intensity;
      const lift = MESOPIC_A * Math.sqrt(Math.max(0, y)) * (NIGHT_FILL_TINT[i] ?? 0);
      const combined = incident + (add[i] ?? 0);
      expect(combined).toBeCloseTo(incident + dusk * Math.max(0, lift - incident), 9);
      expect(combined).toBeGreaterThanOrEqual(incident); // the add never dims a channel
    }
  });

  it('the pure blend row: at h −8° the combined incident is exactly the lift (wDusk 1)', () => {
    const intensity = fillIntensity(lightmapWeights(-8).day); // day = 0 at −8 → intensity 1
    expect(intensity).toBe(1);
    const base: [number, number, number] = [0.1, 0.12, 0.15];
    const hemi = new THREE.HemisphereLight(
      new THREE.Color(base[0], base[1], base[2]),
      new THREE.Color(0, 0, 0),
      intensity,
    );
    const sun = new THREE.DirectionalLight(0xffffff, 0);
    const root = new THREE.Group();
    const rig = createSquareNight(root);
    const solar: SolarPosition = syntheticSolarAt(-8);
    const lunar: LunarPosition = syntheticLunarAt(-40);
    const sample: Parameters<typeof rig.apply>[0] = {
      epochMs: 0,
      solar,
      exposure: 1,
      lightmaps: lightmapWeights(-8),
      atmosphere: { zenithRgb: [0, 0, 0], horizonRgb: [0, 0, 0], glowStrength: 0, sunIntensity: 0 },
      sunDirection: [0, 1, 0],
      horizonSunDirection: [0, 0, -1],
      lunar,
      moonDirection: [0, -1, 0],
      night: nightWeights(solar, lunar),
    };
    rig.apply(sample, hemi, sun, 1);
    const colour = rig.fill.color;
    const add = [colour.r, colour.g, colour.b];
    const y =
      0.2126 * (base[0] ?? 0) * intensity +
      0.7152 * (base[1] ?? 0) * intensity +
      0.0722 * (base[2] ?? 0) * intensity;
    for (let i = 0; i < 3; i++) {
      const incident = (base[i] ?? 0) * intensity;
      const lift = MESOPIC_A * Math.sqrt(Math.max(0, y)) * (NIGHT_FILL_TINT[i] ?? 0);
      const combined = incident + (add[i] ?? 0);
      expect(combined).toBeCloseTo(Math.max(incident, lift), 9);
    }
    // The v2 R2: the ground side takes the SHARE of the sky-side add — the warm bounce
    // input is never √-lifted.
    expect(rig.fill.groundColor.r).toBeCloseTo(MESOPIC_GROUND_SHARE * rig.fill.color.r, 12);
    expect(rig.fill.groundColor.g).toBeCloseTo(MESOPIC_GROUND_SHARE * rig.fill.color.g, 12);
    expect(rig.fill.groundColor.b).toBeCloseTo(MESOPIC_GROUND_SHARE * rig.fill.color.b, 12);
  });
});
