// Types for the scorer module (the tests import the .mjs directly).
export declare function centreAudit(
  crops: { row: unknown; w: number; h: number; stage: Float64Array; plate: Float64Array }[],
  bound: number,
): {
  smear: { p50: number; p99: number; ratio: number | null };
  read: { p50: number; p99: number; ratio: number | null };
  maxFilteredDelta: number;
};
export declare function summarize(
  crops: readonly unknown[],
  field: string,
  grid?: boolean,
): {
  n: number;
  max: number;
  pooled: { p50: number; p99: number; ratio: number | null };
  faces: Record<string, { p50: number; p99: number }>;
};
export declare function scoreRungs(
  plan: unknown,
  keys?: string[],
  visit?: (x: Record<string, unknown>) => Promise<void>,
): Promise<Record<string, Record<string, Record<string, unknown>>>>;
