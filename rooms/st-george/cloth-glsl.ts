// rooms/st-george/cloth-glsl.ts
/** Small shared source-side helpers for the room-local cloth drawings. */
import { CLOTH_PATCHES, type ClothPatch } from './cloth-address';

/** Simple source-side lookup of the measured patch geometry for a role. */
export function clothPatch(role: number): ClothPatch {
  const patch = CLOTH_PATCHES.find((candidate) => candidate.role === role);
  if (patch === undefined) throw new Error(`st-george: no cloth patch for role ${role}`);
  return patch;
}

/** GLSL floating-point literal (always carries a decimal point). */
export const glslFloat = (value: number): string => value.toFixed(5);
