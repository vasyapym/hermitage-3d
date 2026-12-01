// tests/stops.test.ts
/**
 * R-UX5 §7/§8 fences over the COMMITTED rails (design §9 «Movement»): every stair stop's eye
 * 1.7 ± 0.3 over the tread or slab under it at every sampled frame; the corridor never passes
 * through geometry; no default-gaze swing > ~90° within one glide; G1's lock east bit-exact.
 * Source of truth for every stair constant: tools/bpy/jordan.py (flight_datum); for the
 * corridor's walkable boxes: tools/bpy/rastrelli-gallery.py. The numbers are restated, not
 * derived.
 *
 * R18-ux pinned swing metric (D4/D5): the stop-gaze swing rows measure the 3D angle between
 * the stops' committed gaze DIRECTIONS (the same angleDeg the head law and the §9 movement
 * gate use — the fence gaze never depends on a glide). Yaw-only variants are recorded in the
 * row comments where they differ; the restated §8 figures quote the yaw-quotient rounding
 * (1812's M0→M1 «0°» = 0.48° 3D here).
 */
import { describe, expect, it } from 'vitest';
import { contract as contract1812 } from '../rooms/1812/contract';
import { contract as jordanContract } from '../rooms/jordan/contract';
import { contract as galleryContract, MOUTH_TURN } from '../rooms/rastrelli-gallery/contract';
import { restingAt, samplePose, samplePosition, stopParameter } from '../src/camera/rail';
import {
  SQUARE_RAIL,
  SQUARE_S0_GAZE,
  SQUARE_S0B_GAZE,
  SQUARE_S1_GAZE,
  SQUARE_SH_GAZE,
} from '../src/camera/square-rail';
import type { Rail, Vec3 } from '../src/world/registry';

const GALLERY: Rail = galleryContract.rail;
const JORDAN: Rail = jordanContract.rail;
const GALLERY_1812 = contract1812;

const EYE = 1.7;
const EYE_TOLERANCE = 0.3; // §9: 1.7 ± 0.3 over the surface under the eye
const MAX_SWING_DEG = 90; // §9: no default-gaze swing > ~90° in one glide
const WALL_CLEARANCE = 0.5; // the eye never nearer a modelled wall than this
const SAMPLES_PER_SEGMENT = 256;

// jordan.py: RISERS 35, TREADS 34, RISE 5/35, GOING 0.32, RUN 34 × 0.32 = 10.88 m plan run.
const RISERS = 35;
const TREADS = 34;
const RISE = 5 / RISERS;
const GOING = 0.32;
const RUN = TREADS * GOING;

interface Flight {
  readonly along: 0 | 2; // the climb axis: x (0) or z (2)
  readonly across: 0 | 2; // the band axis
  readonly band: readonly [number, number]; // the tread band across the climb
  readonly a0: number; // the first riser along the climb
  readonly d: 1 | -1; // climb direction along the axis
  readonly y: readonly [number, number]; // floor datum at the foot, slab datum at the top
}

// Flight 1 hugs the WEST wall, climbs NORTH; flight 2 runs along the NORTH wall, climbs EAST.
const FLIGHT_1: Flight = { along: 2, across: 0, band: [66, 67.6], a0: -68.12, d: -1, y: [0, 5] };
const FLIGHT_2: Flight = { along: 0, across: 2, band: [-84.4, -82.8], a0: 69.12, d: 1, y: [5, 10] };

// The port of flight_datum(f, c): the tread's nose line; capped at y[1] once the run is covered
// (the 0.143 m step at the cap is the 35th riser onto the slab, not an error).
const flightDatum = (f: Flight, c: number): number => {
  const run = Math.max(0, (c - f.a0) * f.d);
  return run >= RUN ? f.y[1] : f.y[0] + run * (RISE / GOING);
};

type Rect = readonly [number, number, number, number]; // x0, x1, z0, z1 (plan)
const within = (x: number, z: number, r: Rect): boolean =>
  x >= r[0] && x <= r[1] && z >= r[2] && z <= r[3];

