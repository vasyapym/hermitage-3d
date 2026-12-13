/**
 * DEC-037 — the Alexander Column builder: ONE merged non-indexed mesh with vertex colours and ONE
 * MeshLambertMaterial. The law lives in src/world/column.ts. The common southern throw (the
 * shaft-rake head) rides the throat's established per-vertex idiom, extended by the same
 * material-local hook: the colour attribute is itemSize 4 and its ALPHA is the constant part
 * response (1 on the shaft, 0 on every other part), read by ONE shader hook that also carries
 * the merged local position and normal as varyings and evaluates the throw per fragment — no
 * program-key override (three's default cache key already includes onBeforeCompile.toString()).
 */
import * as THREE from 'three';
import {
  BRONZE_PATINA_LINEAR,
  COLUMN_ANGEL_PEDESTAL,
  COLUMN_BEARING,
  COLUMN_CAPITAL,
  COLUMN_CROSS,
  COLUMN_CROSS_HEIGHT_M,
  COLUMN_CROWN_RAY,
  COLUMN_FESTOON,
  COLUMN_FIGURE,
  COLUMN_FIGURE_HEIGHT_M,
  COLUMN_PEDESTAL,
  COLUMN_PLINTH,
  COLUMN_RECEIVERS,
  COLUMN_RELIEF,
  COLUMN_ROLL_PROFILE,
  COLUMN_SHAFT,
  COLUMN_THROW,
  COLUMN_TRIANGLES,
  COLUMN_X,
  COLUMN_Y,
  COLUMN_Z,
  columnThrowFieldAt,
  GRANITE_RAPAKIVI_LINEAR,
  type Rgb,
  shaftProfile,
} from '../world/column';

export type ColumnBuild = Readonly<{
  mesh: THREE.Mesh;
  material: THREE.MeshLambertMaterial;
  triangles: number;
}>;

/** The third slot, when present, is the part's constant night response (the vertex alpha):
 * 1 on the lit part (the shaft — the field's receiver), absent/0 on every other part (the
 * seat keeps its dark contact; the lower receivers stay off this head). */
type Part = readonly [THREE.BufferGeometry, Rgb, number?];

type Side = readonly [readonly [number, number], readonly [number, number]];

/** The square's four faces: the outward axis and the in-plane axis (x, z weights); the in-plane
 * choice winds every band CCW seen from outside, so the arrises stay hard. */
const LIP_SIDES: ReadonlyArray<Side> = [
  [
    [0, 1],
    [1, 0],
  ], // south
  [
    [1, 0],
    [0, -1],
  ], // east
  [
    [0, -1],
    [-1, 0],
  ], // north
  [
    [-1, 0],
    [0, 1],
  ], // west
];

/**
 * The section (half-width from the axis, y) swept along the square's four sides — one flat
 * band per profile edge, hard arrises from the per-side vertices, one flat normal per band
 * (the bands' plan twist is ≈ 2° at this scale). The section runs inner-bottom → outer-top so
 * each band's outward normal points away from the stone; the caller closes the sweep's open
 * ends against its neighbours (boxes, planes, the roll's bed and the shaft's rim).
 */
