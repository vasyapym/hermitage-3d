import { describe, expect, it } from 'vitest';
import { assertMatchingHashes, buildClassMask, linear, measure } from './lm-probe.mjs';

function gradient() {
  const rgba = new Uint8Array(8 * 8 * 4);
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const i = (y * 8 + x) * 4,
        v = 16 + 8 * (x >> 1) + 32 * (y >> 1);
      rgba.set([v, v, v, 255], i);
    }
  return rgba;
}
const nearest = (values, p) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1];

describe('lm-probe synthetic gradient atlas', () => {
  it('measures exact max-code percentiles, strict thresholds, and 2x2 shells', () => {
    const source = gradient(),
      m = measure(source, source, 8, 8, 75.14);
    expect(m.stageCodes.count).toBe(64);
    expect(m.stageCodes.percentiles).toEqual({
      P1: 16,
      P10: 24,
      P50: 72,
      P90: 128,
      P99: 136,
      'P99.5': 136,
      'P99.9': 136,
    });
    expect(m.stageCodes.max).toBe(136);
    expect(m.stageCodes.fractionUnder32).toBe(1 / 8);
    expect(m.stageCodes.fractionUnder64).toBe(3 / 8);
    expect(m.shell).toEqual({
      quads: 16,
      constant: 16,
      fraction: 1,
      occupiedQuads: 16,
      occupiedConstant: 16,
      occupiedFraction: 1,
    });
    expect(m.blocks.meanAbsoluteCodeError.R).toEqual({ count: 4, P50: 0, P99: 0 });
    expect(m.blocks.amplifiedRelativeLinearChromaMAE.RG.P99).toBe(0);
    const changed = source.slice();
    changed[0]++;
    expect(measure(changed, changed, 8, 8, 1).shell.fraction).toBe(15 / 16);
  });
  it('computes per-block channel MAE and linear chroma before amplification/normalization', () => {
    const source = gradient(),
      decoded = source.slice();
    for (let i = 0; i < decoded.length; i += 4) decoded[i]++;
    const m = measure(source, decoded, 8, 8, 75.14),
      expected = [];
    for (let by = 0; by < 8; by += 4)
      for (let bx = 0; bx < 8; bx += 4) {
        let error = 0,
          denominator = 0;
        for (let y = by; y < by + 4; y++)
          for (let x = bx; x < bx + 4; x++) {
            const v = source[(y * 8 + x) * 4];
            error += linear(v + 1) - linear(v);
            denominator += linear(v);
          }
        expected.push((75.14 * error) / denominator);
      }
    expect(m.blocks.meanAbsoluteCodeError.R).toEqual({ count: 4, P50: 1, P99: 1 });
    expect(m.blocks.meanAbsoluteCodeError.G.P99).toBe(0);
    expect(m.blocks.amplifiedRelativeLinearChromaMAE.BG.P99).toBe(0);
    expect(m.blocks.amplifiedRelativeLinearChromaMAE.RG.P50).toBeCloseTo(
      nearest(expected, 0.5),
      12,
    );
    expect(m.blocks.amplifiedRelativeLinearChromaMAE.RG.P99).toBeCloseTo(
      nearest(expected, 0.99),
      12,
    );
    expect(m.decodedCodes.percentiles.P50).toBe(73);
    const half = measure(source, decoded, 8, 8, 75.14 / 2);
    expect(half.blocks.amplifiedRelativeLinearChromaMAE.RG.P99).toBeCloseTo(
      m.blocks.amplifiedRelativeLinearChromaMAE.RG.P99 / 2,
      12,
    );
  });
  it('defines occupancy and preserves empty results without NaN', () => {
    const source = gradient();
    source.fill(0, 0, 4);
    source[7] = 0;
    expect(measure(source, source, 8, 8, 1).stageCodes.count).toBe(62);
    const empty = measure(source, source, 8, 8, 1, () => false);
    expect(empty.stageCodes.percentiles).toBeNull();
    expect(empty.blocks.amplifiedRelativeLinearChromaMAE.RG.P50).toBeNull();
    expect(empty.shell.fraction).toBeNull();
  });
  it('joins face ids directly, scales metres, flips UV y, and rejects missing joins', () => {
    const law = {
      classes: [
        { id: 'walls', instances: [{ faces: [{ id: 'wall/top' }] }] },
        { id: 'floor', instances: [{ faces: [{ id: 'floor/top' }] }] },
      ],
    };
    const layout = {
      canvasM: 8,
      res: 4,
      patches: { 'wall/top': { x: 0, y: 4, w: 8, h: 4 }, 'floor/top': { x: 0, y: 0, w: 8, h: 4 } },
    };
    const { mask, ids, targetIndices } = buildClassMask(layout, law, 8, 8);
    expect(ids[mask[0]]).toBe('floor');
    expect(ids[mask[63]]).toBe('walls');
    expect(targetIndices.map((i) => ids[i])).toEqual(['walls']);
    const source = gradient(),
      m = measure(source, source, 8, 8, 1, (p) => mask[p] === mask[0]);
    expect(m.stageCodes.count).toBe(32);
    expect(m.stageCodes.max).toBe(72);
    expect(m.shell.quads).toBe(8);
    expect(() => buildClassMask(layout, { classes: [] }, 8, 8)).toThrow(/absent from law/);
  });
  it('reports tag predictions without claiming histogram-only identification', () => {
    const source = gradient(),
      tag = measure(source, source, 8, 8, 1).tag;
    expect(tag.assessment).toMatch(/underdetermined/);
    expect(tag.fullP50Code).toBe(72);
    expect(tag.darkP50Code).toBe(40);
    expect(tag.oneThirtiethPeakCode.linear).toBeCloseTo(136 / 30, 12);
    expect(linear(tag.oneThirtiethPeakCode.sRGB)).toBeCloseTo(linear(136) / 30, 12);
  });
  it('fails the provenance gate on unequal bytes', () => {
    expect(assertMatchingHashes(Buffer.from('same'), Buffer.from('same'))).toMatch(
      /^[a-f0-9]{64}$/,
    );
    expect(() => assertMatchingHashes(Buffer.from('a'), Buffer.from('b'), 'day')).toThrow(
      /refusing diff/,
    );
  });
});
