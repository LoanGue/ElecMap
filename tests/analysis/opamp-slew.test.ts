import { describe, expect, it } from "vitest";
import { ElecMap, validateCircuit } from "../../src";
import type { CircuitJSON } from "../../src";

/** Unity follower driven by a 0 → 5 V step at 1 µs. */
const follower = (sr: string) => `
V1 in 0 PULSE(0 5 1u 1n 1n 50u 100u)
X1 in out out OPAMP GAIN=1e5 GBW=1meg VPOS=12 VNEG=-12 ${sr}
R1 out 0 10k
`;

function trace(sr: string, method: "gear2" | "trap" | "euler" = "gear2") {
  const r = new ElecMap(follower(sr)).transient({ tStop: 20e-6, tStep: 0.1e-6, method });
  const v = r.voltage("out");
  return (t: number) => v[r.time.findIndex((x) => x >= t - 1e-15)] as number;
}

describe("op-amp slew rate", () => {
  it.each(["gear2", "trap", "euler"] as const)("ramps at sr after a step (%s)", (method) => {
    const v = trace("SR=0.5meg", method);
    expect((v(7e-6) - v(3e-6)) / 4e-6).toBeCloseTo(0.5e6, -3);
    expect(v(3e-6)).toBeCloseTo(1, 2);
    expect(v(15e-6)).toBeCloseTo(5, 3);
  });

  it("leaves a small signal and a slow step unchanged", () => {
    const fast = trace("");
    expect(fast(3e-6)).toBeCloseTo(5, 3);
    const ac = (sr: string) =>
      new ElecMap(follower(sr).replace("PULSE(0 5 1u 1n 1n 50u 100u)", "1"))
        .transferFunction("out")
        .poles()
        .map((p) => p.re);
    expect(ac("SR=0.5meg")).toEqual(ac(""));
  });

  it("is read and written in SPICE, and needs GBW and rails", () => {
    const c = new ElecMap(follower("SR=0.5meg"));
    expect(c.toJSON().components[1]).toMatchObject({ sr: 5e5 });
    expect(c.toSpice()).toContain("SR=500k");
    for (const x of ["GBW=1meg SR=1meg", "GAIN=1e5 VSAT=12 SR=1meg"]) {
      expect(() => new ElecMap(`V1 in 0 1\nX1 in out out OPAMP ${x}`)).toThrow(
        /SR needs GBW and VSAT/,
      );
    }
    const doc: CircuitJSON = {
      version: 1,
      components: [
        { id: "V1", type: "vsource", nodes: ["in", "0"], dc: 1 },
        {
          id: "X1",
          type: "opamp",
          nodes: ["in", "out", "out"],
          gain: 1e5,
          sr: 1e6,
          vpos: 12,
          vneg: -12,
        },
      ],
    };
    expect(validateCircuit(doc).map((i) => i.code)).toEqual(["INVALID_VALUE"]);
    const noRails: CircuitJSON = {
      version: 1,
      components: [
        { id: "V1", type: "vsource", nodes: ["in", "0"], dc: 1 },
        { id: "X1", type: "opamp", nodes: ["in", "out", "out"], gain: 1e5, gbw: 1e6, sr: 1e6 },
      ],
    };
    expect(validateCircuit(noRails).map((i) => i.message)).toEqual([
      "X1: sr needs gbw and the rails vpos and vneg",
    ]);
  });

  it("is dropped with the rails by the positive-feedback check", () => {
    expect(new ElecMap(follower("SR=0.5meg")).transferWarnings("out")).toEqual([]);
  });
});
