// src/sky/lunar.ts — the Moon's ephemeris (the sq-night-law lane; round-1/DECISION-1.md).
// Schlyter's chain (the P table's validated method — the rung-5 probe reproduced its four
// pinned instants) with all 12 perturbation terms (7 longitude + 5 latitude), topocentric
// parallax −asin(1/r)·cos h, no refraction (solar.ts:4's policy). The JD basis is solar.ts:25's
// (jd = epochMs/86400000 + 2440587.5); epochs through assertSupportedEpoch.
// Pure: no three, no DOM, no clock (the fill.ts precedent; node Vitest).
// Expected accuracy (the declared class): ±2° position, ±3 % illumination.
// The review's FIX 6 (round-1/FINDINGS.md): three perturbation terms corrected against the
// cited series — +0.046·sin(2D−Ms) (was −0.045), the latitude arguments M−F−2D and M+F−2D
// (were M−F and M+2D+F); each ≤0.1°, inside the ±2° bar. lunarGeocentric is exported so the
// test can re-derive the topocentric elevation from the exact 3-D vector identity — an
// independent geometric cross-check (the P-table agreement is regression evidence only).
import { SITE } from '../content/sky-time';
import { asinD, atan2D, clamp, cosD, mod, sinD, tanD } from './easing';
import { assertSupportedEpoch } from './solar';

export type LunarPosition = Readonly<{
  elevationDeg: number;
  azimuthDeg: number; // solar.ts's N=0/E=90 convention
  distanceEarthRadii: number;
  angularRadiusDeg: number; // asin(0.2725/r) ≈ 0.26
  phaseAngleDeg: number; // 0 full · 180 new
  illuminatedFraction: number; // (1 + cos α)/2
}>;

const MOON_ORBIT = {
  nodeRate: -0.0529538083, // deg/day, the ascending node's regression
  node0: 125.1228,
  inclination: 5.1454,
  periRate: 0.1643585735, // deg/day, the argument of perigee
  peri0: 318.0634,
  semiMajorEarthRadii: 60.2666,
  eccentricity: 0.0549,
  anomalyRate: 13.0649929509, // deg/day, the mean anomaly
  anomaly0: 115.3654,
} as const;

/** Allen's moon brightness by phase angle (deg; 0 full · 180 new): 1 at α 0, ≈0.46 at 33°
 * (the dec-night golden's phase), ≈0.09 at quarter. */
export function moonBrightness(phaseAngleDeg: number): number {
  if (!Number.isFinite(phaseAngleDeg)) throw new RangeError('phase angle must be finite');
  const a = clamp(phaseAngleDeg, 0, 180);
  return 10 ** (-0.4 * (0.026 * a + 4e-9 * a * a * a * a));
}

/** Greenwich mean sidereal time in degrees at a full Julian date (UT-based). Schlyter's anchor:
 * GMST0 = the sun's mean longitude Ls + 180°, Ls = M + w (the rung-5 bug's fix — the anchor
 * validated to Δ0.00° against solarPosition's az/el at four instants). */
export function gmstDeg(jd: number): number {
  if (!Number.isFinite(jd)) throw new RangeError('jd must be finite');
  const d = jd - 2451543.5;
  const mSun = 356.047 + 0.9856002585 * d; // the sun's mean anomaly
  const wSun = 282.9404 + 4.70935e-5 * d; // its argument of perihelion
  const gmst0 = mod(mSun + wSun + 180, 360);
  const utDeg = mod(jd + 0.5, 1) * 360;
  return mod(gmst0 + utDeg, 360);
}

/** Equatorial (RA/dec, degrees) → horizontal (elevation/azimuth) at a local sidereal time.
 * Azimuth is solar.ts's convention: clockwise from true north (N 0, E 90, S 180, W 270). */
