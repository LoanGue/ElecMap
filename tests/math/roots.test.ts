import { describe, expect, it } from "vitest";
import { Complex } from "../../src/math/complex";
import { Polynomial } from "../../src/math/polynomial";
import { polynomialRoots } from "../../src/math/roots";

const close = (a: Complex, b: Complex, tol: number) => a.sub(b).abs() <= tol * Math.max(1, b.abs());

function expectRoots(p: Polynomial, expected: Complex[], tol = 1e-9) {
  const roots = polynomialRoots(p);
  expect(roots).toHaveLength(expected.length);
  for (const e of expected) {
    expect(roots.some((r) => close(r, e, tol))).toBe(true);
  }
}

describe("polynomialRoots", () => {
  it("handles constants and linear polynomials", () => {
    expect(polynomialRoots(new Polynomial([3]))).toEqual([]);
    expectRoots(new Polynomial([2, 1]), [new Complex(-2)]);
  });

  it("solves quadratics with real and complex roots", () => {
    expectRoots(new Polynomial([6, -5, 1]), [new Complex(2), new Complex(3)]);
    expectRoots(new Polynomial([5, 2, 1]), [new Complex(-1, 2), new Complex(-1, -2)]);
  });

  it("extracts roots at the origin", () => {
    expectRoots(new Polynomial([0, 0, 1, 1]), [Complex.ZERO, Complex.ZERO, new Complex(-1)]);
  });

  it("finds roots of higher-degree polynomials", () => {
    const expected = [
      new Complex(-1),
      new Complex(-2),
      new Complex(-0.5, 3),
      new Complex(-0.5, -3),
      new Complex(4),
    ];
    expectRoots(Polynomial.fromRoots(expected), expected);
  });

  it("handles badly scaled circuit polynomials (3rd-order Butterworth, ωc = 1e4)", () => {
    const wc = 1e4;
    const p = new Polynomial([1, 2 / wc, 2 / wc ** 2, 1 / wc ** 3]);
    expectRoots(p, [
      new Complex(-wc),
      Complex.fromPolar(wc, (2 * Math.PI) / 3),
      Complex.fromPolar(wc, (-2 * Math.PI) / 3),
    ]);
  });

  it("returns exactly real roots for real factors", () => {
    polynomialRoots(Polynomial.fromRoots([-1, -10, -100])).forEach((r) => expect(r.im).toBe(0));
  });

  it("sorts roots by magnitude", () => {
    const roots = polynomialRoots(Polynomial.fromRoots([-100, -1, -10]));
    expect(roots.map((r) => Math.round(r.re))).toEqual([-1, -10, -100]);
  });

  it("finds a triple real pole (three buffered RC stages, #263)", () => {
    for (const r of [1e3, 1.5e3, 2e3, 3.3e3]) {
      const pole = new Complex(-1 / (r * 1e-6));
      expectRoots(Polynomial.fromRoots([pole, pole, pole]), [pole, pole, pole], 1e-10);
    }
  });

  it("finds repeated complex pairs and high multiplicities (#159)", () => {
    const p = new Complex(-4444.444, 4444.444);
    expectRoots(Polynomial.fromRoots([p, p, p.conj(), p.conj()]), [p, p, p.conj(), p.conj()], 1e-9);
    const five = polynomialRoots(Polynomial.fromRoots([-1e3, -1e3, -1e3, -1e3, -1e3]));
    five.forEach((r) => expect(r.re).toBeCloseTo(-1e3, 6));
    const pair = polynomialRoots(Polynomial.fromRoots([-1e3, -1e3]));
    pair.forEach((r) => expect(r.re).toBeCloseTo(-1e3, 9));
  });

  it("keeps distinct close roots apart, to their conditioning", () => {
    const roots = polynomialRoots(Polynomial.fromRoots([-1, -1 - 1e-6, -2]));
    expect(roots.map((r) => r.re)).toEqual([
      expect.closeTo(-1, 8),
      expect.closeTo(-1 - 1e-6, 8),
      expect.closeTo(-2, 12),
    ]);
  });

  it("keeps roots apart that the rounding floor alone would merge (#279)", () => {
    const roots = polynomialRoots(Polynomial.fromRoots([-1, -1 - 1.6e-7, -2]));
    expect(roots.map((r) => r.re)).toEqual([
      expect.closeTo(-1, 8),
      expect.closeTo(-1 - 1.6e-7, 8),
      expect.closeTo(-2, 12),
    ]);
    const pair = [-3, -3 * (1 + 1e-7)].map((r) => new Complex(r));
    expectRoots(Polynomial.fromRoots(pair), pair, 1e-9);
  });

  it("keeps a simple root apart from a nearby double one (#279)", () => {
    const expected = [-554.2486, -554.2486, -554.2642, -10, -1e4].map((r) => new Complex(r));
    const roots = polynomialRoots(Polynomial.fromRoots(expected));
    expect(roots.filter((r) => close(r, new Complex(-554.2486), 1e-6))).toHaveLength(2);
    expectRoots(Polynomial.fromRoots(expected), expected, 1e-6);
  });

  it("does not merge a distant simple root into a multiple one", () => {
    for (const [multiple, simple] of [
      [-1e6, -1],
      [-1, -1e6],
      [-1e9, -1],
    ] as const) {
      const expected = [multiple, multiple, multiple, simple].map((r) => new Complex(r));
      expectRoots(Polynomial.fromRoots(expected), expected, 1e-12);
    }
    const six = polynomialRoots(Polynomial.fromRoots([-1e6, -1e6, -1e6, -1e6, -1e6, -1, -10]));
    expect(six.map((r) => r.re)).toEqual(
      [-1, -10, ...Array<number>(5).fill(-1e6)].map((r) => expect.closeTo(r, 6)),
    );
  });

  it("returns near-multiple roots it cannot merge instead of failing", () => {
    for (const gap of [1e-3, 3e-4]) {
      const expected = [-1, -1, -1 - gap, -1 - gap].map((r) => new Complex(r));
      expectRoots(Polynomial.fromRoots(expected), expected, 1e-3);
    }
    const near = [-1, -1, -1.0001, -5].map((r) => new Complex(r));
    expectRoots(Polynomial.fromRoots(near), near, 1e-5);
  });

  it("rejects the zero polynomial", () => {
    expect(() => polynomialRoots(Polynomial.zero())).toThrow();
  });
});
