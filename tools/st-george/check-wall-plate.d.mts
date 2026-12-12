// Types for the table checker (the build hook and the tests import the .mjs directly).
export declare function provePlateTable(table: unknown): {
  rows: number;
  own: number;
  canvas: number;
  rawGap: number;
  pickGap: number;
};
export declare function proveTaps(rows: unknown): void;