export function equatorialToHorizontal(
  raDeg: number,
  decDeg: number,
  lstDeg: number,
  latDeg: number,
): Readonly<{ elevationDeg: number; azimuthDeg: number }> {
  const ha = mod(lstDeg - raDeg, 360);
  const elevationDeg = asinD(
    clamp(sinD(latDeg) * sinD(decDeg) + cosD(latDeg) * cosD(decDeg) * cosD(ha), -1, 1),
  );
  const azimuthDeg = mod(
    atan2D(sinD(ha), cosD(ha) * sinD(latDeg) - tanD(decDeg) * cosD(latDeg)) + 180,
    360,
  );
  return { elevationDeg, azimuthDeg };
}

/** The sun's TRUE ecliptic longitude — the NOAA constants solar.ts:28-41 transcribes (ported;
 * solar.ts itself is UNTOUCHED and exports no longitude). Drives the phase angle only. */
function sunEclipticLongitude(jd: number): number {
  const t = (jd - 2451545.0) / 36525;
  const l0 = mod(280.46646 + t * (36000.76983 + 0.0003032 * t), 360);
  const m = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  // solar.ts:30's eccentricity e feeds the equation of time, which λ does not use — not ported.
  const c =
    sinD(m) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
    sinD(2 * m) * (0.019993 - 0.000101 * t) +
    sinD(3 * m) * 0.000289;
  const omega = 125.04 - 1934.136 * t;
  return mod(l0 + c - 0.00569 - 0.00478 * sinD(omega), 360);
}

/** The Moon's perturbed GEOCENTRIC ecliptic position (the chain through the 12 terms). */
type EclipticPosition = Readonly<{ lon: number; lat: number; r: number; d: number }>;

function moonEcliptic(epochMs: number): EclipticPosition {
  const jd = epochMs / 86400000 + 2440587.5;
  const d = jd - 2451543.5;
  const N = mod(MOON_ORBIT.node0 + MOON_ORBIT.nodeRate * d, 360);
  const i = MOON_ORBIT.inclination;
  const w = MOON_ORBIT.peri0 + MOON_ORBIT.periRate * d;
  const a = MOON_ORBIT.semiMajorEarthRadii;
  const e = MOON_ORBIT.eccentricity;
  const M = mod(MOON_ORBIT.anomaly0 + MOON_ORBIT.anomalyRate * d, 360);
  // Kepler: the two-step start + five Newton steps (Schlyter's solver).
  let E = M + (180 / Math.PI) * e * sinD(M) * (1 + e * cosD(M));
  for (let k = 0; k < 5; k++) {
    E = E - (E - (180 / Math.PI) * e * sinD(E) - M) / (1 - e * cosD(E));
  }
  const xv = a * (cosD(E) - e);
  const yv = a * Math.sqrt(1 - e * e) * sinD(E);
  const v = atan2D(yv, xv);
  const r = Math.hypot(xv, yv); // Earth radii
  const u = v + w;
  const xh = r * (cosD(N) * cosD(u) - sinD(N) * sinD(u) * cosD(i));
  const yh = r * (sinD(N) * cosD(u) + cosD(N) * sinD(u) * cosD(i));
  const zh = r * sinD(u) * sinD(i);
  let lon = atan2D(yh, xh);
  let lat = atan2D(zh, Math.hypot(xh, yh));
  // The perturbations (Schlyter's list; degrees): the sun's mean longitude Ls = Ms + ws.
  const mSun = 356.047 + 0.9856002585 * d;
  const wSun = 282.9404 + 4.70935e-5 * d;
  const Ls = mod(mSun + wSun, 360);
  const Lm = mod(N + w + M, 360);
  const D = mod(Lm - Ls, 360); // the mean elongation
  const F = mod(Lm - N, 360); // the argument of latitude
  lon +=
    -1.274 * sinD(M - 2 * D) + // Evection
    0.658 * sinD(2 * D) + // Variation
    -0.186 * sinD(mSun) + // Yearly equation
    -0.059 * sinD(2 * M - 2 * D) +
    -0.057 * sinD(M - 2 * D + mSun) +
    0.046 * sinD(2 * D - mSun) + // the review's FIX 6: +0.046, not Schlyter's −0.045
    -0.016 * sinD(2 * M - mSun);
  lat +=
    -0.173 * sinD(F - 2 * D) +
    -0.055 * sinD(M - F - 2 * D) + // the review's FIX 6: the argument M − F − 2D
    -0.046 * sinD(M + F - 2 * D) + // the review's FIX 6: the argument M + F − 2D
    0.033 * sinD(2 * D + F) +
    0.017 * sinD(2 * M + F);
  return { lon: mod(lon, 360), lat, r, d };
}