function sweepSquareBands(section: ReadonlyArray<readonly [number, number]>): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const corner = (side: Side, w: number, h: number, sign: number): [number, number, number] => {
    const [a, plane] = side;
    return [a[0] * w + plane[0] * w * sign, h, a[1] * w + plane[1] * w * sign];
  };
  const band = (
    side: Side,
    from: readonly [number, number],
    to: readonly [number, number],
  ): void => {
    const [w0, y0] = from;
    const [w1, y1] = to;
    const dw = w1 - w0;
    const dy = y1 - y0;
    const len = Math.hypot(dw, dy);
    const [a] = side;
    const n: [number, number, number] = [a[0] * (dy / len), -dw / len, a[1] * (dy / len)]; // ⊥ section
    const quad = [
      corner(side, w0, y0, -1),
      corner(side, w0, y0, 1),
      corner(side, w1, y1, 1),
      corner(side, w1, y1, -1),
    ];
    for (const k of [0, 1, 2, 0, 2, 3]) {
      const v = quad[k];
      if (v === undefined) throw new Error('[column] sweep band vertex missing');
      position.push(v[0], v[1], v[2]);
      normal.push(n[0], n[1], n[2]);
    }
  };
  for (const side of LIP_SIDES) {
    let prev: readonly [number, number] | undefined;
    for (const point of section) {
      if (prev !== undefined) band(side, prev, point);
      prev = point;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return geometry;
}

/** The festoon's back contour (the lower outline's spine): 7.90 at the ends (|s| = spanHalf,
 * under the shoulders), dropping to 7.66 at mid-span — the drop sits at the CENTRE and the
 * contour rises into the corner shoulders, as the world law's own comment states. */
const festoonBackY = (f: typeof COLUMN_FESTOON, s: number): number =>
  f.endY - f.sagM * (1 - (s / f.spanHalfM) ** 2);

/**
 * The oak festoon (the foot-of-column round, head 2): a shallow bronze swag hanging from the
 * lip's top edge on each pedestal face, both ends disappearing under the plain corner
 * shoulder at the arris. The upper contour runs flush under the lip's edge (the straight
 * course above the falls stays uninterrupted); the lower contour carries the sag; the
 * underside turns the casting under. One flat normal per band quad — the sweep-band idiom
 * (hard arrises); the stations run west → east so every quad's winding stays outward.
 */
function festoonBands(fest: typeof COLUMN_FESTOON, lipFace: number): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const swagBack = lipFace + fest.backStandoffM;
  const swagFront = lipFace + fest.frontProudM;
  type V3 = [number, number, number];
  const rowAt = (j: number): [V3, V3, V3] => {
    const s = -fest.spanHalfM + (2 * fest.spanHalfM * j) / fest.stations;
    const y = festoonBackY(fest, s);
    return [
      [s, y, swagBack], // the back-bottom edge (against the fascia)
      [s, y + fest.underRiseM, swagFront], // the front-bottom edge — the lower outline; the
      // ONE place underRiseM is added: the back edge keeps festoonBackY
      [s, fest.topY, swagFront], // the front-top edge, flush under the lip's edge
    ];
  };
  const quad = (l0: V3, l1: V3, u0: V3, u1: V3, n: V3): void => {
    for (const v of [l0, l1, u1, l0, u1, u0]) {
      position.push(v[0], v[1], v[2]);
      normal.push(n[0], n[1], n[2]);
    }
  };
  const underLen = Math.hypot(fest.frontProudM - fest.backStandoffM, fest.underRiseM);
  const nUnder: V3 = [
    0,
    -(fest.frontProudM - fest.backStandoffM) / underLen,
    fest.underRiseM / underLen,
  ]; // ⊥ the section, down-out: the gathered underside reads dark from the below-eye walk —
  // the shade stays, but the «no direct sun at any hour» claim is withdrawn: the common
  // normal (0, −0.919, 0.394) dots +0.29 with a face-on 6.6° low sun
  for (let k = 0; k < fest.stations; k++) {
    const a = rowAt(k);
    const c = rowAt(k + 1);
    quad(a[0], c[0], a[1], c[1], nUnder); // the underside: back-bottom → front-bottom
    quad(a[1], c[1], a[2], c[2], [0, 0, 1]); // the front face: a vertical curtain, flat out
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return geometry;
}

/** One broad leaf plane: tilted down on every second station (a value step on the patina —
 * no bright dots), yawed toward the nearest binding (the shoulder) by its spread fraction,
 * riding proud of the swag's front plane with an alternating depth — the overlap gathers
 * them without coplanar faces. */
function festoonLeaf(
  fest: typeof COLUMN_FESTOON,
  lipFace: number,
  index: number,
): THREE.BufferGeometry {
  const s = -fest.leafSpreadM + (2 * fest.leafSpreadM * index) / (fest.leaves - 1);
  const leaf = new THREE.PlaneGeometry(fest.leafWidthM, fest.leafHeightM);
  if (index % 2 === 1) leaf.rotateX(fest.leafTiltDeg * (Math.PI / 180));
  leaf.rotateY((s / fest.spanHalfM) * fest.leafTurnDeg * (Math.PI / 180));
  leaf.translate(
    s,
    festoonBackY(fest, s) + // the corrected lower contour at the leaf's station
      fest.leafClearanceM +
      fest.leafHeightM / 2,
    lipFace + fest.frontProudM + fest.leafOffsetM + (index % 2) * fest.leafOffsetStepM,
  );
  return leaf;
}

/**
 * The CONTINGENCY's bake gate (the R7 mobile fork): which column throw path a device
 * rides — the per-vertex bake (the iOS-safe idiom) or the 9c63548 per-fragment field.
 * ?throw=bake / ?throw=field override both ways. Pure.
 */
export function columnThrowBakes(
  ua: string,
  platform: string,
  maxTouchPoints: number,
  search: string,
): boolean {
  const forced = new URLSearchParams(search).get('throw');
  if (forced === 'bake') return true;
  if (forced === 'field') return false;
  return (
    /iP(hone|ad|od)/.test(ua) ||
    (platform === 'MacIntel' && maxTouchPoints > 1) ||
    (/Safari\//.test(ua) && !/(Chrome|Chromium|Edg|OPR|Firefox)\//.test(ua))
  );
}

function defaultColumnThrowBake(): boolean {
  // DEVIATION RECORDED (the executor): the artifact passes location.search, but this app's
  // URL grammar is hash-based (the sqdebug/lmprobe/sqground arms all read the hash query) —
  // the capture step's ?throw=bake must be readable, so the search string is the hash
  // query, falling back to location.search. columnThrowBakes itself stays verbatim.
  if (typeof navigator === 'undefined' || typeof location === 'undefined') return true;
  const search = location.hash.includes('?')
    ? (location.hash.split('?')[1] ?? '')
    : location.search;
  return columnThrowBakes(
    navigator.userAgent,
    navigator.platform ?? '',
    navigator.maxTouchPoints ?? 0,
    search,
  );
}

function merge(parts: readonly Part[], bake: boolean): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  for (const [source, rgb, night] of parts) {
    const flat = source.index === null ? source : source.toNonIndexed();
    const p = flat.getAttribute('position');
    const n = flat.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i);
      const py = p.getY(i);
      const pz = p.getZ(i);
      const nx = n.getX(i);
      const ny = n.getY(i);
      const nz = n.getZ(i);
      position.push(px, py, pz);
      normal.push(nx, ny, nz);
      // The baked throw rides the alpha — the one channel iOS WebKit was seen to carry
      // intact; the field path keeps the raw response (the 9c63548 alpha law).
      color.push(
        rgb[0],
        rgb[1],
        rgb[2],
        bake ? columnThrowFieldAt(px, py, pz, nx, ny, nz, night ?? 0) : (night ?? 0),
      );
    }
    if (flat !== source) flat.dispose();
    source.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  merged.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  merged.computeBoundingSphere();
  return merged;
}

