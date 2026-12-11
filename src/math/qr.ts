import { ElecMapError } from "../core/errors";
import type { RealMatrix } from "./linear";

/**
 * Householder QR factorisation with column pivoting, `A·P = Q·R`, of a dense real square
 * matrix. It reveals the numerical rank `r`: the remaining columns are below `tolerance`
 * times the largest column norm of `A`, so `R = [R11 R12; 0 ~0]` with `R11` (r×r)
 * upper triangular and non-singular. Columns `r…n−1` of `Q` span the left null space of
 * `A` (`yᵀ·A ≈ 0`), and `P·[−R11⁻¹·R12; I]` its right null space.
 *
 * Rows are sorted by decreasing magnitude first: with column pivoting, this makes the
 * factorisation backward stable row by row (Cox and Higham, 1998): the computed factors
 * are exact for a matrix whose rows each carry a perturbation small relative to that
 * row, so a row of 1e-15 S conductances is not swamped by rows of 1 S. The solution
 * itself is not accurate row by row; one step of iterative refinement makes it so.
 * Columns are not scaled: equilibrate them first if their units differ.
 */
export class PivotedQR {
  /** Size of the system. */
  readonly n: number;
  /** Numerical rank. */
  readonly rank: number;
  /** `R` on and above the diagonal, Householder vectors (without their leading 1) below. */
  private readonly qr: Float64Array[];
  /** Householder coefficients: `H_k = I − beta[k]·v·vᵀ`. */
  private readonly beta: Float64Array;
  /** Column `k` of `A·P` is column `perm[k]` of `A`. */
  private readonly perm: Int32Array;
  /** Row `i` of the factorised matrix is row `rows[i]` of `A`. */
  private readonly rows: Int32Array;

  /**
   * @param matrix square matrix (not modified)
   * @param tolerance relative threshold on the column norms (0: only exact zeros)
   */
  constructor(matrix: RealMatrix, tolerance = 1e-13) {
    const n = matrix.length;
    for (const row of matrix) {
      if (row.length !== n) {
        throw new ElecMapError("DIMENSION_MISMATCH", `Matrix must be square (${n} rows)`);
      }
    }
    this.n = n;
    const size = matrix.map((r) => r.reduce((m, v) => Math.max(m, Math.abs(v)), 0));
    this.rows = Int32Array.from({ length: n }, (_, i) => i).sort(
      (i, j) => (size[j] as number) - (size[i] as number),
    );
    const a = Array.from(this.rows, (i) => Float64Array.from(matrix[i] as number[]));
    this.qr = a;
    this.beta = new Float64Array(n);
    this.perm = Int32Array.from({ length: n }, (_, i) => i);
    // Squared column norms below the current row, downdated after each reflection and
    // recomputed once they have lost most of their value (cancellation).
    const squares = new Float64Array(n);
    for (const row of a)
      for (let j = 0; j < n; j++) squares[j] = (squares[j] as number) + (row[j] as number) ** 2;
    const exact = Float64Array.from(squares);
    const recompute = (j: number, from: number) => {
      let sum = 0;
      for (let i = from; i < n; i++) sum += ((a[i] as Float64Array)[j] as number) ** 2;
      squares[j] = exact[j] = sum;
    };
    const limit = tolerance * Math.sqrt(Math.max(0, ...squares));
    let k = 0;
    for (; k < n; k++) {
      let p = k;
      for (let j = k + 1; j < n; j++) if ((squares[j] as number) > (squares[p] as number)) p = j;
      const best = Math.sqrt(squares[p] as number);
      if (best <= limit || best === 0) break;
      if (p !== k) {
        for (const row of a) [row[k], row[p]] = [row[p] as number, row[k] as number];
        [this.perm[k], this.perm[p]] = [this.perm[p] as number, this.perm[k] as number];
        [squares[k], squares[p]] = [squares[p] as number, squares[k] as number];
        [exact[k], exact[p]] = [exact[p] as number, exact[k] as number];
      }
      this.reflect(k, best);
      const top = a[k] as Float64Array;
      for (let j = k + 1; j < n; j++) {
        squares[j] = (squares[j] as number) - (top[j] as number) ** 2;
        if ((squares[j] as number) <= 1e-4 * (exact[j] as number)) recompute(j, k + 1);
      }
    }
    this.rank = k;
  }

