// tools/probes/rg-dress-identity.mjs - the dress law's post-export belt (rg-improve «threshold»
// recipe §6; «runner» adds its region): every PROJECTED dress vertex's TEXCOORD_1 equals the
// host floor's own TEXCOORD_1 interpolated at the vertex's foot - read from the artifact, not
// the process. Run on the stage's RAW glb (uncompressed, exact; the final glb needs ~2e-4):
// node tools/probes/rg-dress-identity.mjs <stage>/rastrelli-gallery.raw.glb [tolerance]
import { NodeIO } from '@gltf-transform/core';

const [, , glbPath, tolArg] = process.argv;
if (!glbPath) {
  console.error('usage: node tools/probes/rg-dress-identity.mjs <raw.glb> [tolerance=1e-4]');
  process.exit(2);
}
const TOL = tolArg ? Number(tolArg) : 1e-4;
const E = 1e-6;
// the PROJECTED dress regions: the material whose vertices they are + the box they occupy
// (inclusive with E slack; the slab's z stays open, as the threshold head measured it).
// zSlack (per region, default E): the runner's z edges quantize in float32 — 72.2 decodes as
// 72.199996948242188 and 73.8 as 73.800003051757813 (half-ulp ≈ 3.8e-6 at z ≈ 73) — so E=1e-6
// excludes every strip vertex; the runner carries an explicit 1e-5 z slack (the material
// filter stays the primary selector, so the wider slack cannot pull in foreign vertices).
const REGIONS = [
  {
    name: 'slab',
    material: 'stone_band',
    x0: 4.0,
    x1: 4.8,
    z0: 70.0 + E,
    z1: 76.0 - E,
    yMin: E,
    yMax: 0.02,
  },
  {
    name: 'runner',
    material: 'runner_wool',
    x0: 4.85,
    x1: 43.2,
    z0: 72.2,
    z1: 73.8,
    yMax: 0.005,
    zSlack: 1e-5,
  },
];
const FLOOR_MATERIALS = new Set(['stone_flags', 'stone_band']);
const EPS_IN = 1e-5; // barycentric slack: a foot on a host edge still belongs to the host

const root = (await new NodeIO().read(glbPath)).getRoot();
const shell =
  root
    .listNodes()
    .find((n) => n.getName() === 'shell')
    ?.getMesh() ?? root.listMeshes().find((m) => m.getName() === 'shell');
if (!shell) throw new Error('rg-dress-identity: no mesh/node named shell');

const floorTris = [];
const dressVerts = Object.fromEntries(REGIONS.map((r) => [r.name, []]));
for (const prim of shell.listPrimitives()) {
  const material = prim.getMaterial()?.getName() ?? '';
  const regions = REGIONS.filter((r) => r.material === material);
  if (!FLOOR_MATERIALS.has(material) && regions.length === 0) continue;
  const pos = prim.getAttribute('POSITION');
  const uv2 = prim.getAttribute('TEXCOORD_1');
  const idx = prim.getIndices();
  if (!pos || !uv2 || !idx) throw new Error(`${material}: POSITION/TEXCOORD_1/indices missing`);
  const p = [0, 0, 0];
  const t = [0, 0];
  const read = (i) => {
    pos.getElement(i, p);
    uv2.getElement(i, t);
    return { x: p[0], y: p[1], z: p[2], u: t[0], v: t[1] };
  };
  if (FLOOR_MATERIALS.has(material)) {
    for (let k = 0; k < idx.getCount(); k += 3) {
      const tri = [read(idx.getScalar(k)), read(idx.getScalar(k + 1)), read(idx.getScalar(k + 2))];
      if (tri.every((q) => Math.abs(q.y) <= E)) floorTris.push(tri);
    }
  }
  for (const r of regions) {
    for (let i = 0; i < pos.getCount(); i += 1) {
      const q = read(i);
      const inX = q.x >= r.x0 - E && q.x <= r.x1 + E;
      const zSlack = r.zSlack ?? E;
      const inZ = q.z >= r.z0 - zSlack && q.z <= r.z1 + zSlack;
      if (inX && inZ && q.y >= (r.yMin ?? -E) && q.y <= r.yMax + E) dressVerts[r.name].push(q);
    }
  }
}
// the presence gates (the review pass's fix): the probe certifies PRESENCE (each region
// populated) plus identity, not identity alone - an empty collection exits fail-loud.
if (floorTris.length === 0) {
  console.error('RG_DRESS_IDENTITY FAIL no floor triangles collected');
  process.exit(1);
}
for (const r of REGIONS) {
  if (dressVerts[r.name].length === 0) {
    console.error(`RG_DRESS_IDENTITY FAIL region ${r.name} collected no vertices`);
    process.exit(1);
  }
}

const bary = (a, b, c, x, z) => {
  const det = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
  if (Math.abs(det) < 1e-14) return null;
  const lb = ((x - a.x) * (c.z - a.z) - (c.x - a.x) * (z - a.z)) / det;
  const lc = ((b.x - a.x) * (z - a.z) - (x - a.x) * (b.z - a.z)) / det;
  return [1 - lb - lc, lb, lc];
};

let worst = { dev: 0, vertex: null };
let unmatched = 0;
for (const r of REGIONS) {
  for (const q of dressVerts[r.name]) {
    let best = Number.POSITIVE_INFINITY;
    for (const [a, b, c] of floorTris) {
      const l = bary(a, b, c, q.x, q.z);
      if (!l || Math.min(l[0], l[1], l[2]) < -EPS_IN) continue;
      const u = l[0] * a.u + l[1] * b.u + l[2] * c.u;
      const v = l[0] * a.v + l[1] * b.v + l[2] * c.v;
      best = Math.min(best, Math.max(Math.abs(u - q.u), Math.abs(v - q.v)));
    }
    if (!Number.isFinite(best)) {
      unmatched += 1;
      continue;
    }
    if (best > worst.dev) worst = { dev: best, vertex: { region: r.name, ...q } };
  }
}
const row = [
  ...REGIONS.map((r) => `${r.name}Vertices=${dressVerts[r.name].length}`),
  `floorTriangles=${floorTris.length}`,
  `unmatched=${unmatched}`,
  `maxDevUv=${worst.dev.toExponential(2)}`,
  `tol=${TOL}`,
].join(' ');
console.log(`RG_DRESS_IDENTITY ${row}`);
if (unmatched > 0 || worst.dev > TOL) {
  console.error(`RG_DRESS_IDENTITY FAIL ${JSON.stringify(worst.vertex)}`);
  process.exit(1);
}