export function buildColumn(bake: boolean = defaultColumnThrowBake()): ColumnBuild {
  const granite = GRANITE_RAPAKIVI_LINEAR;
  const bronze = BRONZE_PATINA_LINEAR;
  const rcv = COLUMN_RECEIVERS;
  const y = COLUMN_Y;
  const parts: Part[] = [];

  const stepH = COLUMN_PLINTH.heightM / COLUMN_PLINTH.steps;
  for (let k = 0; k < COLUMN_PLINTH.steps; k++) {
    const w = COLUMN_PLINTH.footprintM - 2 * COLUMN_PLINTH.stepInsetM * k;
    parts.push([
      new THREE.BoxGeometry(w, stepH, w).translate(0, stepH * (k + 0.5), 0),
      granite,
      rcv.plinthStep, // the near work, restrained
    ]);
  }

  const pw = COLUMN_PEDESTAL.widthM;
  const pedestalMidY = y.plinthTop + COLUMN_PEDESTAL.heightM / 2;
  // The bearing recut: the pedestal box stops at the relief band's top edge; the cap assembly
  // (COLUMN_BEARING) owns the free 0.575 m above it — recessed return, projecting lip with a
  // bevel turning under, broad convex roll — and lands the shaft on the pinned y.pedestalTop.
  // The licence row: docs/artistic-license.md (the bearing-recut pass).
  const capBottomY = pedestalMidY + COLUMN_RELIEF.heightM / 2; // 7.575, the relief band's top edge
  parts.push([
    new THREE.BoxGeometry(pw, capBottomY - y.plinthTop, pw).translate(
      0,
      y.plinthTop + (capBottomY - y.plinthTop) / 2,
      0,
    ),
    granite,
    rcv.pedestalBody, // the wide near face, restrained — it models across its middle
  ]);
  for (let side = 0; side < 4; side++) {
    const panel = new THREE.PlaneGeometry(COLUMN_RELIEF.widthM, COLUMN_RELIEF.heightM)
      .translate(0, 0, pw / 2 + COLUMN_RELIEF.standoffM)
      .rotateY((side * Math.PI) / 2)
      .translate(0, pedestalMidY, 0);
    parts.push([panel, bronze, rcv.relief]); // the upper work; the bronze keeps its weight
  }

  const b = COLUMN_BEARING;
  const returnW = pw - 2 * b.returnInsetM;
  const lipBottomY = capBottomY + b.returnH;
  const lipTopY = lipBottomY + b.lipH;
  const lipHalf = pw / 2 + b.lipProjectionM;
  parts.push([
    new THREE.BoxGeometry(returnW, b.returnH, returnW).translate(0, capBottomY + b.returnH / 2, 0),
    granite,
    // no response — the recessed return course is rejected (hidden round the back)
  ]);
  // The lip: a plain tall fascia over a deep dark soffit (the section runs inner-bottom →
  // outer-top, so each band's outward normal points away from the stone; the soffit's inner
  // edge closes on the return course's top edge, the fascia's head on the cap head below).
  // No intermediate tilted lit band: at a 6.6° sun every such band self-acnes in the shadow
  // map — the turn-under work lives on the down-facing bands and the roll's underside, which
  // read dark from the walk (the «no direct sun at any hour» claim is withdrawn — a 6.6° low
  // sun does graze a turned-under face that leans out; the shade, not a sunlessness law).
  parts.push([
    sweepSquareBands([
      [pw / 2 - b.returnInsetM, lipBottomY],
      [lipHalf, lipBottomY],
      [lipHalf, lipTopY],
    ]),
    granite,
    rcv.lip, // the projecting course: the fascia and its down-facing soffit, which catches
  ]);
  // The cap head: the down-facing soffit ring under the roll (outer edge closing on the
  // fascia's head, inner edge on the roll's bed) plus the sealing top face, tucked under the
  // roll's body so its grazing-light texels are discarded by the roll's own depth.
  parts.push([
    sweepSquareBands([
      [b.rollBedRadiusM, lipTopY],
      [lipHalf, lipTopY],
    ]),
    granite,
    // no response — the cap head is the seat: no lit top deck, no lit soffit ring here
  ]);
  parts.push([
    new THREE.PlaneGeometry(b.rollBedRadiusM * 2, b.rollBedRadiusM * 2)
      .rotateX(-Math.PI / 2)
      .translate(0, lipTopY, 0),
    granite,
    // no response — the sealing top deck stays dark (the seat separates the two lit bands)
  ]);
  parts.push([
    new THREE.LatheGeometry(
      COLUMN_ROLL_PROFILE.map(([r, h]) => new THREE.Vector2(r, h)),
      COLUMN_SHAFT.segments,
    ).translate(0, lipTopY, 0),
    granite,
    // no response — the roll is the seat: the dark contact the walk reads between the lip's
    // catch and the shaft's return
  ]);

  // The oak festoon: per face in the local south frame (outward +Z, in-plane X), rotated per
  // side like the relief panels; the plain corner shoulder sits at each arris (local −X end),
  // one per corner — both faces' ends disappear under the same piece, which rises a touch
  // over the ledge: the single shared return.
  const fest = COLUMN_FESTOON;
  const lipFace = pw / 2 + b.lipProjectionM;
  for (let side = 0; side < 4; side++) {
    const quarter = (side * Math.PI) / 2;
    parts.push([festoonBands(fest, lipFace).rotateY(quarter), bronze, rcv.festoon]);
    for (let i = 0; i < fest.leaves; i++) {
      parts.push([festoonLeaf(fest, lipFace, i).rotateY(quarter), bronze, rcv.festoon]);
    }
    parts.push([
      new THREE.BoxGeometry(
        fest.shoulderM,
        fest.shoulderTopY - fest.shoulderBottomY,
        fest.shoulderM,
      )
        .translate(-pw / 2, (fest.shoulderBottomY + fest.shoulderTopY) / 2, pw / 2)
        .rotateY(quarter),
      bronze,
      rcv.festoon,
    ]);
  }

  const profile = shaftProfile().map(([r, h]) => new THREE.Vector2(r, h));
  parts.push([
    new THREE.LatheGeometry(profile, COLUMN_SHAFT.segments).translate(0, y.pedestalTop, 0),
    granite,
    rcv.shaft, // the field's receiver: the shaft keeps its unit response (the law untouched)
  ]);

  const c = COLUMN_CAPITAL;
  parts.push([
    new THREE.CylinderGeometry(
      c.echinusTopRadiusM,
      COLUMN_SHAFT.topRadiusM,
      c.echinusM,
      COLUMN_SHAFT.segments,
      1,
      true,
    ).translate(0, y.shaftTop + c.echinusM / 2, 0),
    bronze,
  ]);
  parts.push([
    new THREE.BoxGeometry(c.abacusWidthM, c.abacusM, c.abacusWidthM).translate(
      0,
      y.capitalTop - c.abacusM / 2,
      0,
    ),
    bronze,
  ]);

  const a = COLUMN_ANGEL_PEDESTAL;
  parts.push([
    new THREE.CylinderGeometry(
      a.radiusM,
      a.radiusM,
      a.drumM,
      COLUMN_SHAFT.segments,
      1,
      true,
    ).translate(0, y.capitalTop + a.drumM / 2, 0),
    bronze,
  ]);
  parts.push([
    new THREE.SphereGeometry(
      a.radiusM,
      COLUMN_SHAFT.segments,
      a.domeRings,
      0,
      Math.PI * 2,
      0,
      Math.PI / 2,
    )
      .scale(1, a.domeM / a.radiusM, 1)
      .translate(0, y.drumTop, 0),
    bronze,
  ]);

  const f = COLUMN_FIGURE;
  parts.push([
    new THREE.CylinderGeometry(
      f.topRadiusM,
      f.baseRadiusM,
      COLUMN_FIGURE_HEIGHT_M,
      f.segments,
    ).translate(0, y.domeTop + COLUMN_FIGURE_HEIGHT_M / 2, 0),
    bronze,
  ]);

  const cr = COLUMN_CROSS;
  parts.push([
    new THREE.BoxGeometry(cr.poleM, COLUMN_CROSS_HEIGHT_M, cr.poleM).translate(
      0,
      y.crossBottom + COLUMN_CROSS_HEIGHT_M / 2,
      -cr.behindM,
    ),
    bronze,
  ]);
  parts.push([
    new THREE.BoxGeometry(cr.barWidthM, cr.poleM, cr.poleM).translate(
      0,
      y.crossTop - cr.barBelowTopM,
      -cr.behindM,
    ),
    bronze,
  ]);

  const geometry = merge(parts, bake);
  const triangles = geometry.getAttribute('position').count / 3;
  if (triangles !== COLUMN_TRIANGLES) {
    throw new Error(`[column] built ${triangles} triangles; the law pins ${COLUMN_TRIANGLES}`);
  }

  const material = new THREE.MeshLambertMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0,
    // The common southern throw: the emissive carries the incident tint at intensity 0 —
    // the night gate (setColumnNight) turns it on with the lattice weight; the shader hook
    // drives the per-vertex baked field (the vertex alpha) against the vertex colour, so day
    // stays bit-identical (intensity 0) and the fade law survives.
    emissive: new THREE.Color(
      COLUMN_THROW.incidentTint[0],
      COLUMN_THROW.incidentTint[1],
      COLUMN_THROW.incidentTint[2],
    ),
    emissiveIntensity: 0,
  });
  material.name = 'ColumnGraniteBronze';
  // The CONTINGENCY's pick (the two onBeforeCompile variants need distinct keys — the
  // AMENDED wording: the repo's «customProgramCacheKey stays three's default» row is
  // replaced by the bake gate's explicit keys; three's toString-based default would also
  // distinguish them, but the artifact's strings are the law).
  material.onBeforeCompile = bake
    ? (s) => patchColumnNightShader(s)
    : (s) => patchColumnNightShaderField(s);
  material.customProgramCacheKey = () => (bake ? 'column-throw-bake' : 'column-throw-field');
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'AlexanderColumn';
  mesh.position.set(COLUMN_X, 0, COLUMN_Z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return Object.freeze({ mesh, material, triangles });
}