const LANDING: Rect = [80, 92, -84.4, -64]; // first-floor slab, y 10
const MEZZANINE: Rect = [66, 69.12, -84.4, -79]; // the lane, slab top y 5
const HALL_FLOOR: Rect = [66, 92, -86, -62]; // y 0
const VESTIBULE: Rect = [78, 84, -68, -62]; // a 3.0 m box: closed over the eye
const HALL_WALLS: Rect = [66, 92, -86, -62];

const onFlight = (f: Flight, x: number, z: number): number | null => {
  const along = f.along === 0 ? x : z;
  const across = f.across === 0 ? x : z;
  if (across < f.band[0] || across > f.band[1]) return null;
  const run = (along - f.a0) * f.d;
  if (run < 0 || run > RUN) return null;
  return flightDatum(f, along);
};

// The built surface under a plan point, or null over nothing (the open well, the vestibule's
// interior — the vestibule is checked first: the first-floor slab passes OVER its box, but an
// eye inside the 3.0 m box is closed over by the soffit, not served by the slab).
const surfaceDatum = (x: number, z: number): number | null => {
  if (within(x, z, VESTIBULE)) return null;
  if (within(x, z, LANDING)) return 10;
  if (within(x, z, MEZZANINE)) return 5;
  const f2 = onFlight(FLIGHT_2, x, z);
  if (f2 !== null) return f2;
  const f1 = onFlight(FLIGHT_1, x, z);
  if (f1 !== null) return f1;
  if (within(x, z, HALL_FLOOR)) return 0;
  return null;
};

// rastrelli-gallery.py, with WALL_CLEARANCE pre-applied to every modelled wall: the passage
// (its south end, the facade plane, is open), the straight-soffit reveal, the gallery proper
// (the east portal opening x 43..44 is open; the end wall around it is modelled).
const PASSAGE_CLEAR: Rect = [-4 + WALL_CLEARANCE, 4 - WALL_CLEARANCE, 63.5 + WALL_CLEARANCE, 87.5];
const MOUTH_CLEAR: Rect = [4 - WALL_CLEARANCE, 4.8, 70 + WALL_CLEARANCE, 76 - WALL_CLEARANCE];
const GALLERY_CLEAR: Rect = [4.8, 44 - WALL_CLEARANCE, 70 + WALL_CLEARANCE, 76 - WALL_CLEARANCE];
const corridorWalkable = (x: number, z: number): boolean =>
  within(x, z, PASSAGE_CLEAR) || within(x, z, MOUTH_CLEAR) || within(x, z, GALLERY_CLEAR);

const xyz = (v: Vec3): [number, number, number] => [
  v[0] ?? Number.NaN,
  v[1] ?? Number.NaN,
  v[2] ?? Number.NaN,
];

const gazeDirection = (rail: Rail, u: number): [number, number, number] => {
  const pose = samplePose(rail, restingAt(u));
  const [px, py, pz] = xyz(pose.position);
  const [tx, ty, tz] = xyz(pose.target);
  const len = Math.hypot(tx - px, ty - py, tz - pz);
  return [(tx - px) / len, (ty - py) / len, (tz - pz) / len];
};

const angleDeg = (a: [number, number, number], b: [number, number, number]): number => {
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return (Math.acos(Math.min(1, Math.max(-1, dot))) * 180) / Math.PI;
};

// Every (u, segment) over the rail, SAMPLES_PER_SEGMENT + 1 per segment, stops included.
const eachSample = (rail: Rail, visit: (u: number, segment: number) => void): void => {
  for (let i = 0; i + 1 < rail.stops.length; i++) {
    const u0 = stopParameter(rail, i);
    const u1 = stopParameter(rail, i + 1);
    for (let k = 0; k <= SAMPLES_PER_SEGMENT; k++) {
      visit(u0 + (u1 - u0) * (k / SAMPLES_PER_SEGMENT), i);
    }
  }
};

