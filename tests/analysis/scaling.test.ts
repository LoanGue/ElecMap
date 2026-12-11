import { describe, expect, it } from "vitest";
import { ElecMap } from "../../src";

describe("analyses on circuits with widely spread values", () => {
  it("solves a 1 pΩ / 1 F low-pass in AC and as a transfer function", () => {
    const c = new ElecMap(`V1 in 0 AC 1\nR1 in out 1p\nC1 out 0 1`);
    const fc = 1 / (2 * Math.PI * 1e-12);
    expect(c.voltage("out", { freq: fc }).abs()).toBeCloseTo(Math.SQRT1_2, 9);
    expect((c.transferFunction("out").cutoffFrequency() as number) / fc).toBeCloseTo(1, 6);
  });

  it("computes the equivalent resistance of 1 pΩ in parallel with 1 pΩ", () => {
    const c = new ElecMap(`V1 in 0 1\nR1 in a 1p\nR2 a 0 1p`);
    expect(c.equivalentResistance("a") / 5e-13).toBeCloseTo(1, 9);
  });

  it("solves a 10 µΩ busbar with 1 GΩ leaks without falling back to gmin", () => {
    const c = new ElecMap(`V1 in 0 DC 1 AC 1\nRbus in a 10u\nRload a 0 1\nRleak a b 1g\nRs b 0 1g`);
    const op = c.operatingPoint();
    expect(op.gminUsed).toBe(false);
    expect(op.voltage("b")).toBeCloseTo(0.499995, 9);
    expect(c.voltage("b", { freq: 50 }).re).toBeCloseTo(0.499995, 9);
    expect(c.transferFunction("b").dcGain()).toBeCloseTo(0.499995, 9);
  });

  it("keeps reporting genuinely singular circuits", () => {
    expect(() =>
      new ElecMap(`V1 a 0 5
L1 a 0 1m`).voltage("a"),
    ).toThrow(expect.objectContaining({ code: "SINGULAR_MATRIX" }));
  });
});