/**
 * The column's night hook (the throat lit patch's idiom — one material-local hook). The common
 * southern throw is BAKED per vertex in merge() from the law in src/world/column.ts
 * (columnThrowFieldAt) and carried in the vertex-colour alpha (itemSize 4); the fragment only
 * drives it: emissive × field × the receiver's RGB. No custom varyings or attributes — the
 * per-fragment field collapsed on iOS WebKit (R7 mobile); the vertex-colour path did not. The
 * fragment alpha is restored to the material opacity UNCONDITIONALLY so the massing fade stays
 * bit-exact under USE_COLOR_ALPHA (three's color_fragment multiplies the full vec4). Inert at
 * emissiveIntensity 0 (three folds the intensity into the emissive uniform) — the day read is
 * bit-identical. Loud-fails on a renamed token (the repo's silent-noop law).
 * customProgramCacheKey stays three's default.
 */
export function patchColumnNightShader(shader: {
  vertexShader: string;
  fragmentShader: string;
}): void {
  const token = '#include <color_fragment>';
  if (!shader.fragmentShader.includes(token)) {
    throw new Error('column: the night-shader patch found no <fragment color> token');
  }
  shader.fragmentShader = shader.fragmentShader.replace(
    token,
    [
      token,
      '\ttotalEmissiveRadiance = emissive * vColor.a * vColor.rgb;',
      '\tdiffuseColor.a = opacity;',
    ].join('\n'),
  );
}

