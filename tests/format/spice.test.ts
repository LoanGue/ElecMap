import { describe, expect, it } from "vitest";
import { parseSpice, toSpice } from "../../src/format/spice";
import type { ElecMapError } from "../../src/core/errors";

const parse = (src: string) => parseSpice(src).circuit;

describe("parseSpice", () => {
  it("parses passive components", () => {
    const c = parse(`
R1 in out 1k
C1 out 0 100n IC=0.5
L1 out 0 10m
`);
    expect(c.components).toEqual([
      { id: "R1", type: "resistor", nodes: ["in", "out"], value: 1000 },
      { id: "C1", type: "capacitor", nodes: ["out", "0"], value: 100e-9, ic: 0.5 },
      { id: "L1", type: "inductor", nodes: ["out", "0"], value: 10e-3 },
    ]);
  });

  it("treats the first line as a title when it is not an element", () => {
    const c = parse("RC low-pass filter\nR1 a 0 1k\n");
    expect(c.title).toBe("RC low-pass filter");
    expect(c.components).toHaveLength(1);
  });

  it("does not eat the first element when there is no title", () => {
    const c = parse("R1 a 0 1k\nR2 a 0 2k");
    expect(c.title).toBeUndefined();
    expect(c.components).toHaveLength(2);
  });

  it("honours an explicit title option and .title", () => {
    expect(parseSpice("R1 a 0 1k\nR2 a 0 1k", { titleLine: true }).circuit.components).toHaveLength(
      1,
    );
    expect(parse(".title My circuit\nR1 a 0 1k").title).toBe("My circuit");
  });

  it("handles comments, continuation lines and .end", () => {
    const c = parse(`* comment
R1 a 0 ; inline comment
+ 1k
R2 a 0 2k $ another comment
.end
R3 a 0 3k`);
    expect(c.components.map((x) => x.id)).toEqual(["R1", "R2"]);
    expect(c.components[0]).toMatchObject({ value: 1000 });
  });

  it("parses voltage sources with DC, AC and waveforms", () => {
    const c = parse(`
V1 in 0 DC 5 AC 1 90 SIN(0 1 1k)
V2 a 0 3
V3 b 0 AC 2
V4 c 0 PULSE (0 5 1u 1n 1n 10u 20u)
V5 d 0 PWL(0 0, 1m 1, 2m 0)
I1 e 0 EXP(0 1 0 1m)
I2 f 0 AC(1 45)
`);
    expect(c.components).toEqual([
      {
        id: "V1",
        type: "vsource",
        nodes: ["in", "0"],
        dc: 5,
        ac: { mag: 1, phase: 90 },
        waveform: { kind: "sine", offset: 0, amplitude: 1, freq: 1000 },
      },
      { id: "V2", type: "vsource", nodes: ["a", "0"], dc: 3 },
      { id: "V3", type: "vsource", nodes: ["b", "0"], ac: { mag: 2 } },
      {
        id: "V4",
        type: "vsource",
        nodes: ["c", "0"],
        waveform: {
          kind: "pulse",
          v1: 0,
          v2: 5,
          delay: 1e-6,
          rise: 1e-9,
          fall: 1e-9,
          width: 10e-6,
          period: 20e-6,
        },
      },
      {
        id: "V5",
        type: "vsource",
        nodes: ["d", "0"],
        waveform: {
          kind: "pwl",
          points: [
            [0, 0],
            [1e-3, 1],
            [2e-3, 0],
          ],
        },
      },
      {
        id: "I1",
        type: "isource",
        nodes: ["e", "0"],
        waveform: { kind: "exp", v1: 0, v2: 1, td1: 0, tau1: 1e-3 },
      },
      { id: "I2", type: "isource", nodes: ["f", "0"], ac: { mag: 1, phase: 45 } },
    ]);
  });

  it("parses controlled sources, coupling, op-amps and switches", () => {
    const c = parse(`
E1 o 0 a b 10
G1 o 0 a b 1m
F1 o 0 Vs 2
H1 o 0 Vs 1k
K1 L1 L2 0.99
XU1 p n out OPAMP GAIN=1e5 GBW=1meg
X2 p n out opamp
S1 a b ON RON=0.1
S2 a b off
`);
    expect(c.components).toEqual([
      { id: "E1", type: "vcvs", nodes: ["o", "0"], control: ["a", "b"], gain: 10 },
      { id: "G1", type: "vccs", nodes: ["o", "0"], control: ["a", "b"], gain: 1e-3 },
      { id: "F1", type: "cccs", nodes: ["o", "0"], controlSource: "Vs", gain: 2 },
      { id: "H1", type: "ccvs", nodes: ["o", "0"], controlSource: "Vs", gain: 1000 },
      { id: "K1", type: "coupling", inductors: ["L1", "L2"], k: 0.99 },
      { id: "XU1", type: "opamp", nodes: ["p", "n", "out"], gain: 1e5, gbw: 1e6 },
      { id: "X2", type: "opamp", nodes: ["p", "n", "out"] },
      { id: "S1", type: "switch", nodes: ["a", "b"], closed: true, ron: 0.1 },
      { id: "S2", type: "switch", nodes: ["a", "b"], closed: false },
    ]);
  });

  it("warns about ignored directives", () => {
    const r = parseSpice("R1 a 0 1k\n.ac dec 10 1 1meg\n.op");
    expect(r.warnings).toHaveLength(2);
  });

  it("reports errors with line numbers", () => {
    const err = (src: string) => {
      try {
        parseSpice(src, { titleLine: false });
      } catch (e) {
        return e as ElecMapError;
      }
      throw new Error("expected an error");
    };
    expect(err("R1 a 0 1k\nR2 a 0 abc").details).toEqual({ line: 2 });
    expect(err("R1 a 0 1k\nR2 a 0 abc").code).toBe("PARSE_ERROR");
    expect(err("J1 d g s 2n3819").message).toMatch(/unknown element/);
    expect(err("X1 a b c MYSUB").message).toMatch(/unknown subcircuit "MYSUB"/);
    expect(err(".subckt foo a b").message).toMatch(/missing its .ends/);
    expect(err("V1 a 0 SIN(0 1").message).toMatch(/missing "\)"/);
    expect(err("S1 a b maybe").message).toMatch(/ON or OFF/);
    expect(err("+ 1k").message).toMatch(/continuation/);
  });
});

