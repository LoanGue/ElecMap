import { ElecMapError } from "../core/errors";
import { Complex } from "./complex";

/** Dense real matrix stored as an array of rows. */
export type RealMatrix = number[][];
/** Dense complex matrix stored as an array of rows. */
export type ComplexMatrix = Complex[][];

function checkSquare(rows: number, cols: (number | undefined)[]): void {
  for (const c of cols) {
    if (c !== rows) {
      throw new ElecMapError("DIMENSION_MISMATCH", `Matrix must be square (${rows} rows)`);
    }
  }
}

/** Power of two nearest to `1 / m` (from below), so that scaling by it is exact. */
function inversePowerOfTwo(m: number): number {
  if (!(m > 0) || !Number.isFinite(m)) return 1;
  return 2 ** -Math.min(1000, Math.max(-1000, Math.floor(Math.log2(m))));
}

/**
 * Row and column equilibration of a square matrix: factors `r` and `c`, all powers of
 * two, such that every row and every column of `diag(r)·A·diag(c)` has its largest entry
 * in [0.5, 2). Pivots can then be compared with one threshold, whatever the units of each
 * equation (a 1 pΩ resistor and a 1 GΩ leak in the same circuit). `max` is the largest
 * scaled entry (0 for a zero matrix).
 */
function equilibrate(n: number, abs: (i: number, j: number) => number) {
  const row = new Float64Array(n);
  const col = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let j = 0; j < n; j++) m = Math.max(m, abs(i, j));
    row[i] = inversePowerOfTwo(m);
  }
  let max = 0;
  for (let j = 0; j < n; j++) {
    let m = 0;
    for (let i = 0; i < n; i++) m = Math.max(m, abs(i, j) * (row[i] as number));
    col[j] = inversePowerOfTwo(m);
    max = Math.max(max, m * (col[j] as number));
  }
  return { row, col, max };
}

/**
 * LU factorisation `P·A = L·U` of a dense real matrix with partial pivoting.
 * Rows and columns are first equilibrated (scaled by powers of two), so the
 * singularity test does not depend on the units of each equation.
 * Factor once, then call {@link RealLU.solve} for as many right-hand sides as
 * needed (e.g. at every time step of a transient analysis).
 */
export class RealLU {
  private readonly lu: Float64Array[];
  private readonly perm: Int32Array;
  private readonly rowScale: Float64Array;
  private readonly colScale: Float64Array;
  /** Size of the system. */
  readonly n: number;

  /**
   * @param matrix square matrix (not modified)
   * @param tolerance pivots whose magnitude is below `tolerance` times the largest entry of
   *   the equilibrated matrix are treated as zero (0: only exact zeros)
   * @throws {@link ElecMapError} `SINGULAR_MATRIX`
   */
  constructor(matrix: RealMatrix, tolerance = 1e-13) {
    const n = matrix.length;
    checkSquare(
      n,
      matrix.map((r) => r.length),
    );
    this.n = n;
    const { row, col, max } = equilibrate(n, (i, j) =>
      Math.abs((matrix[i] as number[])[j] as number),
    );
    this.rowScale = row;
    this.colScale = col;
    this.lu = matrix.map((r, i) =>
      Float64Array.from(r, (v, j) => v * (row[i] as number) * (col[j] as number)),
    );
    this.perm = Int32Array.from({ length: n }, (_, i) => i);
    const limit = tolerance * max;

    for (let k = 0; k < n; k++) {
      let p = k;
      let best = Math.abs((this.lu[k] as Float64Array)[k] as number);
      for (let i = k + 1; i < n; i++) {
        const v = Math.abs((this.lu[i] as Float64Array)[k] as number);
        if (v > best) {
          best = v;
          p = i;
        }
      }
      if (best <= limit || best === 0) {
        throw new ElecMapError("SINGULAR_MATRIX", "Matrix is singular", { column: k, size: n });
      }
      if (p !== k) {
        [this.lu[k], this.lu[p]] = [this.lu[p] as Float64Array, this.lu[k] as Float64Array];
        [this.perm[k], this.perm[p]] = [this.perm[p] as number, this.perm[k] as number];
      }
      const rowK = this.lu[k] as Float64Array;
      const pivot = rowK[k] as number;
      for (let i = k + 1; i < n; i++) {
        const rowI = this.lu[i] as Float64Array;
        const f = (rowI[k] as number) / pivot;
        rowI[k] = f;
        if (f === 0) continue;
        for (let j = k + 1; j < n; j++) rowI[j] = (rowI[j] as number) - f * (rowK[j] as number);
      }
    }
  }

