import { describe, expect, it } from "vitest";
import { ElecMapError } from "../../src/core/errors";
import { PivotedQR } from "../../src/math/qr";

const mul = (A: number[][], x: number[]) =>
  A.map((r) => r.reduce((s, a, j) => s + a * (x[j] as number), 0));
const leftMul = (y: number[], A: number[][]) =>
  y.map((_, j) => A.reduce((s, r, i) => s + (y[i] as number) * (r[j] as number), 0));
const dot = (u: number[], v: number[]) => u.reduce((s, a, i) => s + a * (v[i] as number), 0);
const maxAbs = (v: number[]) => Math.max(0, ...v.map(Math.abs));

describe("PivotedQR", () => {
  it("solves a full-rank system that requires pivoting", () => {
    const A = [
      [0, 2, 1],
      [1, 1, 1],
      [2, 1, 3],
    ];
    const qr = new PivotedQR(A);
    expect(qr.rank).toBe(3);
    expect(qr.leftNullSpace()).toEqual([]);
    expect(qr.rightNullSpace()).toEqual([]);
    qr.solve([7, 6, 13]).forEach((v, i) => expect(v).toBeCloseTo(i + 1, 12));
  });

  it("reveals the rank and both null spaces of a singular matrix", () => {
    const A = [
      [1, 1, 0, 0],
      [1, 1, 0, 0],
      [0, 0, 2, 2],
      [0, 0, 1, 1],
    ];
    const qr = new PivotedQR(A);
    expect(qr.rank).toBe(2);
    const left = qr.leftNullSpace();
    expect(left).toHaveLength(2);
    for (const q of left) expect(maxAbs(leftMul(q, A))).toBeLessThan(1e-15);
    expect(dot(left[0] as number[], left[0] as number[])).toBeCloseTo(1, 14);
    expect(dot(left[0] as number[], left[1] as number[])).toBeCloseTo(0, 14);
    const right = qr.rightNullSpace();
    expect(right).toHaveLength(2);
    for (const z of right) {
      expect(maxAbs(z)).toBeGreaterThan(0.5);
      expect(maxAbs(mul(A, z))).toBeLessThan(1e-15);
    }
  });

  it("solves a consistent singular system and projects an inconsistent one", () => {
    const A = [
      [1, -1],
      [1, -1],
    ];
    const qr = new PivotedQR(A);
    expect(qr.rank).toBe(1);
    expect(mul(A, qr.solve([2, 2])).map((v) => +v.toFixed(12))).toEqual([2, 2]);
    // [3, 1] has a part [1, -1] outside the range: the solution is for [2, 2].
    expect(mul(A, qr.solve([3, 1])).map((v) => +v.toFixed(12))).toEqual([2, 2]);
    expect(Math.abs(qr.applyQt([3, 1])[1] as number)).toBeCloseTo(Math.SQRT2, 12);
  });

  it("treats a zero matrix as rank 0", () => {
    const qr = new PivotedQR([
      [0, 0],
      [0, 0],
    ]);
    expect(qr.rank).toBe(0);
    expect(qr.leftNullSpace()).toEqual([
      [1, 0],
      [0, 1],
    ]);
    expect(qr.solve([1, 2])).toEqual([0, 0]);
  });

  it("keeps the relative accuracy of rows many decades smaller than the others", () => {
    // Cut set of three nodes joined by 1 kΩ and 1e15 Ω, columns scaled to 1: the left null
    // vector is (1, 1, 1) although the last row is 1e12 times smaller than the first.
    const g = 1e-3;
    const h = 1e-15;
    const A = [
      [g, -g, 0],
      [-g, g + h, -h],
      [0, -h, h],
    ].map((r) => r.map((a, j) => a / ([g, g, h][j] as number)));
    const [q] = new PivotedQR(A).leftNullSpace();
    expect(q).toBeDefined();
    const [m, k, n] = q as [number, number, number];
    expect(k / m).toBeCloseTo(1, 12);
    expect(n / m).toBeCloseTo(1, 12);
  });

  it("rejects non-square matrices and vectors of the wrong size", () => {
    expect(() => new PivotedQR([[1, 2]])).toThrow(ElecMapError);
    expect(() => new PivotedQR([[1]]).solve([1, 2])).toThrow(ElecMapError);
  });
});