describe("parseSpice warnings on silently dropped lines (#167)", () => {
  it("warns when a first line that starts like an element becomes the title", () => {
    const r = parseSpice("V1 a 0 SIN(0 1 1k\nR1 a 0 1k");
    expect(r.circuit.title).toBe("V1 a 0 SIN(0 1 1k");
    expect(r.warnings).toEqual([
      'Line 1: taken as the title; as an element it fails: missing ")" after SIN',
    ]);
    expect(parseSpice("V1 a 0 PWL(0 0 1m)\nR1 a 0 1k").warnings).toEqual([
      "Line 1: taken as the title; as an element it fails: PWL needs time/value pairs",
    ]);
    expect(parseSpice("Vin in 0 SIN (0 1\nR1 a 0 1k").warnings).toHaveLength(1);
    expect(parseSpice("Cin in 0 1u IC=x\nR1 a 0 1k").warnings).toHaveLength(1);
  });

  it("keeps plain titles without a warning", () => {
    const titles = [
      "RC low-pass filter",
      "Common emitter amplifier",
      "Voltage divider",
      "Inverting amplifier with gain 10",
      "Diode clipper (1N4148)",
      "LM741 inverting amplifier",
      "R2R DAC",
      "Filter with fc=1kHz",
      "Bridge 1 2 3",
      "BC547 amplifier",
      "IRF540 switch",
    ];
    for (const t of titles) {
      const r = parseSpice(`${t}\nR1 a 0 1k`);
      expect(r.circuit.title).toBe(t);
      expect(r.warnings).toEqual([]);
    }
  });

  it("warns when a first line with an unnumbered name is read as an element (#255)", () => {
    const hint = "if it is a title, start it with .title or pass titleLine: true";
    const low = parseSpice("Low pass filter 1kHz\nR1 a 0 1k");
    expect(low.circuit.components.map((c) => c.id)).toEqual(["Low", "R1"]);
    expect(low.warnings).toEqual([`Line 1: read as element "Low"; ${hint}`]);
    expect(parseSpice("Voltage divider 10k 10k\nR1 a 0 1k").warnings).toEqual([
      `Line 1: read as element "Voltage"; ${hint}`,
    ]);
    expect(parseSpice("R1 a 0 1k\nRload a 0 1k").warnings).toEqual([]);
    expect(parseSpice("XU1 a b SUB\n.subckt SUB p q\nR1 p q 1k\n.ends").warnings).toEqual([]);
    expect(parseSpice("Rload a 0 1k", { titleLine: false }).warnings).toEqual([]);
  });

  it("warns when a numbered three-word first line becomes the title (#255)", () => {
    const r = parseSpice("R1 a 0\nR2 a 0 1k");
    expect(r.circuit.title).toBe("R1 a 0");
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toMatch(/^Line 1: taken as the title; as an element it fails: /);
  });

  it("warns about lines after .end", () => {
    const r = parseSpice("R1 a 0 1k\n.end\n* comment\n\nR2 a 0 1k\nR3 a 0 1k");
    expect(r.circuit.components.map((c) => c.id)).toEqual(["R1"]);
    expect(r.warnings).toEqual(["Line 5: 2 line(s) after .end ignored"]);
    expect(parseSpice("R1 a 0 1k\n.end\n* only a comment\n").warnings).toEqual([]);
  });

  it("starts a comment at a $ that begins a word, with or without a space", () => {
    const c = parse("R1 a 0 1k\n$whole line\nV1 a 0 5 $comment\nR2 N$1 0 2k\nV2 b 0 1\t$tab");
    expect(c.components).toEqual([
      { id: "R1", type: "resistor", nodes: ["a", "0"], value: 1000 },
      { id: "V1", type: "vsource", nodes: ["a", "0"], dc: 5 },
      { id: "R2", type: "resistor", nodes: ["N$1", "0"], value: 2000 },
      { id: "V2", type: "vsource", nodes: ["b", "0"], dc: 1 },
    ]);
  });

  it("keeps a $ inside a title", () => {
    expect(parse(".title Price $5 filter\nR1 a 0 1k").title).toBe("Price $5 filter");
    expect(parse("Price $5 filter\nR1 a 0 1k").title).toBe("Price $5 filter");
    const forced = parseSpice("R1 $ cheap\nR1 a 0 1k", { titleLine: true }).circuit;
    expect(forced.title).toBe("R1 $ cheap");
  });
});

