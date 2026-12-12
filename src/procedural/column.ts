/**
 * DEC-037 — the Alexander Column builder: ONE merged non-indexed mesh with vertex colours and ONE
 * MeshLambertMaterial (no shader slot, no program key). The law lives in src/world/column.ts.
 */
import * as THREE from 'three';
import {
  BRONZE_PATINA_LINEAR,
  COLUMN_ANGEL_PEDESTAL,
  COLUMN_BEARING,
  COLUMN_CAPITAL,
  COLUMN_CROSS,
  COLUMN_CROSS_HEIGHT_M,
  COLUMN_FIGURE,
  COLUMN_FIGURE_HEIGHT_M,
  COLUMN_PEDESTAL,
  COLUMN_PLINTH,
  COLUMN_RELIEF,
  COLUMN_ROLL_PROFILE,
  COLUMN_SHAFT,
  COLUMN_TRIANGLES,
  COLUMN_X,
  COLUMN_Y,
  COLUMN_Z,
  GRANITE_RAPAKIVI_LINEAR,
  type Rgb,
  shaftProfile,
} from '../world/column';

export type ColumnBuild = Readonly<{
  mesh: THREE.Mesh;
  material: THREE.MeshLambertMaterial;
  triangles: number;
}>;

type Part = readonly [THREE.BufferGeometry, Rgb];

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

function merge(parts: readonly Part[]): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  for (const [source, rgb] of parts) {
    const flat = source.index === null ? source : source.toNonIndexed();
    const p = flat.getAttribute('position');
    const n = flat.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      position.push(p.getX(i), p.getY(i), p.getZ(i));
      normal.push(n.getX(i), n.getY(i), n.getZ(i));
      color.push(rgb[0], rgb[1], rgb[2]);
    }
    if (flat !== source) flat.dispose();
    source.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  merged.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  merged.computeBoundingSphere();
  return merged;
}

export function buildColumn(): ColumnBuild {
  const granite = GRANITE_RAPAKIVI_LINEAR;
  const bronze = BRONZE_PATINA_LINEAR;
  const y = COLUMN_Y;
  const parts: Part[] = [];

  const stepH = COLUMN_PLINTH.heightM / COLUMN_PLINTH.steps;
  for (let k = 0; k < COLUMN_PLINTH.steps; k++) {
    const w = COLUMN_PLINTH.footprintM - 2 * COLUMN_PLINTH.stepInsetM * k;
    parts.push([new THREE.BoxGeometry(w, stepH, w).translate(0, stepH * (k + 0.5), 0), granite]);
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
  ]);
  for (let side = 0; side < 4; side++) {
    const panel = new THREE.PlaneGeometry(COLUMN_RELIEF.widthM, COLUMN_RELIEF.heightM)
      .translate(0, 0, pw / 2 + COLUMN_RELIEF.standoffM)
      .rotateY((side * Math.PI) / 2)
      .translate(0, pedestalMidY, 0);
    parts.push([panel, bronze]);
  }

  const b = COLUMN_BEARING;
  const returnW = pw - 2 * b.returnInsetM;
  const lipBottomY = capBottomY + b.returnH;
  const lipTopY = lipBottomY + b.lipH;
  const lipHalf = pw / 2 + b.lipProjectionM;
  parts.push([
    new THREE.BoxGeometry(returnW, b.returnH, returnW).translate(0, capBottomY + b.returnH / 2, 0),
    granite,
  ]);
  // The lip: a plain tall fascia over a deep dark soffit (the section runs inner-bottom →
  // outer-top, so each band's outward normal points away from the stone; the soffit's inner
  // edge closes on the return course's top edge, the fascia's head on the cap head below).
  // No intermediate tilted lit band: at a 6.6° sun every such band self-acnes in the shadow
  // map — the turn-under work lives on the down-facing bands and the roll's underside, which
  // take no direct sun at any hour.
  parts.push([
    sweepSquareBands([
      [pw / 2 - b.returnInsetM, lipBottomY],
      [lipHalf, lipBottomY],
      [lipHalf, lipTopY],
    ]),
    granite,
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
  ]);
  parts.push([
    new THREE.PlaneGeometry(b.rollBedRadiusM * 2, b.rollBedRadiusM * 2)
      .rotateX(-Math.PI / 2)
      .translate(0, lipTopY, 0),
    granite,
  ]);
  parts.push([
    new THREE.LatheGeometry(
      COLUMN_ROLL_PROFILE.map(([r, h]) => new THREE.Vector2(r, h)),
      COLUMN_SHAFT.segments,
    ).translate(0, lipTopY, 0),
    granite,
  ]);

  const profile = shaftProfile().map(([r, h]) => new THREE.Vector2(r, h));
  parts.push([
    new THREE.LatheGeometry(profile, COLUMN_SHAFT.segments).translate(0, y.pedestalTop, 0),
    granite,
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

  const geometry = merge(parts);
  const triangles = geometry.getAttribute('position').count / 3;
  if (triangles !== COLUMN_TRIANGLES) {
    throw new Error(`[column] built ${triangles} triangles; the law pins ${COLUMN_TRIANGLES}`);
  }

  const material = new THREE.MeshLambertMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0,
  });
  material.name = 'ColumnGraniteBronze';
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'AlexanderColumn';
  mesh.position.set(COLUMN_X, 0, COLUMN_Z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return Object.freeze({ mesh, material, triangles });
}

/** The massing fade's reach (opaque once settled, like the kit and the throat). */
export function setColumnOpacity(build: ColumnBuild, opacity: number): void {
  build.material.opacity = opacity;
  build.material.transparent = opacity < 1;
}