describe('the datum port (tools/bpy/jordan.py)', () => {
  it('restates the build constants', () => {
    expect(RISE).toBeCloseTo(0.142857, 6);
    expect(RUN).toBeCloseTo(10.88, 9);
    expect(RISE / GOING).toBeCloseTo(0.44643, 5);
  });
  it('reads the nose line along both flights and caps on the slab', () => {
    expect(flightDatum(FLIGHT_1, -68.12)).toBe(0);
    expect(flightDatum(FLIGHT_1, -73.5)).toBeCloseTo(2.4018, 3);
    // At the top nose the float distance lands a hair UNDER the run (verified against the
    // build script's own float behaviour), so the datum there is the last tread's line —
    // the 0.143 m step's source; the cap fires a hair past the nose.
    expect(flightDatum(FLIGHT_1, -79)).toBeCloseTo(TREADS * RISE, 9);
    expect(flightDatum(FLIGHT_1, -79.0000001)).toBe(5);
    expect(flightDatum(FLIGHT_2, 73)).toBeCloseTo(6.732, 3);
    expect(flightDatum(FLIGHT_2, 80)).toBeCloseTo(5 + TREADS * RISE, 9);
    expect(flightDatum(FLIGHT_2, 80.0000001)).toBe(10);
    expect(flightDatum(FLIGHT_2, 90)).toBe(10);
  });
  it('steps one riser onto the slab at the cap (the 0.143 m step)', () => {
    expect(5 - flightDatum(FLIGHT_1, -79 + 1e-6)).toBeCloseTo(RISE, 3);
    expect(10 - flightDatum(FLIGHT_2, 80 - 1e-6)).toBeCloseTo(RISE, 3);
  });
  it('knows the surfaces: landing, lane, treads, floor; nothing over the well or vestibule', () => {
    expect(surfaceDatum(86, -74)).toBe(10);
    expect(surfaceDatum(68, -81)).toBe(5);
    expect(surfaceDatum(67.2, -73.5)).toBeCloseTo(2.4018, 3);
    expect(surfaceDatum(74.5, -83.3)).toBeCloseTo(7.4018, 3);
    expect(surfaceDatum(67.2, -67.6)).toBe(0);
    expect(surfaceDatum(81, -65)).toBeNull(); // inside the vestibule box
    expect(surfaceDatum(60, -70)).toBeNull(); // outside the hall
  });
});

describe('jordan stops (R-UX5 §8: feet on treads)', () => {
  it('walks J0 → J4 through the real mezzanine turn', () => {
    expect(JORDAN.stops.map((s) => s.id)).toEqual(['J0', 'J1', 'J1b', 'J2', 'J2b', 'J3', 'J4']);
  });
  it('stands every stop 1.7 over the surface datum at its (x, z)', () => {
    for (const s of JORDAN.stops) {
      const [x, y, z] = xyz(s.position);
      const datum = surfaceDatum(x, z);
      expect(datum, s.id).not.toBeNull();
      expect(y - (datum ?? Number.NaN), s.id).toBeCloseTo(EYE, 2);
    }
  });
  it('carries a subject at every stop (the gaze never chases the camera’s own path)', () => {
    for (const s of JORDAN.stops) expect(s.subject, s.id).not.toBeNull();
  });
  it('keeps the eye 1.7 ± 0.3 over a built surface at every sampled frame, clear of the walls', () => {
    eachSample(JORDAN, (u, segment) => {
      const [x, y, z] = xyz(samplePosition(JORDAN, u));
      const where = `segment ${segment} u ${u.toFixed(4)} at (${x.toFixed(2)}, ${z.toFixed(2)})`;
      const datum = surfaceDatum(x, z);
      expect(datum, where).not.toBeNull();
      expect(Math.abs(y - (datum ?? Number.NaN) - EYE), where).toBeLessThanOrEqual(EYE_TOLERANCE);
      expect(x, where).toBeGreaterThanOrEqual(HALL_WALLS[0] + WALL_CLEARANCE);
      expect(x, where).toBeLessThanOrEqual(HALL_WALLS[1] - WALL_CLEARANCE);
      expect(z, where).toBeGreaterThanOrEqual(HALL_WALLS[2] + WALL_CLEARANCE);
      expect(z, where).toBeLessThanOrEqual(HALL_WALLS[3] - WALL_CLEARANCE);
    });
  });
});