describe("parseSpice rejects ignored tokens (#167)", () => {
  const error = (src: string) => {
    try {
      parseSpice(src, { titleLine: false });
    } catch (e) {
      return e as ElecMapError;
    }
    throw new Error("expected an error");
  };

  it("rejects unknown op-amp parameters and lists the accepted ones", () => {
    const e = error("X1 in m out OPAMP GWB=1meg");
    expect(e.code).toBe("PARSE_ERROR");
    expect(e.message).toBe(
      'Line 1: X1: unknown op-amp parameter "GWB" (accepted: GAIN, GBW, VSAT, VPOS, VNEG, SR, IC)',
    );
  });

  it("rejects extra tokens and parameters on R, C and L lines", () => {
    expect(error("R1 a 0 1k extra junk").message).toBe('Line 1: R1: unexpected "extra"');
    expect(error("R1 a 0 1k M=2").message).toBe(
      'Line 1: R1: unknown resistor parameter "M" (accepted: none)',
    );
    expect(error("C1 a 0 1u Rs=1").message).toBe(
      'Line 1: C1: unknown capacitor parameter "RS" (accepted: IC)',
    );
    expect(error("L1 a 0 1u Lser=1").message).toMatch(/unknown inductor parameter "LSER"/);
    expect(error("L1 a 0 1u IC=1 extra").message).toBe('Line 1: L1: unexpected "extra"');
    expect(parse("C1 a 0 1u IC=1\nL1 a 0 1m IC=2").components).toHaveLength(2);
  });

  it("rejects extra tokens and parameters on E, G, F, H, K and S lines (#254)", () => {
    expect(error("E1 o 0 a b 10 junk").message).toBe('Line 1: E1: unexpected "junk"');
    expect(error("G1 o 0 a b 1m 2").message).toBe('Line 1: G1: unexpected "2"');
    expect(error("F1 o 0 V1 2 extra").message).toBe('Line 1: F1: unexpected "extra"');
    expect(error("H1 o 0 V1 1k x").message).toBe('Line 1: H1: unexpected "x"');
    expect(error("K1 L1 L2 0.9 junk").message).toBe('Line 1: K1: unexpected "junk"');
    expect(error("S1 a b ON junk").message).toBe('Line 1: S1: unexpected "junk"');
    expect(error("E1 o 0 a b 10 M=2").message).toBe(
      'Line 1: E1: unknown VCVS parameter "M" (accepted: none)',
    );
    expect(error("S1 a b ON RON=1 RFF=1meg").message).toBe(
      'Line 1: S1: unknown switch parameter "RFF" (accepted: RON, ROFF)',
    );
    expect(parse("S1 a b OFF RON=1 ROFF=1meg").components).toHaveLength(1);
  });

  it("rejects a repeated DC or AC on a source (#254)", () => {
    expect(error("V1 a 0 DC 1 DC 2").message).toBe("Line 1: V1: more than one DC value");
    expect(error("V1 a 0 1 DC 2").message).toBe("Line 1: V1: more than one DC value");
    expect(error("I1 a 0 AC 1 AC 2").message).toBe("Line 1: I1: more than one AC value");
    expect(error("V1 a 0 AC(1 0) AC 2").message).toBe("Line 1: V1: more than one AC value");
    expect(parse("V1 a 0 DC 1 AC 1 0").components).toHaveLength(1);
  });

  it("ignores LTspice parasitics on R, C and L lines with a warning", () => {
    const r = parseSpice(
      "R1 a 0 1k tc1=0.001 TC2=0\nC1 a 0 1u Rser=0.1 rpar=1meg Cpar=1p Lser=1n\nL1 a 0 1m RSER=1 Rpar=1k Cpar=1p",
      { titleLine: false },
    );
    expect(r.circuit.components).toEqual([
      { id: "R1", type: "resistor", nodes: ["a", "0"], value: 1000 },
      { id: "C1", type: "capacitor", nodes: ["a", "0"], value: 1e-6 },
      { id: "L1", type: "inductor", nodes: ["a", "0"], value: 1e-3 },
    ]);
    expect(r.warnings).toEqual([
      "Line 1: R1: parameter TC1 ignored (not modelled)",
      "Line 1: R1: parameter TC2 ignored (not modelled)",
      "Line 2: C1: parameter Rser ignored (not modelled)",
      "Line 2: C1: parameter Rpar ignored (not modelled)",
      "Line 2: C1: parameter Cpar ignored (not modelled)",
      "Line 2: C1: parameter Lser ignored (not modelled)",
      "Line 3: L1: parameter Rser ignored (not modelled)",
      "Line 3: L1: parameter Rpar ignored (not modelled)",
      "Line 3: L1: parameter Cpar ignored (not modelled)",
    ]);
    expect(parseSpice("R1 a 0 1k TC=0.001").warnings).toEqual([
      "Line 1: R1: parameter TC ignored (not modelled)",
    ]);
  });

  it("rejects waveforms with too many arguments", () => {
    expect(error("V1 a 0 PULSE(0 1 0 1n 1n 1u 2u 5)").message).toBe(
      "Line 1: PULSE takes at most 7 arguments, got 8",
    );
    expect(error("V1 a 0 SIN(0 1 1k 0 0 0 9)").message).toMatch(/SIN takes at most 6/);
    expect(error("I1 a 0 EXP(0 1 0 1m 2m 1m 9)").message).toMatch(/EXP takes at most 6/);
    expect(error("V1 a 0 STEP(0 1 1m 9)").message).toMatch(/STEP takes at most 3/);
  });

  it("rejects a second waveform on one source", () => {
    expect(error("V1 a 0 SIN(0 1 1k) PULSE(0 1)").message).toBe(
      "Line 1: V1: more than one waveform (PULSE after SIN)",
    );
  });
});

