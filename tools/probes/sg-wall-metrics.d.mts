// Types for the pure metrics module (the tests import the .mjs directly).
export declare const BLENDS: readonly {
  id: string;
  a: string;
  b: string;
  lmi: number;
  lmScale: number;
}[];
export declare const decodeBlend: (
  lmi: number,
  lmScale: number,
  eff: Record<string, number>,
) => { a: string; b: string | null; wA: number; wB: number; path: string } | null;
export declare const pct: (arr: ArrayLike<number>, q: number) => number;
export declare const residualSample: (dr: number, dg: number, db: number) => number;
export declare const gridSteps: (
  getField: (x: number, y: number) => [number, number, number],
  cell: readonly [number, number, number, number],
  dx: number,
  dy: number,
) => number[];
export declare const localizationFromPhases: (
  meanAt: (dx: number, dy: number) => number | null,
) => { trueMean: number | null; controlMedian: number | null; ratio: number | null };
export declare const runLocalization: (
  getField: (x: number, y: number) => [number, number, number],
  cell: readonly [number, number, number, number],
) => { trueMean: number | null; controlMedian: number | null; ratio: number | null };
export declare const plateTerraces: (args: unknown) => Promise<unknown>;
export declare const statsOf: (arr: ArrayLike<number>) => Record<string, number>;
export declare const flatPairFractionOf: (L: unknown[][], rowW: number) => number;
