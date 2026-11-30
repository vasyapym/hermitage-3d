// src/world/square-night.ts — the exterior night rig (the sq-night-law lane;
// round-1/DECISION-1.md's design §2). Room-owned like nightLattice/throat: the fill light
// joins the PALACE GROUP at build, before the first frame, and is never toggled — the
// palace group's indoors visibility flip hides it from the interiors for free, so the
// interiors never read the night law and the square's programs compile once at
// NUM_HEMI_LIGHTS 2. A colour of (0,0,0) is exactly inert (the day goldens' gate).
import * as THREE from 'three';
import { type Rgb3, SUN_COLOR } from '../content/sky-time';
import type { SkySample } from '../sky/appearance';
import { lowSunMix, SUN_LOW_RGB } from '../sky/appearance';
import { MESOPIC_GROUND_SHARE, MOON_IRRADIANCE_FULL, moonColor, nightFillAdd } from '../sky/night';

export type SquareNight = Readonly<{
  fill: THREE.HemisphereLight;
  apply: (
    sample: SkySample,
    hemi: THREE.HemisphereLight,
    sun: THREE.DirectionalLight,
    shadowGain: number,
  ) => void;
  dispose: () => void;
}>;

/** The four solar values the host's own applyEpoch writes for one sample — the PURE half of
 * the slot law (the review's FIX 1): the restore on room entry and the replay on square
 * return both write THESE, never a stale lunar state. The arithmetic mirrors main.ts's
 * committed THREE.Color lerp orders bit for bit (the four day goldens are the gate). */
export type SolarLightValues = Readonly<{
  intensity: number;
  colorRgb: Rgb3;
  shadowIntensity: number;
  position: readonly [number, number, number];
}>;

export function solarLightValues(
  sample: SkySample,
  shadowGain: number,
  sunDistance: number,
): SolarLightValues {
  const day = sample.lightmaps.day;
  const elevationDeg = sample.solar.elevationDeg;
  // warm = SUN_WARM lerped toward SUN_LOW by (1 − lowSunMix(h)) — THREE's lerp order:
  // this·(1−α) + target·α with α = 1 − lowSunMix ⇒ W·lowSunMix + LOW·(1 − lowSunMix).
  const warmMix = lowSunMix(elevationDeg);
  const warm: Rgb3 = [
    SUN_COLOR[0] * warmMix + SUN_LOW_RGB[0] * (1 - warmMix),
    SUN_COLOR[1] * warmMix + SUN_LOW_RGB[1] * (1 - warmMix),
    SUN_COLOR[2] * warmMix + SUN_LOW_RGB[2] * (1 - warmMix),
  ];
  // sun colour = white lerped toward warm by day: 1·(1−day) + warm·day (THREE's order).
  const colour: Rgb3 = [
    1 * (1 - day) + warm[0] * day,
    1 * (1 - day) + warm[1] * day,
    1 * (1 - day) + warm[2] * day,
  ];
  const sd = sample.sunDirection;
  return {
    intensity: sample.atmosphere.sunIntensity,
    colorRgb: colour,
    shadowIntensity: Math.min(1, 4 * day) * shadowGain,
    position: [sd[0] * sunDistance, sd[1] * sunDistance, sd[2] * sunDistance],
  };
}

/** Writes the four solar values onto a directional light (the shared tail of applyEpoch and
 * the room-entry restore). */
export function applySolarLight(values: SolarLightValues, sun: THREE.DirectionalLight): void {
  sun.intensity = values.intensity;
  sun.color.setRGB(values.colorRgb[0], values.colorRgb[1], values.colorRgb[2]);
  sun.shadow.intensity = values.shadowIntensity;
  sun.position.set(values.position[0], values.position[1], values.position[2]);
}

/** Builds the square's second hemisphere light inside the palace group. intensity 1 constant —
 * the gate rides the colour. dispose = root.remove(fill) (no GPU resource). */
export function createSquareNight(root: THREE.Group): SquareNight {
  const fill = new THREE.HemisphereLight(0x000000, 0x000000, 1);
  fill.name = 'SquareNightFill';
  root.add(fill);
  const apply = (
    sample: SkySample,
    hemi: THREE.HemisphereLight,
    sun: THREE.DirectionalLight,
    shadowGain: number,
  ): void => {
    const { night, lunar, moonDirection } = sample;
    // (1) The mesopic add on the host's JUST-WRITTEN hemi colours — the INCIDENT fill (each
    // base channel × hemi.intensity; the §8 day weight is positive through the −4…0° band,
    // hemi.intensity ≈1.08 at h −2°). The add is exactly [0,0,0] at wDusk 0, so the day
    // frames' fill contribution is zero bit for bit. The v2 ruling R2: the GROUND side takes
    // MESOPIC_GROUND_SHARE of the sky-side add — the warm bounce input is never √-lifted
    // (its bright-luma add swung hue with A — the measured teal footlight).
    const skyIn: [number, number, number] = [
      hemi.color.r * hemi.intensity,
      hemi.color.g * hemi.intensity,
      hemi.color.b * hemi.intensity,
    ];
    fill.color.setRGB(...nightFillAdd(skyIn, night.wDusk));
    fill.groundColor.setRGB(
      MESOPIC_GROUND_SHARE * fill.color.r,
      MESOPIC_GROUND_SHARE * fill.color.g,
      MESOPIC_GROUND_SHARE * fill.color.b,
    );
    // (2) The slot swap — only where the twilight gate has the moon (the sun's own intensity
    // is exactly 0 there; the invariant lives in tests/night.test.ts). Otherwise NO write:
    // the host's solar values stand (0/white/0/sunDir at night, the sun's own by day).
    if (night.wMoonLight > 0) {
      sun.intensity = MOON_IRRADIANCE_FULL * night.wMoonLight;
      const mc = moonColor(lunar.elevationDeg);
      sun.color.setRGB(mc[0], mc[1], mc[2]);
      sun.shadow.intensity = night.moonShadow * shadowGain;
      // moonDirection · SUN_DISTANCE: the magnitude read off the host's own solar write
      // (SUN_DISTANCE lives in main.ts:252 and applyEpoch always precedes this write).
      sun.position.set(
        moonDirection[0] * sun.position.length(),
        moonDirection[1] * sun.position.length(),
        moonDirection[2] * sun.position.length(),
      );
    }
  };
  const dispose = (): void => {
    root.remove(fill);
  };
  return { fill, apply, dispose };
}
