// rooms/st-george/wall-receiver.ts — head 128's walls receiver spec: the four walls patches'
// own cells in the bake atlas, the kernel constants, and the serve test that decides (per
// load) whether the slot's UV1 fits them exactly. Receiver remedy; stored defect open.
import type * as THREE from 'three';
import type { WallReceiver } from '../../src/assets/blend-gl'; // the path room.ts already imports blend-gl by
export const WALL_SLOT = 'wall-marble';
export const WALL_LM_SIZE = 2048;
// Own-cell bounds of the four walls patches in final px, snapped to texel centres:
// lo = floor(r0 + 0.5) + 0.5, hi = ceil(r1 - 0.5) - 0.5; r0, r1 = the patch rect, metres x 13.781394650669828.
// Rows: east, west (bake-only, kept for any borrower), north, south. x right, y as the bake layout gives it.
export const WALL_CELLS_PX = [
  8.5, 399.5, 241.5, 536.5, 250.5, 399.5, 484.5, 536.5, 637.5, 250.5, 1283.5, 387.5, 1292.5, 250.5,
  1939.5, 387.5,
];
export const WALL_KERNEL = { minShare: 0.02, tauAbs: 6 / 255, tauRel: 0.06 };
type Uv1 = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
function cellsUv(flipV: boolean): Float32Array {
  const s = WALL_LM_SIZE;
  const out = new Float32Array(16);
  for (let i = 0; i < 16; i += 4) {
    const x0 = WALL_CELLS_PX[i] ?? 0;
    const y0 = WALL_CELLS_PX[i + 1] ?? 0;
    const x1 = WALL_CELLS_PX[i + 2] ?? 0;
    const y1 = WALL_CELLS_PX[i + 3] ?? 0;
    out.set([x0 / s, (flipV ? s - y1 : y0) / s, x1 / s, (flipV ? s - y0 : y1) / s], i);
  }
  return out;
}
// Every vertex of the slot (the three wall quads and the adopted glazing-bar faces) must sit in exactly one cell.
function serves(cells: Float32Array, uv: Uv1): boolean {
  const g = 1.01 / WALL_LM_SIZE; // a face corner lies up to 1 px outside the snapped bounds
  for (let v = 0; v < uv.count; v += 1) {
    const x = uv.getX(v),
      y = uv.getY(v);
    let hits = 0;
    for (let i = 0; i < 16; i += 4) {
      const x0 = cells[i] ?? 0,
        y0 = cells[i + 1] ?? 0;
      const x1 = cells[i + 2] ?? 0,
        y1 = cells[i + 3] ?? 0;
      if (x >= x0 - g && y >= y0 - g && x <= x1 + g && y <= y1 + g) hits += 1;
    }
    if (hits !== 1) return false;
  }
  return true;
}
// null = the wall keeps the stock light. The V convention is whichever one serves every vertex.
// HEAD 128 SHIP DECISION: the sweep (tools/probes/sg-wall-receiver.mjs twin) found NO qualifying
// tauAbs — the closest, tauAbs 4/255, misses the transfer bar by 0.0003 code on the dim witness
// blend's p99 (23.9962 -> 24.9965; the bar is +1); tauAbs 6/8 fail clearly (dusk +1.58 / +2).
// The kernel rows go to the round record (gather/integrate-128.md); the wall keeps the stock
// light, the runtime edits stay in the tree, and this gate is the spec's single switch.
export function wallReceiverFor(_root: THREE.Object3D): WallReceiver | null {
  return null;
}
// The spec the gate used to mount (kept intact for the record and any future ship; not wired).
export function wallReceiverSpecIfServed(root: THREE.Object3D): WallReceiver | null {
  const found: Uv1[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material) || mesh.material.name !== WALL_SLOT) return;
    const uv = mesh.geometry.getAttribute('uv1');
    if (uv) found.push(uv);
  });
  if (found.length !== 1) return null;
  const uv = found[0];
  if (uv === undefined) return null;
  for (const flipV of [false, true]) {
    const cells = cellsUv(flipV);
    if (serves(cells, uv))
      return { material: WALL_SLOT, cells, texel: 1 / WALL_LM_SIZE, ...WALL_KERNEL };
  }
  return null;
}