describe('gallery stops (R-UX5 §7: the junction)', () => {
  it('walks G0 → G0b → Gj → Gjb → G1 → G2', () => {
    // The 2026-11-12/13 stops round added two axis inserts; the owner's 2026-11-14 steer
    // retired them and added one entry-leg insert; the 2026-11-16 re-choreography
    // reinstated both rests (seven stops); the owner's 2026-11-17 walk re-tune (the rg-move
    // lane) retires G1b — six stops, the corridor reads as three beats (11.2 / 11.2 / 16.5 m).
    // Gj keeps the corner flag and the mouth approach, G0b keeps its chord position with
    // the pre-turned mouth subject (the 2026-11-24 feel tune).
    expect(GALLERY.stops.map((s) => s.id)).toEqual(['G0', 'G0b', 'Gj', 'Gjb', 'G1', 'G2']);
  });
  it('carries the 2026-11-14 insert re-authored by the 2026-11-16 re-choreography, pre-turned by the 2026-11-24 feel tune: the mid-passage rest on the MOUTH_TURN lock', () => {
    const g0b = GALLERY.stops[1];
    if (!g0b) throw new Error('G0b missing');
    expect(g0b.position).toEqual([0.8, 1.7, 79.5]); // the exact G0→Gj midpoint
    // The subject is the MOUTH_TURN const by reference — the head pre-turns past the light
    // toward the door (the 2026-11-24 feel tune): G0→G0b pans 28° right and settles level
    // (3.06° → 0°), so G0b is NOT on G0's JUNCTION lock anymore.
    expect(g0b.subject).toBe(MOUTH_TURN);
    expect(g0b.subject).not.toBe(GALLERY.stops[0]?.subject);
    // The 2026-11-24 feel tune pins the split: the passage's 83° pan reads 28° (press 1)
    // then 55° (press 2) — the second click carries −10 % of its old 61°.
    const g0bAim = gazeDirection(GALLERY, stopParameter(GALLERY, 1));
    const gjAim = gazeDirection(GALLERY, stopParameter(GALLERY, 2));
    expect(angleDeg(g0bAim, gjAim)).toBeCloseTo(54.7, 1);
    // No corner/approach: a straight run; the R18-ux D3 law stays Gj's.
    expect(g0b.corner).toBeUndefined();
    expect(g0b.approach).toBeUndefined();
    expect(g0b.look).toEqual({ yaw: 30, pitchUp: 15, pitchDown: 15 }); // Gj's rows verbatim
    // The key is pinned exactly (the Sol review: the t() fallback would mask a MISSING caption).
    expect(g0b.caption).toBe('caption.g0b');
  });
  it('carries the 2026-11-16 axis rest that survives the 2026-11-17 re-tune: the Gj→G1 midpoint on the EAST_DOOR lock', () => {
    // Gjb [12.8, 1.7, 73] sits at the Gj→G1 midpoint and halves that leg's pace
    // (14.9 → 7.5 m/s). Its twin G1b retired on the owner's 2026-11-17 call (the corridor's
    // stop count). The subject is Gj's EAST_DOOR by reference — the equal-subjects lock
    // makes Gj→Gjb→G1→G2 one locked dolly.
    const gj = GALLERY.stops[2];
    if (!gj) throw new Error('Gj missing');
    const gjb = GALLERY.stops[3];
    if (!gjb) throw new Error('Gjb missing');
    expect(gjb.position).toEqual([12.8, 1.7, 73]);
    expect(gjb.subject).toBe(gj.subject);
    expect(gjb.look).toEqual({ yaw: 30, pitchUp: 15, pitchDown: 15 });
    expect(gjb.corner).toBeUndefined();
    expect(gjb.approach).toBeUndefined();
    // The key is pinned exactly (the Sol review: the t() fallback would mask a MISSING caption).
    expect(gjb.caption).toBe('caption.gjb');
  });
  it('never passes through geometry: every sampled frame inside the passage or the gallery', () => {
    eachSample(GALLERY, (u, segment) => {
      const [x, , z] = xyz(samplePosition(GALLERY, u));
      const where = `segment ${segment} u ${u.toFixed(4)} at (${x.toFixed(2)}, ${z.toFixed(2)})`;
      expect(corridorWalkable(x, z), where).toBe(true);
    });
  });
  it('locks G1 due east bit-exactly (the three G1 goldens hold)', () => {
    const i = GALLERY.stops.findIndex((s) => s.id === 'G1');
    expect(gazeDirection(GALLERY, stopParameter(GALLERY, i))).toEqual([1, 0, 0]);
  });
  it('carries the R18-ux D3 corner flag and the passage mouth as Gj’s approach', () => {
    const gj = GALLERY.stops.find((s) => s.id === 'Gj');
    if (!gj) throw new Error('Gj missing');
    expect(gj.corner).toBe(true);
    expect(gj.approach).toEqual([4.4, 1.7, 73]);
  });
  it('keeps the approach on the committed gaze ray: aim(approach) equals aim(subject) ≤ 1e-6', () => {
    // C3 pin (B.5): from Gj the mouth [4.4,1.7,73] and EAST_DOOR [43.5,1.7,73] lie on one ray,
    // so the Forward approach's frame agrees with the committed fence at the stop.
    const i = GALLERY.stops.findIndex((s) => s.id === 'Gj');
    const gj = GALLERY.stops[i];
    if (!gj || gj.approach === undefined || gj.subject === null) throw new Error('Gj data');
    const a = gazeDirection(GALLERY, stopParameter(GALLERY, i));
    // The fence direction from Gj toward EAST_DOOR vs the approach ray.
    expect(angleDeg(a, directionTo(gj, gj.approach))).toBeLessThanOrEqual(1e-6);
  });
});

