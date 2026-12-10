import { describe, expect, it } from "vitest";
import { ElecMap } from "../../src";
import { supplied } from "../../docs/playground/supply";

const astable = (x = "") =>
  `R1 out p 10k\nR2 p 0 10k\nR3 out m 10k\nC1 m 0 100n\nX1 p m out OPAMP ${x}\n`;
const opamp = (c: ElecMap) => c.components().find((x) => x.type === "opamp");

describe("op-amp supply", () => {
  it("powers an op-amp without rails at ±15 V, and starts it at +15 V with no source", () => {
    expect(opamp(supplied(new ElecMap(astable())))).toMatchObject({ vpos: 15, vneg: -15, ic: 15 });
    expect(opamp(supplied(new ElecMap(astable("VPOS=5 VNEG=0"))))).toMatchObject({
      vpos: 5,
      ic: 5,
    });
  });

  it("keeps the start of a driven circuit and the rails or IC given", () => {
    const driven = supplied(new ElecMap(`V1 in 0 1\nX1 in out out OPAMP\nR1 out 0 1k\n`));
    expect(opamp(driven)).toMatchObject({ vpos: 15, vneg: -15 });
    expect(opamp(driven)).not.toHaveProperty("ic");
    const given = new ElecMap(astable("VSAT=12 IC=-12"));
    expect(supplied(given)).toBe(given);
  });

  it("lets the astable oscillate between the rails", () => {
    const v = supplied(new ElecMap(astable()))
      .transient({ tStop: 5e-3, tStep: 2e-6 })
      .voltage("out");
    expect(Math.min(...v)).toBeCloseTo(-15, 2);
    expect(Math.max(...v)).toBeCloseTo(15, 2);
  });
});