  /** Solves `A·x = b`. */
  solve(b: readonly number[]): number[] {
    const n = this.n;
    if (b.length !== n) {
      throw new ElecMapError("DIMENSION_MISMATCH", `Right-hand side must have ${n} entries`);
    }
    const x = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      const row = this.lu[i] as Float64Array;
      const p = this.perm[i] as number;
      let s = (b[p] as number) * (this.rowScale[p] as number);
      for (let j = 0; j < i; j++) s -= (row[j] as number) * (x[j] as number);
      x[i] = s;
    }
    for (let i = n - 1; i >= 0; i--) {
      const row = this.lu[i] as Float64Array;
      let s = x[i] as number;
      for (let j = i + 1; j < n; j++) s -= (row[j] as number) * (x[j] as number);
      x[i] = s / (row[i] as number);
    }
    return x.map((v, j) => v * (this.colScale[j] as number));
  }
}

/**
 * LU factorisation of a dense complex matrix, equilibrated, with partial pivoting.
 * See {@link RealLU}.
 */
export class ComplexLU {
  private readonly lu: Complex[][];
  private readonly perm: number[];
  private readonly rowScale: Float64Array;
  private readonly colScale: Float64Array;
  private sign = 1;
  /** Size of the system. */
  readonly n: number;

  /** @throws {@link ElecMapError} `SINGULAR_MATRIX` */
  constructor(matrix: ComplexMatrix, tolerance = 1e-13) {
    const n = matrix.length;
    checkSquare(
      n,
      matrix.map((r) => r.length),
    );
    this.n = n;
    const { row, col, max } = equilibrate(n, (i, j) => {
      const v = (matrix[i] as Complex[])[j] as Complex;
      return Math.max(Math.abs(v.re), Math.abs(v.im));
    });
    this.rowScale = row;
    this.colScale = col;
    this.lu = matrix.map((r, i) =>
      r.map((v, j) => (v.isZero() ? v : v.mul((row[i] as number) * (col[j] as number)))),
    );
    this.perm = Array.from({ length: n }, (_, i) => i);
    const limit = tolerance * max;

    for (let k = 0; k < n; k++) {
      let p = k;
      let best = (this.lu[k] as Complex[])[k]?.abs() ?? 0;
      for (let i = k + 1; i < n; i++) {
        const v = (this.lu[i] as Complex[])[k]?.abs() ?? 0;
        if (v > best) {
          best = v;
          p = i;
        }
      }
      if (best <= limit || best === 0) {
        throw new ElecMapError("SINGULAR_MATRIX", "Matrix is singular", { column: k, size: n });
      }
      if (p !== k) {
        [this.lu[k], this.lu[p]] = [this.lu[p] as Complex[], this.lu[k] as Complex[]];
        [this.perm[k], this.perm[p]] = [this.perm[p] as number, this.perm[k] as number];
        this.sign = -this.sign;
      }
      const rowK = this.lu[k] as Complex[];
      const pivot = rowK[k] as Complex;
      for (let i = k + 1; i < n; i++) {
        const rowI = this.lu[i] as Complex[];
        const f = (rowI[k] as Complex).div(pivot);
        rowI[k] = f;
        if (f.isZero()) continue;
        for (let j = k + 1; j < n; j++)
          rowI[j] = (rowI[j] as Complex).sub(f.mul(rowK[j] as Complex));
      }
    }
  }

  /** Determinant of the factorised matrix (of `A` itself, scaling undone). */
  determinant(): Complex {
    let det = new Complex(this.sign);
    for (let i = 0; i < this.n; i++) {
      const unscale = (this.rowScale[i] as number) * (this.colScale[i] as number);
      det = det.mul(((this.lu[i] as Complex[])[i] as Complex).div(unscale));
    }
    return det;
  }

  /** Solves `A·x = b`. */
  solve(b: readonly (Complex | number)[]): Complex[] {
    const n = this.n;
    if (b.length !== n) {
      throw new ElecMapError("DIMENSION_MISMATCH", `Right-hand side must have ${n} entries`);
    }
    const x = new Array<Complex>(n);
    for (let i = 0; i < n; i++) {
      const row = this.lu[i] as Complex[];
      const p = this.perm[i] as number;
      let s = Complex.from(b[p] as Complex | number).mul(this.rowScale[p] as number);
      for (let j = 0; j < i; j++) s = s.sub((row[j] as Complex).mul(x[j] as Complex));
      x[i] = s;
    }
    for (let i = n - 1; i >= 0; i--) {
      const row = this.lu[i] as Complex[];
      let s = x[i] as Complex;
      for (let j = i + 1; j < n; j++) s = s.sub((row[j] as Complex).mul(x[j] as Complex));
      x[i] = s.div(row[i] as Complex);
    }
    return x.map((v, j) => v.mul(this.colScale[j] as number));
  }
}

/** Solves the real system `A·x = b` (one-shot convenience around {@link RealLU}). */
export function solveReal(matrix: RealMatrix, b: readonly number[]): number[] {
  return new RealLU(matrix).solve(b);
}

/** Solves the complex system `A·x = b` (one-shot convenience around {@link ComplexLU}). */
export function solveComplex(matrix: ComplexMatrix, b: readonly (Complex | number)[]): Complex[] {
  return new ComplexLU(matrix).solve(b);
}
