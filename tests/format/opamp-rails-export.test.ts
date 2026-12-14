import { describe, expect, it } from "vitest";
import { ElecMap } from "../../src";

/** Inverting Schmitt trigger around a railed op-amp. */
const schmitt = (opamp: string) =>
  new ElecMap(`V1 n1 0 5
R3 in n1 1k
X1 n2 in out OPAMP ${opamp}
R2 n2 out 1k
R1 n2 0 1k`);

describe("op-amp rails: .cir and .asc exports", () => {
  it("writes a railed op-amp with GBW as the pole, then the rails, in .cir", () => {
    const cir = schmitt("VPOS=12 VNEG=-3 GBW=1Meg").toCir();
    expect(cir).toMatch(/^X1 n2 in out OPAMP_X1$/m);
    expect(cir).toMatch(/^B2 d 0 V=4\.5\+1meg\*\(V\(inp\)-V\(inn\)\)-V\(x\)$/m);
    expect(cir).toMatch(/^B5 r 0 V=\(V\(x\)-4\.5\)\/7\.5$/m);
    expect(cir).toContain("(1-(min(uramp(V(r)),1)**32+32*uramp(V(r)-1)))");
    // Pole at 2π·GBW/A with the ideal op-amp's A = 1e6: R = 1, C = A / (2π·GBW).
    expect(cir).toMatch(/^R1 y x 1$/m);
    expect(cir).toMatch(/^C1 x 0 159\.15\d*m$/m);
    expect(cir).toMatch(/^E1 out 0 x 0 1$/m);
    expect(cir).not.toContain("tanh");
  });

  it("writes an ideal railed op-amp without a pole", () => {
    const cir = schmitt("VSAT=15").toCir();
    expect(cir).toMatch(/B1 y 0 V=0\+15\*tanh\(66\.6\d*k\*\(V\(inp\)-V\(inn\)\)\)/);
    expect(cir).not.toMatch(/^C1 x 0 /m);
    expect(cir).toMatch(/^E1 out 0 y 0 1$/m);
    expect(cir).not.toMatch(/^EX1 /m);
  });

  it("keeps the subcircuit in .asc instead of LTspice's rail-less opamp", () => {
    const asc = schmitt("VPOS=12 VNEG=-3 GBW=1Meg").toAsc();
    expect(asc).toMatch(/SYMATTR Value OPAMP_X1/);
    expect(asc).toMatch(/\.subckt OPAMP_X1/);
    expect(asc).not.toMatch(/opamp\.sub/);
  });
});

/** Gain-3 amplifier driven to its 12 V rail by a 0 → 5 V step at 1 µs. */
const amplifier = (extra: string) => `
V1 in 0 PULSE(0 5 1u 1n 1n 50u 100u)
X1 in m out OPAMP GAIN=1e5 GBW=1meg VPOS=12 VNEG=-12 ${extra}
R1 out m 20k
R2 m 0 10k
`;

/** Output at every 0.5 µs over 20 µs. */
function samples(c: ElecMap): number[] {
  const r = c.transient({ tStop: 20e-6, tStep: 0.05e-6 });
  const v = r.voltage("out");
  return Array.from({ length: 41 }, (_, k) => {
    const i = r.time.findIndex((t) => t >= k * 0.5e-6 - 1e-15);
    return v[i] as number;
  });
}

describe("op-amp with GBW and rails: exported subcircuit (#301)", () => {
  it.each(["", "SR=0.5meg"])(
    "follows the engine's pole-then-rails model when read back (%s)",
    (extra) => {
      const native = new ElecMap(amplifier(extra));
      const exported = new ElecMap(native.toCir());
      const [a, b] = [samples(native), samples(exported)];
      for (const [k, v] of a.entries()) expect(b[k]).toBeCloseTo(v, 2);
    },
  );

  it("exports SR as a clamp of the pole drive, so the output ramps at SR", () => {
    const cir = new ElecMap(amplifier("SR=0.5meg")).toCir();
    expect(cir).toMatch(/slew rate 500k V\/s/);
    const v = samples(new ElecMap(cir));
    // 0.5 V/µs from 1 µs: 2 V at 5 µs, 5 V at 11 µs, 12 V (rail) from 25 µs.
    expect((v[22] as number) - (v[10] as number)).toBeCloseTo(3, 1);
  });
});

describe("op-amp IC: .cir and .asc exports (#198)", () => {
  it("sets the pole node with a .ic inside the subcircuit", () => {
    const cir = schmitt("VPOS=12 VNEG=-3 GBW=1Meg IC=12").toCir();
    expect(cir).toMatch(/^\.subckt OPAMP_X1 inp inn out\n[^]*^\.ic V\(x\)=12\n\.ends$/m);
    expect(cir).toMatch(/^E1 out 0 x 0 1$/m);
  });

  it("routes a rails-only op-amp through a node the .ic can hold", () => {
    const cir = schmitt("VSAT=15 IC=-15").toCir();
    expect(cir).toMatch(/^R1 y x 1$/m);
    expect(cir).toMatch(/^E1 out 0 x 0 1$/m);
    expect(cir).toMatch(/^\.ic V\(x\)=-15\n\.ends$/m);
    expect(schmitt("VSAT=15").toCir()).not.toContain(".ic");
  });

  it("keeps the .ic in the .asc subcircuit", () => {
    expect(schmitt("VSAT=15 IC=15").toAsc()).toContain("\\n.ic V(x)=15\\n.ends");
  });
});