describe("parseSpice name case (#167)", () => {
  it("keeps gnd in any case global inside a subcircuit", () => {
    const c = parse(".subckt S a\nR1 a Gnd 1k\n.ends\nX1 n S");
    expect(c.components).toEqual([
      { id: "X1.R1", type: "resistor", nodes: ["n", "Gnd"], value: 1000 },
    ]);
  });

  it("warns about node names and part ids that differ only by case", () => {
    const r = parseSpice("V1 A 0 1\nR1 A a 1k\nr1 a GND 2k\nR3 a gnd 3k", { titleLine: false });
    expect(r.circuit.components).toHaveLength(4);
    expect(r.warnings).toEqual([
      'nodes "A" and "a" differ only by case; names are case-sensitive',
      'parts "R1" and "r1" differ only by case; names are case-sensitive',
    ]);
  });
});

describe("toSpice", () => {
  it("round-trips through parseSpice", () => {
    const src = `.title Round trip
V1 in 0 DC 1 AC 1 SIN(0 1 1k)
V2 x 0 PULSE(0 5 1u)
V3 y 0 PWL(0 0 1m 1)
I1 z 0 EXP(0 1)
R1 in out 4.7k
C1 out 0 100n IC=1
L1 out x 1m
L2 y 0 2m
K1 L1 L2 0.5
E1 a 0 in 0 2
G1 a 0 in 0 1m
F1 b 0 V1 3
H1 c 0 V1 10
XU1 in out a OPAMP GAIN=100k
S1 a b ON RON=1
`;
    const c1 = parse(src);
    const c2 = parse(toSpice(c1));
    expect(c2).toEqual(c1);
  });

  it("emits a comment header without title", () => {
    expect(toSpice({ version: 1, components: [] })).toBe("* ElecMap circuit\n.end\n");
  });
});