/** The Moon's GEOCENTRIC equatorial position at an epoch — the chain the topocentric
 * conversion consumes; exported for the review's independent geometric cross-check
 * (the test re-derives the topocentric elevation from the exact 3-D vector identity,
 * a different derivation from this module's series correction). */
export type LunarGeocentric = Readonly<{
  raDeg: number;
  decDeg: number;
  distanceEarthRadii: number;
  elevationDeg: number; // geocentric (no parallax)
  azimuthDeg: number; // geocentric
}>;

export function lunarGeocentric(epochMs: number, site: typeof SITE = SITE): LunarGeocentric {
  assertSupportedEpoch(epochMs);
  const { lon, lat, r, d } = moonEcliptic(epochMs);
  // Ecliptic → equatorial (the obliquity at d).
  const eps = 23.4393 - 3.563e-7 * d;
  const xl = r * cosD(lat) * cosD(lon);
  const yl = r * cosD(lat) * sinD(lon);
  const zl = r * sinD(lat);
  const yq = yl * cosD(eps) - zl * sinD(eps);
  const zq = yl * sinD(eps) + zl * cosD(eps);
  const raDeg = atan2D(yq, xl);
  const decDeg = atan2D(zq, Math.hypot(xl, yq));
  // The GEOCENTRIC horizontal frame (the same chain, no parallax).
  const jd = epochMs / 86400000 + 2440587.5;
  const lstDeg = mod(gmstDeg(jd) + site.longitudeDeg, 360);
  const hor = equatorialToHorizontal(raDeg, decDeg, lstDeg, site.latitudeDeg);
  return {
    raDeg,
    decDeg,
    distanceEarthRadii: r,
    elevationDeg: hor.elevationDeg,
    azimuthDeg: hor.azimuthDeg,
  };
}

/** The Moon's topocentric position at an epoch, at a site (default: the palace). */
export function lunarPosition(epochMs: number, site: typeof SITE = SITE): LunarPosition {
  assertSupportedEpoch(epochMs);
  const geo = lunarGeocentric(epochMs, site);
  const r = geo.distanceEarthRadii;
  // Topocentric: the elevation-only parallax −asin(1/r)·cos h (the design's own term; the
  // ≤0.2° azimuth shift forgone).
  const elevationDeg = geo.elevationDeg - asinD(1 / r) * cosD(geo.elevationDeg);
  // The phase: 0 at full (α = 180° − ψ elongation), 180 at new; the illumination (1+cos α)/2.
  const jd = epochMs / 86400000 + 2440587.5;
  const { lon, lat } = moonEcliptic(epochMs);
  const elongationDeg =
    Math.acos(clamp(cosD(lat) * cosD(lon - sunEclipticLongitude(jd)), -1, 1)) * (180 / Math.PI);
  const phaseAngleDeg = mod(180 - elongationDeg, 360);
  const illuminatedFraction = (1 + cosD(phaseAngleDeg)) / 2;
  return {
    elevationDeg,
    azimuthDeg: geo.azimuthDeg,
    distanceEarthRadii: r,
    angularRadiusDeg: asinD(0.2725 / r),
    phaseAngleDeg,
    illuminatedFraction,
  };
}
