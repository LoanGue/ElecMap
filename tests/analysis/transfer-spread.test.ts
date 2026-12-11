import { describe, expect, it } from "vitest";
import { ElecMap } from "../../src";
import { interpolatePolynomial } from "../../src/analysis/interpolation";
import { Complex } from "../../src/math/complex";

const rel = (a: number, b: number) => Math.abs(a - b) / Math.abs(b);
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

  it.each([1e6, 1e7, 1e9])("keeps the s/(1 + R·s + s²) band-pass with R = %d (#160)", (R) => {
    const m = new ElecMap(`V1 in 0 AC 1\nL1 in a 1\nC1 a out 1\nR1 out 0 ${R}`);
    const H = m.transferFunction("out");
    expect(H.order).toBe(2);
    expect(rel(H.denominator.coeff(2) / H.denominator.coeff(0), 1)).toBeLessThan(1e-6);
    expect(rel(H.numerator.coeff(1) / H.denominator.coeff(0), R)).toBeLessThan(1e-6);
    const f = 1 / (2 * Math.PI * R * R); // far below the slow pole: |H| ≈ 1/R
    expect(rel(H.magnitude(f), m.voltage("out", { freq: f }).abs())).toBeLessThan(1e-6);
  });

  it("adds no spurious zeros to a divider probed through 10 MΩ / 1 pF (#160)", () => {
    const m = new ElecMap(`V1 in 0 AC 1\nRsh in a 1\nRl a 0 10\nR2 a b 10meg\nC1 b 0 1p`);
    const H = m.transferFunction("b");
    expect(H.zeros()).toEqual([]);
    expect(H.order).toBe(1);
    expect(H.highFrequencyGain()).toBe(0);
    expect(rel(H.magnitude(1e9), m.voltage("b", { freq: 1e9 }).abs())).toBeLessThan(1e-6);
  });
});

describe("interpolatePolynomial", () => {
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
});