function directionTo(stop: { readonly position: Vec3 }, to: Vec3): [number, number, number] {
  const [px, py, pz] = xyz(stop.position);
  const [tx, ty, tz] = xyz(to);
  const len = Math.hypot(tx - px, ty - py, tz - pz);
  return [(tx - px) / len, (ty - py) / len, (tz - pz) / len];
}

describe('the gaze law over the committed rails (R-UX5 §8, design §9)', () => {
  for (const [name, rail] of [
    ['square', SQUARE_RAIL],
    ['gallery', GALLERY],
    ['jordan', JORDAN],
  ] as const) {
    it(`${name}: no default-gaze swing > ${MAX_SWING_DEG}° within one glide`, () => {
      let origin = gazeDirection(rail, 0);
      let current = -1;
      eachSample(rail, (u, segment) => {
        if (segment !== current) {
          current = segment;
          origin = gazeDirection(rail, stopParameter(rail, segment));
        }
        const swing = angleDeg(origin, gazeDirection(rail, u));
        expect(swing, `${name} segment ${segment} u ${u.toFixed(4)}`).toBeLessThanOrEqual(
          MAX_SWING_DEG,
        );
      });
    });
  }
});

// R18-ux D4/D5 stop-gaze swing rows (the §8 stop tables), on the pinned 3D metric above.
// The fixtures quote yaw-quotient roundings («0°», «≈52°»); the 3D restatements are the rows.
const stopGaze = (rail: Rail, id: string): [number, number, number] => {
  const i = rail.stops.findIndex((s) => s.id === id);
  if (i < 0) throw new Error(`rail has no stop ${id}`);
  return gazeDirection(rail, stopParameter(rail, i));
};
const swingRows = (
  rail: Rail,
  id0: string,
  id1: string,
  expected: number,
): Array<[string, number, number]> => [
  [`${id0}→${id1}`, angleDeg(stopGaze(rail, id0), stopGaze(rail, id1)), expected],
];

