import { describe, expect, it } from "vitest";
import { ElecMap } from "../../src";

const schmitt = (opamp: string) => `V1 n1 0 1
R3 in n1 1k
X1 n2 in out OPAMP ${opamp}
R2 n2 out 1k
R1 n2 0 1k`;

describe("positive-feedback warning", () => {
  it("flags an ideal op-amp in positive feedback, whose linear result looks stable", () => {
    const c = new ElecMap(schmitt(""));
    expect(c.transferFunction("out").dcGain()).toBeCloseTo(2, 9);
    const [w, ...rest] = c.transferWarnings("out");
    expect(rest).toEqual([]);
    expect(w).toMatchObject({ severity: "warning", code: "POSITIVE_FEEDBACK", componentId: "X1" });
  });

  it("checks the linear loop even when the op-amp has rails", () => {
    const c = new ElecMap(schmitt("VSAT=15"));
    expect(c.transferWarnings({ input: "V1", output: "out" }).map((w) => w.code)).toEqual([
      "POSITIVE_FEEDBACK",
    ]);
  });

  it("stays quiet in negative feedback and without ideal op-amps", () => {
    // Same circuit with the inputs swapped: a non-inverting amplifier.
    const amp = new ElecMap("V1 p 0 1\nX1 p m out OPAMP\nR2 m out 1k\nR1 m 0 1k");
    expect(amp.transferWarnings("out")).toEqual([]);
    expect(new ElecMap(schmitt("GAIN=1e5")).transferWarnings("out")).toEqual([]);
  });

  it("flags positive feedback around an op-amp that already has GAIN and GBW", () => {
    // Inverting stage with the inputs swapped: unstable as it stands.
    const c = new ElecMap(`V1 in 0 1
R1 in n 1k
R2 n out 10k
X1 n 0 out OPAMP GAIN=1e5 GBW=1e6`);
    expect(c.transferFunction("out").isStable()).toBe(false);
    const [w, ...rest] = c.transferWarnings("out");
    expect(rest).toEqual([]);
    expect(w).toMatchObject({ severity: "warning", code: "POSITIVE_FEEDBACK", componentId: "X1" });
  });

  it("flags positive feedback ahead of a chain of buffered RC sections", () => {
    const sections = Array.from(
      { length: 5 },
      (_, i) =>
        `R${i + 3} o${i} r${i} 1k\nC${i + 1} r${i} 0 1n\nX${i + 2} r${i} o${i + 1} o${i + 1} OPAMP`,
    ).join("\n");
    const c = new ElecMap(`V1 in 0 1\nR1 in n 1k\nR2 n o0 10k\nX1 n 0 o0 OPAMP\n${sections}`);
    for (const output of ["o0", "o5"]) {
      expect(
        c.transferWarnings(output).map((w) => w.code),
        output,
      ).toEqual(["POSITIVE_FEEDBACK"]);
    }
  });

  it("points at the ideal op-amp when a finite one follows it", () => {
    const c = new ElecMap(`${schmitt("")}\nX2 out b b OPAMP GAIN=1e5 GBW=1e6`);
    const [w, ...rest] = c.transferWarnings("out");
    expect(rest).toEqual([]);
    expect(w).toMatchObject({ code: "POSITIVE_FEEDBACK", componentId: "X1" });
    expect(w?.message).toContain("X1 as GAIN=1e5 GBW=1e6");
  });

  it("reports a check that could not run instead of staying quiet", () => {
    // A comparator with diode feedback: the rails give it a DC point, the check drops them.
    const c = new ElecMap(
      "V1 in 0 1\nR1 in a 1k\nX1 a 0 out OPAMP VPOS=12 VNEG=-12\nD1 out a\nR2 a 0 1k",
    );
    const [w, ...rest] = c.transferWarnings({ input: "V1", output: "out" });
    expect(rest).toEqual([]);
    expect(w).toMatchObject({ severity: "warning", code: "FEEDBACK_CHECK_FAILED" });
    expect(w?.message).toContain("(NO_CONVERGENCE)");
  });

  it("reports a wrong input as a check that could not run", () => {
    const [w] = new ElecMap(schmitt("")).transferWarnings({ input: "V9", output: "out" });
    expect(w).toMatchObject({ code: "FEEDBACK_CHECK_FAILED" });
    expect(w?.message).toContain("(NOT_FOUND)");
  });
});
