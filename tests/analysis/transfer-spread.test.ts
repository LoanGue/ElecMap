import { describe, expect, it } from "vitest";
import { ElecMap, ElecMapError } from "../../src";
import { interpolatePolynomial, probeRadii } from "../../src/analysis/interpolation";
import { checkAgainstSolves } from "../../src/analysis/transfer-check";
import { Complex } from "../../src/math/complex";
import { Polynomial } from "../../src/math/polynomial";
import { Rational } from "../../src/math/rational";

const rel = (a: number, b: number) => Math.abs(a - b) / Math.abs(b);
// One interpolation circle resolves poles a spread S apart to about ε·√S.
const spreadTol = (spread: number) => Math.max(1e-6, 1e-15 * Math.sqrt(spread));
const sortedRe = (poles: readonly Complex[]) => poles.map((p) => p.re).sort((a, b) => a - b);

describe("transfer functions whose coefficients span many decades", () => {
  it("keeps both poles of an RLC with Q = 1e-9 (#262)", () => {
    const H = new ElecMap(`V1 in 0 AC 1\nL1 in a 1meg\nC1 a out 1\nR1 out 0 1t`).transferFunction(
      "out",
    );
    expect(H.order).toBe(2);
    const [fast, slow] = sortedRe(H.poles()) as [number, number];
    expect(rel(fast, -1e6)).toBeLessThan(1e-6);
    expect(rel(slow, -1e-12)).toBeLessThan(1e-6);
    expect(rel(H.qFactor() as number, 1e-9)).toBeLessThan(1e-6);
  });

  it("keeps both poles of an RLC with Q = 1e-10", () => {
    const H = new ElecMap(`V1 in 0 AC 1\nL1 in a 1meg\nC1 a out 1\nR1 out 0 10t`).transferFunction(
      "out",
    );
    expect(H.order).toBe(2);
    expect(rel(H.qFactor() as number, 1e-10)).toBeLessThan(spreadTol(1e20));
  });

  it.each([1e6, 1e7, 1e9, 1e10, 1e11])(
    "keeps the s/(1 + R·s + s²) band-pass with R = %d (#160)",
    (R) => {
      const tol = spreadTol(R * R);
      const m = new ElecMap(`V1 in 0 AC 1\nL1 in a 1\nC1 a out 1\nR1 out 0 ${R}`);
      const H = m.transferFunction("out");
      expect(H.order).toBe(2);
      expect(rel(H.denominator.coeff(2) / H.denominator.coeff(0), 1)).toBeLessThan(tol);
      expect(rel(H.numerator.coeff(1) / H.denominator.coeff(0), R)).toBeLessThan(tol);
      for (const w of [1 / (R * R), 10 * R]) {
        const f = w / (2 * Math.PI); // outside both poles: |H| ≈ 1/R
        expect(rel(H.magnitude(f), m.voltage("out", { freq: f }).abs())).toBeLessThan(tol);
      }
    },
  );

  it.each([
    [1e12, { current: "C1" }],
    [1e12, ["in", "a"]],
    [1e13, "out"],
    [1e20, "out"],
  ] as const)(
    "rejects the band-pass with R = %d, whose pole spread exceeds double precision (#283)",
    (R, output) => {
      const m = new ElecMap(`V1 in 0 AC 1\nL1 in a 1\nC1 a out 1\nR1 out 0 ${R}`);
      let error: unknown;
      try {
        m.transferFunction(output as never);
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(ElecMapError);
      const { code, message, details } = error as ElecMapError;
      expect(code).toBe("UNSUPPORTED");
      expect(message).toMatch(/spread .* double precision/);
      expect(details).toMatchObject({
        omega: expect.any(Number),
        relativeError: expect.any(Number),
      });
    },
  );

  // Regression guard: this case of #160 already passed after #278.
  it("adds no spurious zeros to a divider probed through 10 MΩ / 1 pF", () => {
    const m = new ElecMap(`V1 in 0 AC 1\nRsh in a 1\nRl a 0 10\nR2 a b 10meg\nC1 b 0 1p`);
    const H = m.transferFunction("b");
    expect(H.zeros()).toEqual([]);
    expect(H.order).toBe(1);
    expect(H.highFrequencyGain()).toBe(0);
    expect(rel(H.magnitude(1e9), m.voltage("b", { freq: 1e9 }).abs())).toBeLessThan(1e-6);
  });
});

describe("high-Q resonance on a check frequency (#323)", () => {
  // ω0 = 1.3719e3 rad/s is one of the check frequencies of checkAgainstSolves: on the
  // peak the rational amplifies the rounding of its coefficients by about 2Q.
  const w0 = 1.3719e3;
  const L = 1e-3;
  const C = 1 / (w0 * w0 * L);
  const circuits = {
    series: (Q: number) =>
      [`V1 in 0 AC 1\nR1 in a ${(w0 * L) / Q}\nL1 a b ${L}\nC1 b 0 ${C}`, "b"] as const,
    parallel: (Q: number) =>
      [`I1 0 a AC 1\nR1 a 0 ${Q * w0 * L}\nL1 a 0 ${L}\nC1 a 0 ${C}`, "a"] as const,
  } as const;

  it.each([
    ["series", 1e2, 1e-9],
    ["series", 1e4, 1e-9],
    ["series", 1e6, 1e-9],
    ["series", 1e12, 1e-3],
    ["parallel", 1e2, 1e-9],
    ["parallel", 1e6, 1e-9],
    ["parallel", 1e12, 1e-3],
  ] as const)("keeps the %s RLC with Q = %d resonating on a check frequency", (kind, Q, tol) => {
    const [netlist, output] = circuits[kind](Q);
    const H = new ElecMap(netlist).transferFunction(output);
    expect(H.order).toBe(2);
    expect(rel(H.qFactor() as number, Q)).toBeLessThan(tol);
  });

  // Beyond Q ≈ 3e12 the damping term falls below the noise of the interpolation: the
  // mismatch on the peak is genuine (the rational lost its damping), not a false alarm.
  it.each(["series", "parallel"] as const)("rejects the %s RLC with Q = 1e13", (kind) => {
    const [netlist, output] = circuits[kind](1e13);
    expect(() => new ElecMap(netlist).transferFunction(output)).toThrow(/double precision/);
  });
});

describe("interpolated coefficients", () => {
  const sample = (coeffs: readonly number[], noise: number) => {
    const m = coeffs.length;
    const thetas = Array.from({ length: m }, (_, k) => 0.1234 + (2 * Math.PI * k) / m);
    const samples = thetas.map((t, j) =>
      coeffs
        .reduce((acc, c, k) => acc.add(Complex.fromPolar(c, k * t)), Complex.ZERO)
        .add(Complex.fromPolar(noise, 1.7 * j + 0.3)),
    );
    return interpolatePolynomial(samples, thetas);
  };

  it("keeps a genuine term 12 decades below the largest one, which trim(1e-11) dropped", () => {
    const p = sample([1, 1e-12, 1], 0);
    expect(rel(p.coeff(1), 1e-12)).toBeLessThan(1e-3);
  });

  it("removes terms at the level of the sampling noise", () => {
    const p = sample([1, 0, 0, 2], 1e-9);
    expect(p.coeff(1)).toBe(0);
    expect(p.coeff(2)).toBe(0);
    expect(rel(p.coeff(3), 2)).toBeLessThan(1e-8);
  });

  it("probes radii far beyond the roots found, once each", () => {
    expect(probeRadii([1e-10], 1, [1])).toEqual([1e-22, 100]);
    expect(probeRadii([], 1e3, [1e3])).toEqual([1e-9, 1e15]);
    expect(probeRadii([1e-10], 1, [1, 1e-22, 100])).toEqual([]);
  });
});

describe("check against direct solves", () => {
  // H(s) = 1 / (1 + s), checked on the grid around σ = 1.
  const h = new Rational(Polynomial.constant(1), new Polynomial([1, 1]));
  const exact = (s: Complex) => ({ y: h.evaluate(s), scale: 1 });

  it("accepts a function within 1 % of the solves", () => {
    expect(() =>
      checkAgainstSolves(h, 1, (s) => ({ y: exact(s).y.mul(1.005), scale: 1 })),
    ).not.toThrow();
  });

  it("rejects a function 2 % away, with the frequency in details", () => {
    let error: unknown;
    try {
      checkAgainstSolves(h, 1, (s) => ({ y: exact(s).y.mul(1.02), scale: 0 }));
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ElecMapError);
    expect((error as ElecMapError).details).toMatchObject({ omega: expect.any(Number) });
  });

  it("skips singular and non-finite solves", () => {
    expect(() => checkAgainstSolves(h, 1, () => undefined)).not.toThrow();
    const nan = { y: new Complex(Number.NaN, 0), scale: 1 };
    expect(() => checkAgainstSolves(h, 1, () => nan)).not.toThrow();
  });
});
