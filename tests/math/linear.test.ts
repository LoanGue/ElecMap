import { describe, expect, it } from "vitest";
import { Complex } from "../../src/math/complex";
import { ComplexLU, RealLU, solveComplex, solveReal } from "../../src/math/linear";
import { ElecMapError } from "../../src/core/errors";

describe("linear solvers", () => {
  it("solves a real system that requires pivoting", () => {
    const x = solveReal(
      [
        [0, 2, 1],
        [1, 1, 1],
        [2, 1, 3],
      ],
      [7, 6, 13],
    );
    expect(x[0]).toBeCloseTo(1);
    expect(x[1]).toBeCloseTo(2);
    expect(x[2]).toBeCloseTo(3);
  });

  it("reuses a factorisation for several right-hand sides", () => {
    const lu = new RealLU([
      [4, 1],
      [2, 3],
    ]);
    expect(lu.solve([5, 5]).map((v) => +v.toFixed(12))).toEqual([1, 1]);
    expect(lu.solve([1, 0]).map((v) => +v.toFixed(12))).toEqual([0.3, -0.2]);
  });

  it("detects singular matrices", () => {
    let error: unknown;
    try {
      solveReal(
        [
          [1, 2],
          [2, 4],
        ],
        [1, 2],
      );
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ElecMapError);
    expect((error as ElecMapError).code).toBe("SINGULAR_MATRIX");
  });

  it("rejects non-square matrices and wrong rhs sizes", () => {
    expect(() => new RealLU([[1, 2]])).toThrow(/square/);
    expect(() => new RealLU([[1]]).solve([1, 2])).toThrow(/entries/);
  });

  it("solves a complex system (RC divider at ω = 1/RC)", () => {
    // (1/R + jωC)·V = Vin/R with R = C = ω = 1  →  V = 1 / (1 + j)
    const v = solveComplex([[new Complex(1, 1)]], [1]);
    expect((v[0] as Complex).equals(new Complex(0.5, -0.5))).toBe(true);
  });

  it("solves a larger complex system", () => {
    const A = [
      [new Complex(2, 1), new Complex(0, -1)],
      [new Complex(1), new Complex(3, 2)],
    ];
    const expected = [new Complex(1, -1), new Complex(2, 0.5)];
    const b = A.map((row) =>
      row.reduce((acc, a, j) => acc.add(a.mul(expected[j] as Complex)), Complex.ZERO),
    );
    const x = new ComplexLU(A).solve(b);
    x.forEach((xi, i) => expect(xi.equals(expected[i] as Complex, 1e-12)).toBe(true));
  });

  it("detects singular complex matrices", () => {
    expect(() => new ComplexLU([[Complex.ZERO]])).toThrow(/singular/);
  });
});

describe("ComplexLU.determinant", () => {
  it("includes the permutation sign", () => {
    const lu = new ComplexLU([
      [new Complex(0), new Complex(2)],
      [new Complex(3), new Complex(0, 1)],
    ]);
    expect(lu.determinant().equals(new Complex(-6), 1e-15)).toBe(true);
  });
});

describe("pivoting on badly scaled matrices", () => {
  // MNA of `V1 in 0 1 / Rbus in a 10u / Rload a 0 1 / Rleak a b 1g / Rs b 0 1g`:
  // entries span 1e5 to 1e-9 S, yet the matrix is well conditioned row by row.
  const busbar = [
    [1e5, -1e5, 0, 1],
    [-1e5, 1e5 + 1 + 1e-9, -1e-9, 0],
    [0, -1e-9, 2e-9, 0],
    [1, 0, 0, 0],
  ];

  it("solves a real system whose small rows sit far below the largest entry", () => {
    const x = new RealLU(busbar).solve([0, 0, 0, 1]);
    expect(x[2]).toBeCloseTo(0.499995, 9);
  });

  it("solves a complex system with a 1 pΩ resistor next to a 1 F capacitor", () => {
    // `V1 in 0 AC 1 / R1 in out 1p / C1 out 0 1` at ω = 1 rad/s.
    const A = [
      [new Complex(1e12), new Complex(-1e12), new Complex(1)],
      [new Complex(-1e12), new Complex(1e12, 1e3), Complex.ZERO],
      [new Complex(1), Complex.ZERO, Complex.ZERO],
    ];
    const x = new ComplexLU(A).solve([0, 0, 1]);
    const expected = new Complex(1).div(new Complex(1, 1e-9));
    expect((x[1] as Complex).equals(expected, 1e-12)).toBe(true);
  });

  it("returns the determinant of the original matrix, not of the scaled one", () => {
    const lu = new ComplexLU([
      [new Complex(1e12), new Complex(3)],
      [new Complex(2e-6), new Complex(5e-9)],
    ]);
    const expected = 1e12 * 5e-9 - 3 * 2e-6;
    expect(lu.determinant().sub(expected).abs()).toBeLessThan(1e-12 * Math.abs(expected));
  });

  it("still rejects a matrix that is singular after scaling", () => {
    expect(
      () =>
        new RealLU([
          [1e12, 2e12],
          [1e-9, 2e-9],
        ]),
    ).toThrow(/singular/);
  });
});