describe('square stop-gaze swings (R18-ux D1: the halfway rhythm)', () => {
  it('carries the five collinear stops; Sh holds the gate pavilion on the arch plane', () => {
    // The 2026-11-12/13 stops round: S0b/Shb split the two 54.3 m gaps at the line's quarter
    // points; S0/Sh/S1 poses and subjects are untouched by construction.
    expect(SQUARE_RAIL.stops.map((s) => s.id)).toEqual(['S0', 'S0b', 'Sh', 'Shb', 'S1']);
    const sh = SQUARE_RAIL.stops[2];
    if (!sh) throw new Error('Sh missing');
    // DEC-037: the rail runs west of the Column axis; Sh moved off the axis with it.
    expect(sh.position).toEqual([-12, 1.7, 177]);
    expect(sh.subject).toEqual(SQUARE_SH_GAZE);
    expect(SQUARE_SH_GAZE).toEqual([0, 8.5, 87]);
    expect(sh.look).toEqual({ yaw: 30, pitchUp: 25, pitchDown: 20 });
    // The restated fences: S1 untouched; S0 moved 24 m west with the rail.
    expect(SQUARE_RAIL.stops[0]?.position).toEqual([-24, 1.7, 230]);
    expect(SQUARE_RAIL.stops[0]?.subject).toEqual(SQUARE_S0_GAZE);
    expect(SQUARE_RAIL.stops[4]?.position).toEqual([0, 1.7, 124]);
    expect(SQUARE_RAIL.stops[4]?.subject).toEqual(SQUARE_S1_GAZE);
    // The round's inserts, pinned per this file's own shape. S0b's subject y 7 (the pedestal
    // top / the shaft's foot on the axis) is the round's capture-checked judgment call; Shb
    // reuses the S1 const by reference — the equal-subjects lock.
    const s0b = SQUARE_RAIL.stops[1];
    if (!s0b) throw new Error('S0b missing');
    expect(s0b.position).toEqual([-20.462, 1.7, 214.376]);
    expect(s0b.subject).toEqual(SQUARE_S0B_GAZE);
    expect(SQUARE_S0B_GAZE).toEqual([0, 7, 190]);
    expect(s0b.look).toEqual({ yaw: 30, pitchUp: 20, pitchDown: 20 });
    const shb = SQUARE_RAIL.stops[3];
    if (!shb) throw new Error('Shb missing');
    expect(shb.position).toEqual([-6, 1.7, 150.5]);
    expect(shb.subject).toEqual(SQUARE_S1_GAZE);
    expect(shb.subject).toBe(SQUARE_S1_GAZE);
    expect(shb.look).toEqual({ yaw: 25, pitchUp: 20, pitchDown: 15 });
  });
  for (const [n, measured, expected] of [
    ...swingRows(SQUARE_RAIL, 'S0', 'S0b', 34.6), // the 2026-11-29 round two: 0.85 × (was 40.7 at t 0.203; the quarter point 47.9)
    ...swingRows(SQUARE_RAIL, 'S0b', 'Sh', 32.6), // the pavilion pan back, eased with the slide (was 38.6; 45.8 before it)
    ...swingRows(SQUARE_RAIL, 'Sh', 'Shb', 1.8), // the mouth drift (the reply's ≈1°; yaw −1.7°)
    ...swingRows(SQUARE_RAIL, 'Shb', 'S1', 7.0), // the locked dolly's convergence (was Sh→S1 8.7)
  ]) {
    it(`${n}: swing ≈ ${expected}° (3D ${measured.toFixed(2)}°) stays under the head law`, () => {
      expect(measured, n).toBeCloseTo(expected, 1);
    });
  }
});

describe('jordan stop-gaze swings (the 2026-11-23 plafond arrival: CHANDELIER_CROWN)', () => {
  it('authors J2 to the painted plafond (press 3 ends gazing up at the Olimpo ceiling)', () => {
    const j2 = JORDAN.stops.find((s) => s.id === 'J2');
    if (!j2 || j2.subject === null) throw new Error('J2 missing');
    expect(j2.subject).toEqual([86, 15.5, -74]);
    // The owner's plafond-arrival ask, framed by their own reference: the base gaze is
    // ≈24° up at the chandelier's crown, the painted plafond partly above it; J2's
    // pitchUp 35 is a user offset around that gaze, not a cap on it (a plafond-centred
    // ≈41° base read as too much rotation and was re-pinned; the ceiling centres one
    // manual drag away).
    const pose = samplePose(JORDAN, restingAt(stopParameter(JORDAN, JORDAN.stops.indexOf(j2))));
    const [px, py, pz] = xyz(pose.position);
    const [tx, ty, tz] = xyz(pose.target);
    expect((Math.atan2(ty - py, Math.hypot(tx - px, tz - pz)) * 180) / Math.PI).toBeCloseTo(24, 1);
  });
  for (const [n, measured, expected] of [
    ...swingRows(JORDAN, 'J0', 'J1', 10.2), // the 2026-11-24 redistribution: the climb's first click pre-turns 13% toward the crown
    ...swingRows(JORDAN, 'J1', 'J1b', 47.4), // the second click (the turn-preview pan, carried by the redistribution)
    ...swingRows(JORDAN, 'J1b', 'J2', 45.7), // the plafond arrival (was 63.7 → the turn-preview 52.8 → the 2026-11-24 redistribution 45.7)
    ...swingRows(JORDAN, 'J2', 'J2b', 28.7), // the ceiling-to-flight turn (the D-J2b locked dolly retired 2026-11-23)
  ]) {
    it(`${n}: swing ≈ ${expected}° stays under the head law`, () => {
      expect(measured, n).toBeCloseTo(expected, 1);
    });
  }
});

