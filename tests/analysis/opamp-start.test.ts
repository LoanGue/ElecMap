import { describe, expect, it } from "vitest";
import { ElecMap, parseSpice, toSpice } from "../../src";

/** Wien bridge oscillator: loop gain 3.2 > 3, f0 = 1/(2πRC) ≈ 1.59 kHz. */
const wien = (x: string) => `R1 out a 10k
C1 a p 10n
R2 p 0 10k
C2 p 0 10n
Rf out n 22k
Rg n 0 10k
X1 p n out OPAMP ${x}`;

/** Astable: comparator with hysteresis ±Vsat/2 and an RC on the inverting input. */
const astable = (x: string) => `R1 out p 10k
R2 p 0 10k
R3 out m 10k
C1 m 0 100n
X1 p m out OPAMP ${x}`;

/** Output swing and rising zero crossings over the last 6 ms of a 20 ms transient. */
function swing(netlist: string) {
  const r = new ElecMap(netlist).transient({ tStop: 20e-3, tStep: 2e-6 });
  const v = Array.from(r.voltage("out"));
  const tail = v.slice(-3000);
  let rises = 0;
  for (let i = 1; i < tail.length; i++)
    if ((tail[i - 1] as number) < 0 && (tail[i] as number) >= 0) rises++;
  return { start: v[0] as number, min: Math.min(...tail), max: Math.max(...tail), rises };
}

describe("op-amp output IC", { timeout: 30_000 }, () => {
  it("parses and writes IC, only with rails", () => {
    const c = parseSpice("R9 a 0 1\nX1 a b c OPAMP VSAT=15 IC=15").circuit;
    expect(c.components[1]).toMatchObject({ vpos: 15, ic: 15 });
    expect(toSpice(c)).toMatch(/X1 a b c OPAMP VSAT=15 IC=15/);
    expect(() => parseSpice("R9 a 0 1\nX1 a b c OPAMP IC=1")).toThrow(/IC needs VSAT/);
  });

  it("rejects a JSON ic without rails", () => {
    const json = {
      components: [
        { id: "V1", type: "vsource", nodes: ["a", "0"], dc: 1 },
        { id: "X1", type: "opamp", nodes: ["a", "out", "out"], ic: 1 },
      ],
    };
    expect(() => new ElecMap(json as never)).toThrow(/ic needs the rails/);
  });

  it("stays on the unstable equilibrium without IC", () => {
    expect(swing(wien("VSAT=15"))).toMatchObject({ min: 0, max: 0 });
    expect(swing(astable("VSAT=15"))).toMatchObject({ min: 0, max: 0 });
  });

  it("starts the astable from +Vsat, then switches between the rails", () => {
    const s = swing(astable("VSAT=15 IC=15"));
    expect(s.start).toBeCloseTo(15, 6);
    expect([s.min, s.max]).toEqual([expect.closeTo(-15, 2), expect.closeTo(15, 2)]);
    // Period 2RC·ln 3 ≈ 2.2 ms: 2 or 3 periods in 6 ms.
    expect(s.rises).toBeGreaterThanOrEqual(2);
    expect(s.rises).toBeLessThanOrEqual(3);
  });

  it("starts the Wien oscillator, which grows to the rails near f0", () => {
    const s = swing(wien("VSAT=15 IC=15"));
    expect(s.max).toBeGreaterThan(14);
    expect(s.min).toBeLessThan(-14);
    expect(s.rises).toBeGreaterThanOrEqual(8); // ≈ 9 periods of 0.66 ms
    expect(s.rises).toBeLessThanOrEqual(10);
  });

  it("leaves the operating point unchanged", () => {
    const op = new ElecMap(astable("VSAT=15 IC=15")).operatingPoint();
    expect(op.voltage("out")).toBeCloseTo(0, 6);
  });
});