/**
 * The column's night hook (the throat lit patch's own idiom — one material-local hook, the
 * 2026-11-28 doorway ruling's precedent; the shaft-rake head's recorded extension): the
 * hook now carries the merged local position and normal as varyings and evaluates the
 * common southern throw PER FRAGMENT against the receiver's actual RGB, gated by the
 * vertex alpha (the constant part response, itemSize 4). The fragment alpha is restored to
 * the material's own opacity UNCONDITIONALLY so the massing fade law stays bit-exact under
 * USE_COLOR_ALPHA (three's color_fragment multiplies the FULL vec4). Inert at
 * emissiveIntensity 0 — the daylight read is bit-identical (the emissive uniform is zero).
 * The law values are baked from src/world/column.ts (world owns the numbers); loud-fails
 * if three renames a token (the repo's silent-noop law). customProgramCacheKey stays
 * three's default.
 * (The CONTINGENCY's field variant: restored VERBATIM from 9c63548 and renamed — the
 * desktop path; the bake gate picks between this and the trivial hook.)
 */
export function patchColumnNightShaderField(shader: {
  vertexShader: string;
  fragmentShader: string;
}): void {
  /** A law number as a GLSL float literal (ints get a .0). */
  const n = (v: number): string => (/[.eE]/.test(String(v)) ? String(v) : `${v}.0`);
  /** Replace-once with a loud failure — the repo's silent-noop law. */
  const once = (source: string, token: string, replacement: string, what: string): string => {
    if (!source.includes(token)) {
      throw new Error(`column: the night-shader patch found no <${what}> token`);
    }
    return source.replace(token, replacement);
  };

  shader.vertexShader = once(
    shader.vertexShader,
    '#include <common>',
    'varying vec3 vColumnPos;\nvarying vec3 vColumnNormal;\n#include <common>',
    'vertex common',
  );
  shader.vertexShader = once(
    shader.vertexShader,
    '#include <beginnormal_vertex>',
    '#include <beginnormal_vertex>\n\tvColumnNormal = objectNormal;',
    'vertex beginnormal',
  );
  shader.vertexShader = once(
    shader.vertexShader,
    '#include <begin_vertex>',
    '#include <begin_vertex>\n\tvColumnPos = transformed;', // the merged LOCAL position
    'vertex begin',
  );
  // The fragment side declares the same varyings (the vertex declarations do not cross over):
  shader.fragmentShader = once(
    shader.fragmentShader,
    '#include <common>',
    'varying vec3 vColumnPos;\nvarying vec3 vColumnNormal;\n#include <common>',
    'fragment common',
  );

  const t = COLUMN_THROW;
  const r = COLUMN_CROWN_RAY;
  shader.fragmentShader = once(
    shader.fragmentShader,
    '#include <color_fragment>',
    [
      '#include <color_fragment>',
      `\t// the common southern throw (src/world/column.ts COLUMN_THROW / COLUMN_CROWN_RAY):`,
      `\t// the receiver's actual RGB once, the incident cosine, the 12 m half-gain inverse`,
      `\t// square, the −Z cosine-fourth feather, the crown's rising shadow (the shaft's`,
      `\t// regime, above the crown edge only), the cool contact shade (the lower receivers'),`,
      `\t// the 13→21 ease.`,
      `\t{`,
      `\t\tvec3 colToSource = vec3(${n(t.source[0])}, ${n(t.source[1])}, ${n(t.source[2])}) - vColumnPos;`,
      `\t\tfloat colDist = length(colToSource);`,
      `\t\tfloat colAtten = 1.0 / (1.0 + pow(colDist / ${n(t.halfGainM)}, 2.0));`,
      `\t\tfloat colCos = clamp(dot(normalize(vColumnNormal), colToSource / colDist), 0.0, 1.0);`,
      `\t\tvec2 colHoriz = normalize(vColumnPos.xz - vec2(${n(t.source[0])}, ${n(t.source[2])}));`,
      `\t\tfloat colFeather = pow(clamp(dot(colHoriz, vec2(0.0, -1.0)), 0.0, 1.0), ${n(t.featherPower)});`,
      `\t\t// The two regimes split at the crown edge: below it the lower receivers catch`,
      `\t\t// (no crown shadow — nothing occludes them; the contact shade screens the foot),`,
      `\t\t// above it the shaft keeps its own law (the crown shadow, no contact term).`,
      `\t\tfloat colShadow = 1.0;`,
      `\t\tfloat colContact = 1.0;`,
      `\t\tif (vColumnPos.y < ${n(r.crownY)}) {`,
      `\t\t\tfloat colT2 = clamp(vColumnPos.y / ${n(t.contactScreenM)}, 0.0, 1.0);`,
      `\t\t\tcolContact = colT2 * colT2 * colT2 * (colT2 * (colT2 * 6.0 - 15.0) + 10.0);`,
      `\t\t} else {`,
      `\t\t\tfloat colRayY = ${n(r.sourceY)} + ${n(r.slopeM)} * (${n(r.sourceZ)} - vColumnPos.z);`,
      `\t\t\tcolShadow = clamp((vColumnPos.y - colRayY) / ${n(t.clearanceFeatherM)}, 0.0, 1.0);`,
      `\t\t}`,
      `\t\tfloat colT = clamp((${n(t.envelopeEndM)} - vColumnPos.y) / ${n(t.envelopeEndM - t.envelopeStartM)}, 0.0, 1.0);`,
      `\t\tfloat colEnv = colT * colT * colT * (colT * (colT * 6.0 - 15.0) + 10.0);`,
      `\t\ttotalEmissiveRadiance = emissive * (colAtten * colCos * colFeather * colShadow * colContact * colEnv * vColor.a) * vColor.rgb;`,
      `\t}`,
      `\tdiffuseColor.a = opacity;`,
    ].join('\n'),
    'fragment color',
  );
}

/** The night gate: ONE shared drive for the whole square, applied once — the per-sample
 * write is the lattice weight times the law's constant, exactly 0 at wNight 0 (the day
 * read bit-exact) and idempotent (no accumulation across instant changes). */
export function setColumnNight(build: ColumnBuild, wNight: number): void {
  build.material.emissiveIntensity = wNight * COLUMN_THROW.strength;
}

/** The massing fade's reach (opaque once settled, like the kit and the throat). */
export function setColumnOpacity(build: ColumnBuild, opacity: number): void {
  build.material.opacity = opacity;
  build.material.transparent = opacity < 1;
}
