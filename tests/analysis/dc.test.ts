import { describe, expect, it } from "vitest";
import { ElecMap, ElecMapError } from "../../src";

describe("DC operating point", () => {
  it("solves a voltage divider", () => {
    const c = new ElecMap(`
      V1 in 0 10
      R1 in out 3k
      R2 out 0 1k
    `);
    expect(c.voltage("out")).toBeCloseTo(2.5, 12);
    expect(c.voltage("in", "out")).toBeCloseTo(7.5, 12);
    expect(c.current("R1")).toBeCloseTo(2.5e-3, 15);
    // SPICE convention: source current flows p → n inside the source, i.e. negative when delivering.
    expect(c.current("V1")).toBeCloseTo(-2.5e-3, 15);
  });

  it("solves a balanced and unbalanced Wheatstone bridge", () => {
    const net = (rx: string) => `
      V1 top 0 12
      R1 top a 1k
      R2 a 0 2k
      R3 top b 1k
      R4 b 0 ${rx}
      R5 a b 500
    `;
    expect(new ElecMap(net("2k")).current("R5")).toBeCloseTo(0, 15);
    const unbalanced = new ElecMap(net("1k"));
    expect(Math.abs(unbalanced.current("R5"))).toBeGreaterThan(1e-4);
    // KCL at node a
    const i1 = unbalanced.current("R1");
    expect(i1 - unbalanced.current("R2") - unbalanced.current("R5")).toBeCloseTo(0, 14);
  });

  it("injects current sources into their second node", () => {
    const c = new ElecMap(`
      I1 0 a 1m
      R1 a 0 1k
    `);
    expect(c.voltage("a")).toBeCloseTo(1, 12);
    expect(c.current("I1")).toBeCloseTo(1e-3, 15);
  });

  it("treats inductors as shorts and capacitors as opens", () => {
    const c = new ElecMap(`
      V1 in 0 5
      L1 in mid 10m
      R1 mid out 1k
      C1 out 0 1u
      R2 out 0 1k
    `);
    expect(c.voltage("in", "mid")).toBeCloseTo(0, 12);
    expect(c.current("L1")).toBeCloseTo(2.5e-3, 14);
    expect(c.current("C1")).toBe(0);
    expect(c.operatingPoint().gminUsed).toBe(false);
  });

  it("falls back to gmin for nodes behind a series capacitor", () => {
    const c = new ElecMap(`
      V1 in 0 5
      C1 in a 1u
      C2 a 0 1u
      R1 in 0 1k
    `);
    const op = c.operatingPoint();
    expect(op.gminUsed).toBe(true);
    expect(op.voltage("a")).toBe(0);
    // The floating node is named by the circuit's NO_DC_PATH warning.
    expect(c.circuit.warnings).toContainEqual(
      expect.objectContaining({ code: "NO_DC_PATH", node: "a" }),
    );
  });

  it("keeps the gmin solution of a floating island with an internal current loop", () => {
    const c = new ElecMap(`
      V1 in 0 5
      R0 in 0 1k
      C1 in m 1u
      I1 m n 1m
      R1 m n 1k
    `);
    const op = c.operatingPoint();
    expect(op.gminUsed).toBe(true);
    expect(op.voltage("n", "m")).toBeCloseTo(1, 6);
  });

  it.each(["1e15", "1e18", "1e25"])(
    "solves a floating island whose only internal path is %s ohms at the gmin → 0 limit",
    (r) => {
      const net = ["V1 in 0 5", "R0 in 0 1k", "C1 in m 1u", "I1 m n 1u", `R1 m n ${r}`];
      const op = new ElecMap(net.join(String.fromCharCode(10))).operatingPoint();
      expect(op.gminUsed).toBe(true);
      expect(op.voltage("n", "m") / (1e-6 * Number(r))).toBeCloseTo(1, 9);
      // The island floats where its gmin currents would cancel: V(m) + V(n) = 0.
      expect(op.voltage("m") / op.voltage("n")).toBeCloseTo(-1, 9);
    },
  );

  it.each([
    ["1e18", "1"],
    ["1e25", "1k"],
  ])("centres each of two floating islands of %s and %s ohms on 0 V", (r1, r2) => {
    const net = `V1 in 0 5; R0 in 0 1k; C1 in m 1u; I1 m n 1u; R1 m n ${r1}; C2 in p 1u; I2 p q 1u; R2 p q ${r2}`;
    const op = new ElecMap(net.split("; ").join(String.fromCharCode(10))).operatingPoint();
    const half = 0.5e-6 * Number(r2.replace("k", "e3"));
    expect(op.voltage("p") / -half).toBeCloseTo(1, 9);
    expect(op.voltage("q") / half).toBeCloseTo(1, 9);
    expect(op.voltage("n") / -op.voltage("m")).toBeCloseTo(1, 9);
  });

  it.each([
    ["1e18", "1", "1"],
    ["1e25", "1e3", "1e-20"],
  ])(
    "solves and centres two floating islands of %s and %s ohms coupled by a gain of %s (#276)",
    (r1, r2, g) => {
      const net = `V1 in 0 5; R0 in 0 1k; C1 in m 1u; I1 m n 1u; R1 m n ${r1}; C2 in p 1u; R2 p q ${r2}; G1 p q m n ${g}`;
      const op = new ElecMap(net.split("; ").join(String.fromCharCode(10))).operatingPoint();
      const vmn = -1e-6 * Number(r1);
      // G1 drives -g·V(m, n) through R2 from p to q.
      const half = (-Number(g) * vmn * Number(r2)) / 2;
      expect(op.voltage("m", "n") / vmn).toBeCloseTo(1, 9);
      expect(op.voltage("p") / half).toBeCloseTo(1, 9);
      expect(op.voltage("q") / -half).toBeCloseTo(1, 9);
      expect(op.voltage("n") / -op.voltage("m")).toBeCloseTo(1, 9);
    },
  );

  it.each([
    ["1e15", "C2 c 0 1u"],
    ["1e18", "C2 c 0 1u"],
    ["1e18", "C1 a b 1u; R2 b c 1k; C2 c 0 1u"],
  ])("keeps a %s ohm divider exact beside a capacitor-only node (%s)", (r, extra) => {
    const net = `V1 in 0 1; R0 in a ${r}; R1 a 0 ${r}; ${extra}`;
    const op = new ElecMap(net.split("; ").join(String.fromCharCode(10))).operatingPoint();
    expect(op.gminUsed).toBe(true);
    expect(op.voltage("in")).toBe(1);
    expect(op.voltage("a")).toBeCloseTo(0.5, 12);
  });

  it("solves a consistent singular system even where the gmin limit does not exist", () => {
    // G1 needs V(b) = 1 V to carry I1; with gmin at b it would carry nothing.
    const op = new ElecMap(`I1 0 a 1m
G1 a 0 b 0 1m
C1 b 0 1u
C2 a 0 1u`).operatingPoint();
    expect(op.gminUsed).toBe(true);
    expect(op.voltage("b")).toBeCloseTo(1, 12);
    expect(op.current("G1")).toBeCloseTo(1e-3, 15);
  });

  it("treats current sources that cancel up to rounding as balanced", () => {
    const op = new ElecMap(`I1 0 a 0.3m\nI2 a 0 0.1m\nI3 a 0 0.2m\nC1 a 0 1u`).operatingPoint();
    expect(op.gminUsed).toBe(true);
    expect(Math.abs(op.voltage("a"))).toBeLessThan(1e-6);
  });

  it.each([
    ["sources", "V1 a 0 0.3; V2 b 0 0.1; V3 c 0 0.2; G1 0 m a 0 1; G2 m 0 b 0 1; G3 m 0 c 0 1"],
    ["gains", "V1 a 0 1; V2 b 0 1; V3 c 0 1; G1 0 m a 0 0.3; G2 m 0 b 0 0.1; G3 m 0 c 0 0.2"],
    ["CCCS gains", "I1 0 a 1; Vs a 0 0; F1 0 m Vs 0.3; F2 m 0 Vs 0.1; F3 m 0 Vs 0.2"],
  ])(
    "treats controlled-source currents that cancel up to rounding in their %s as balanced",
    (_, net) => {
      const lines = [...net.split("; "), "C1 m 0 1u"];
      const op = new ElecMap(lines.join(String.fromCharCode(10))).operatingPoint();
      expect(op.gminUsed).toBe(true);
      expect(Math.abs(op.voltage("m"))).toBeLessThan(1e-3);
    },
  );

  it.each([
    ["a current source into a capacitor", "I1 0 a 1m; C1 a 0 1u", ["a"]],
    ["two current sources in series", "I1 0 a 1m; I2 a b 2m; R1 b 0 1k", ["a"]],
    ["an inconsistent VCVS loop", "V1 in 0 1; R1 in x 1k; R2 x out 1k; E1 out 0 x 0 2", ["x"]],
    [
      "a net current into a floating island whose internal path is 1 TΩ",
      "V1 in 0 5; R0 in 0 1k; C1 in m 1u; I1 m n 1u; R1 m n 1t; I2 0 m 1n",
      ["m", "n"],
    ],
    [
      "a net current into a floating island mixing 1 kΩ and 1e15 Ω",
      "V1 in 0 5; R0 in 0 1k; C1 in m 1u; I1 m n 1u; R1 m k 1k; R2 k n 1e15; I2 0 k 1n",
      ["m", "n", "k"],
    ],
    [
      "1 fA into a capacitor beside a 1 kV source",
      "V1 x 0 1k; R1 x 0 1; I1 0 a 1f; C1 a 0 1u",
      ["a"],
    ],
    [
      "1 pA into a capacitor beside controlled-source currents that cancel",
      "V1 a 0 1; V2 b 0 -1; R1 a 0 1k; R2 b 0 1k; G1 0 m a 0 1m; G2 0 m b 0 1m; C1 m 0 1u; I3 0 m 1p",
      ["m"],
    ],
    [
      "an inconsistent controlled-source loop with a Jordan-block singularity",
      "R1 a 0 1; G1 0 a b 0 1; G2 b 0 a 0 1; G3 0 b b 0 1; I1 0 a 1m",
      ["a", "b"],
    ],
  ])("rejects %s instead of returning a gmin value", (_, net, nodes) => {
    const c = new ElecMap(net.split("; ").join(String.fromCharCode(10)));
    let error: unknown;
    try {
      c.operatingPoint();
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ElecMapError);
    expect((error as ElecMapError).code).toBe("SINGULAR_MATRIX");
    expect((error as ElecMapError).details).toEqual({ nodes });
    for (const n of nodes) expect((error as ElecMapError).message).toContain(`"${n}"`);
  });

  it("accepts a consistent island beside a divider of 1e18 Ω resistors", () => {
    const net = "V1 in 0 1; R0 in a 1e18; R1 a 0 1e18; C1 a b 1u; R2 b c 1k; C2 c 0 1u";
    const op = new ElecMap(net.split("; ").join(String.fromCharCode(10))).operatingPoint();
    expect(op.gminUsed).toBe(true);
  });

  it.each([0, 150])(
    "rejects 1 pA into a capacitor beside 1 A sources, with %i unrelated sections",
    (n) => {
      const ladder = Array.from({ length: n }, (_, k) => [
        `R${k}a n${k} n${k + 1} 1k`,
        `R${k}b n${k + 1} 0 10k`,
      ]).flat();
      const net = ["V1 n0 0 5", ...ladder, "I1 0 a 1", "I2 a 0 0.999999999999", "C1 a 0 1u"];
      const c = new ElecMap(net.join(String.fromCharCode(10)));
      expect(() => c.operatingPoint()).toThrow(
        expect.objectContaining({ details: { nodes: ["a"] } }),
      );
    },
  );

  it("models controlled sources", () => {
    const c = new ElecMap(`
      V1 in 0 1
      R1 in 0 1k
      E1 e 0 in 0 3
      Re e 0 1k
      G1 0 g in 0 2m
      Rg g 0 1k
      Vs in s 0
      Rs s 0 500
      F1 0 f Vs 4
      Rf f 0 100
      H1 h 0 Vs 1k
      Rh h 0 1k
    `);
    expect(c.voltage("e")).toBeCloseTo(3, 12);
    expect(c.voltage("g")).toBeCloseTo(2, 12); // 2 mS · 1 V into 1 kΩ
    expect(c.current("Vs")).toBeCloseTo(2e-3, 15);
    expect(c.voltage("f")).toBeCloseTo(0.8, 12); // 4 · 2 mA · 100 Ω
    expect(c.voltage("h")).toBeCloseTo(2, 12); // 1 kΩ · 2 mA
  });

  it("solves ideal and finite-gain op-amp amplifiers", () => {
    const inverting = new ElecMap(`
      V1 in 0 1
      R1 in m 1k
      R2 m out 10k
      X1 0 m out OPAMP
    `);
    expect(inverting.voltage("out")).toBeCloseTo(-10, 10);
    expect(inverting.voltage("m")).toBeCloseTo(0, 12);

    const a = 1e5;
    const nonInverting = new ElecMap(`
      V1 in 0 1
      X1 in m out OPAMP GAIN=${a}
      R1 m 0 1k
      R2 out m 9k
    `);
    const beta = 0.1;
    expect(nonInverting.voltage("out")).toBeCloseTo(a / (1 + a * beta), 9);
  });

  it("handles switches", () => {
    const net = (state: string) => `
      V1 in 0 10
      R1 in out 1k
      S1 out 0 ${state}
      R2 out 0 1k
    `;
    expect(new ElecMap(net("ON")).voltage("out")).toBeCloseTo(0, 12);
    expect(new ElecMap(net("OFF")).voltage("out")).toBeCloseTo(5, 12);
    expect(new ElecMap(net("ON RON=1k")).voltage("out")).toBeCloseTo(10 / 3, 12);
    expect(new ElecMap(net("OFF")).current("S1")).toBe(0);
  });

  it("balances power", () => {
    const c = new ElecMap(`
      V1 in 0 10
      R1 in out 3k
      R2 out 0 1k
      I1 0 out 1m
    `);
    const p = c.power();
    const total = Object.values(p).reduce((s, v) => s + v, 0);
    expect(total).toBeCloseTo(0, 14);
    expect(p.R1).toBeGreaterThan(0);
  });

  it("updates values with setValue", () => {
    const c = new ElecMap("V1 in 0 10\nR1 in out 1k\nR2 out 0 1k");
    expect(c.voltage("out")).toBeCloseTo(5, 12);
    c.setValue("R2", 3000).setValue("V1", 4);
    expect(c.voltage("out")).toBeCloseTo(3, 12);
    expect(() => c.setValue("R9", 1)).toThrow(ElecMapError);
  });

  it("exposes raw results", () => {
    const op = new ElecMap("V1 a 0 2\nR1 a 0 1k").operatingPoint();
    expect(op.nodeVoltages()).toEqual({ "0": 0, a: 2 });
    expect(Object.keys(op.currents())).toEqual(["V1", "R1"]);
  });
});