describe('1812 stop-gaze swings (the door-look ruling 2026-11-30: the rests M2/M3/M3b look at the doors — the turns ride the walks, mg-block-turn\u2019s far anchors retired; the dolly locked on M0–M1 and M3b→M4)', () => {
  it('walks M0 → M4 with the six-stop count (mg-approach-split: M3b the mid-approach rest)', () => {
    expect(GALLERY_1812.rail.stops.map((s) => s.id)).toEqual(['M0', 'M1', 'M2', 'M3', 'M3b', 'M4']);
  });
  for (const [n, measured, expected] of [
    ...swingRows(GALLERY_1812.rail, 'M0', 'M1', 0.5), // the §8 quote «0°» — the 3D 0.48° (the locked dolly's first leg, M0–M1 only now)
    ...swingRows(GALLERY_1812.rail, 'M1', 'M2', 9.8), // the door-look ruling: the 3D 9.82° (M1 keeps its entrance look; M2's rest faces the doors)
    ...swingRows(GALLERY_1812.rail, 'M2', 'M3', 9.1), // the door-look ruling: the 3D 9.13° (both rests face the doors — the sweep is the walk's own parallax)
    ...swingRows(GALLERY_1812.rail, 'M3', 'M3b', 14.4), // the door-look ruling: the 3D 14.40° (mg-approach-split's two-click rest stays; the turn rides the walk)
    ...swingRows(GALLERY_1812.rail, 'M3b', 'M4', 56.8), // the door-look ruling: the 3D 56.82° — one locked dolly (the framings share the doors point; the sweep is the dolly's own parallax; the settle retired)
  ]) {
    it(`${n}: swing ≈ ${expected}° within one glide`, () => {
      expect(measured, n).toBeCloseTo(expected, 1);
    });
  }
  it('the axial run rides x = 86.25 (±1e-9) on segments 0–4 (all six stops collinear on the axis)', () => {
    for (const segment of [0, 1, 2, 3, 4]) {
      const u0 = stopParameter(GALLERY_1812.rail, segment);
      const u1 = stopParameter(GALLERY_1812.rail, segment + 1);
      for (let k = 0; k <= 256; k++) {
        const u = u0 + (u1 - u0) * (k / 256);
        expect(samplePosition(GALLERY_1812.rail, u)[0], `segment ${segment}`).toBeCloseTo(86.25, 9);
      }
    }
  });
  // R22-ux: the look rows square the gaze on each reachable long wall, never past 90.
  it('reaches each long wall within 90° and caps every yaw row at 90', () => {
    for (const stop of GALLERY_1812.rail.stops) {
      expect(stop.look.yaw, `${stop.id} cap`).toBeLessThanOrEqual(90 + 1e-9);
      const subject = stop.subject;
      if (subject === null) continue; // not the 1812 stops: every one carries a subject
      const vx = subject[0] - stop.position[0];
      const vz = subject[2] - stop.position[2];
      for (const wallX of [1, -1]) {
        // the angle between the flat view bearing and the wall direction (∓1, 0):
        const cosA = (vx * wallX) / Math.hypot(vx, vz);
        const a = Math.acos(Math.min(1, Math.max(-1, cosA))) * (180 / Math.PI);
        if (a <= 90 + 1e-9) {
          expect(
            stop.look.yaw,
            `${stop.id} reaches the wall at ${a.toFixed(1)}°`,
          ).toBeGreaterThanOrEqual(a - 1e-9);
        }
      }
    }
  });
});