  /** Householder reflection zeroing column `k` below the diagonal; `norm` is its norm. */
  private reflect(k: number, norm: number): void {
    const a = this.qr;
    const n = this.n;
    const head = (a[k] as Float64Array)[k] as number;
    const alpha = head > 0 ? -norm : norm;
    const v0 = head - alpha;
    // v = [1, a[k+1..n−1][k] / v0], beta = −v0 / alpha.
    for (let i = k + 1; i < n; i++)
      (a[i] as Float64Array)[k] = ((a[i] as Float64Array)[k] as number) / v0;
    this.beta[k] = -v0 / alpha;
    (a[k] as Float64Array)[k] = alpha;
    // s = beta·(row k + Σ v_i·row i), then row i −= v_i·s, both row by row.
    const s = Float64Array.from(a[k] as Float64Array);
    for (let i = k + 1; i < n; i++) {
      const row = a[i] as Float64Array;
      const v = row[k] as number;
      for (let j = k + 1; j < n; j++) s[j] = (s[j] as number) + v * (row[j] as number);
    }
    const beta = this.beta[k] as number;
    for (let j = k + 1; j < n; j++) s[j] = (s[j] as number) * beta;
    const top = a[k] as Float64Array;
    for (let j = k + 1; j < n; j++) top[j] = (top[j] as number) - (s[j] as number);
    for (let i = k + 1; i < n; i++) {
      const row = a[i] as Float64Array;
      const v = row[k] as number;
      for (let j = k + 1; j < n; j++) row[j] = (row[j] as number) - v * (s[j] as number);
    }
  }

  /** Applies `H_k` to `y` in place. */
  private householder(k: number, y: number[]): void {
    let s = y[k] as number;
    for (let i = k + 1; i < this.n; i++)
      s += ((this.qr[i] as Float64Array)[k] as number) * (y[i] as number);
    s *= this.beta[k] as number;
    y[k] = (y[k] as number) - s;
    for (let i = k + 1; i < this.n; i++)
      y[i] = (y[i] as number) - s * ((this.qr[i] as Float64Array)[k] as number);
  }

  /** `Qᵀ·b`: its last `n − rank` entries are the components of `b` outside the range of `A`. */
  applyQt(b: readonly number[]): number[] {
    this.checkLength(b);
    const y = Array.from(this.rows, (i) => b[i] as number);
    for (let k = 0; k < this.rank; k++) this.householder(k, y);
    return y;
  }

  /** `Q·y`, in the row order of `A`. */
  applyQ(y: readonly number[]): number[] {
    this.checkLength(y);
    const x = [...y];
    for (let k = this.rank - 1; k >= 0; k--) this.householder(k, x);
    const out = new Array<number>(this.n);
    this.rows.forEach((i, k) => (out[i] = x[k] as number));
    return out;
  }

  /** Orthonormal basis of the left null space (`n − rank` vectors `q` with `qᵀ·A ≈ 0`). */
  leftNullSpace(): number[][] {
    return Array.from({ length: this.n - this.rank }, (_, j) =>
      this.applyQ(Array.from({ length: this.n }, (_, i) => (i === this.rank + j ? 1 : 0))),
    );
  }

  /** Basis of the right null space (`n − rank` vectors `z` with `A·z ≈ 0`). */
  rightNullSpace(): number[][] {
    return Array.from({ length: this.n - this.rank }, (_, j) => {
      const col = this.rank + j;
      const top = this.backSubstitute((i) => -((this.qr[i] as Float64Array)[col] as number));
      return this.unpermute(top, col);
    });
  }

  /**
   * Basic solution of `A·x = b`: exact when `b` is in the range of `A`, otherwise the
   * solution for its projection on that range. The `n − rank` pivoted-out unknowns are 0.
   */
  solve(b: readonly number[]): number[] {
    const c = this.applyQt(b);
    return this.unpermute(this.backSubstitute((i) => c[i] as number));
  }

  /** `R11⁻¹·rhs` for the first `rank` entries. */
  private backSubstitute(rhs: (i: number) => number): number[] {
    const x = new Array<number>(this.rank);
    for (let i = this.rank - 1; i >= 0; i--) {
      const row = this.qr[i] as Float64Array;
      let s = rhs(i);
      for (let j = i + 1; j < this.rank; j++) s -= (row[j] as number) * (x[j] as number);
      x[i] = s / (row[i] as number);
    }
    return x;
  }

  /** Undoes the column permutation; pivoted-out unknowns are 0 except `one` (set to 1). */
  private unpermute(top: readonly number[], one = -1): number[] {
    const x = new Array<number>(this.n).fill(0);
    top.forEach((v, k) => (x[this.perm[k] as number] = v));
    if (one >= 0) x[this.perm[one] as number] = 1;
    return x;
  }

  private checkLength(v: readonly number[]): void {
    if (v.length !== this.n) {
      throw new ElecMapError("DIMENSION_MISMATCH", `Vector must have ${this.n} entries`);
    }
  }
}
