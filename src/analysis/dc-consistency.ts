import { Complex } from "../math/complex";
import { PivotedQR } from "../math/qr";
import { modelOf } from "../mna/models";
import type { StampContext } from "../mna/models";
import type { MnaSystem, SourceValues } from "../mna/system";

/** Relative size below which a stamped sum is rounding of the terms it adds up. */
const CANCELLED = 8 * Number.EPSILON;

/**
 * Outcome of {@link singularDc}: the nodes whose currents cannot balance, or a solution.
 */
export type SingularDc = { nodes: string[] } | { x: number[] };

/**
 * Exact analysis of a singular linear DC system `A·x = b`: whether it has a solution
 * and, if it has, the one the gmin solution tends to as gmin → 0 (see {@link gminLimit}).
 *
 * Each block of {@link analyse} is tested on its own. When one has no solution, the
 * nodes returned are those the violated part of `b` (its projection on the left null
 * space) loads: the whole cut set, or the nodes of the loop, including a node whose
 * voltage controls a source in it.
 *
 * @param b the right-hand side
 * @param values the source values `b` was built from
 */
export function singularDc(
  system: MnaSystem,
  b: readonly number[],
  values: SourceValues,
): SingularDc {
  const parts = analyse(system, b, values);
  const loaded = new Set<number>();
  for (const { index, left, t } of parts) {
    if (t === undefined) continue;
    const p = index.map((_, i) =>
      left.reduce((s, q, k) => s + (t[k] as number) * (q[i] as number), 0),
    );
    const node = (i: number) => (index[i] as number) < system.nodeCount;
    const largest = Math.max(...p.filter((_, i) => node(i)).map(Math.abs));
    p.forEach((v, i) => node(i) && Math.abs(v) > 1e-8 * largest && loaded.add(index[i] as number));
  }
  if (loaded.size > 0) return { nodes: system.circuit.nodes.filter((_, i) => loaded.has(i)) };
  const x = new Array<number>(system.size).fill(0);
  for (const block of parts) {
    gminLimit(block, system.nodeCount).forEach((v, i) => (x[block.index[i] as number] = v));
  }
  return { x };
}

/**
 * The solution `x0 = x + Z·w` of one block that the gmin solution tends to as gmin → 0,
 * `Z` spanning the right null space. Expanding `(A + gmin·D)·x(gmin) = b` (`D` selects
 * the node rows) in powers of gmin shows that `A·x0 = b` and that the current `D·x0` the
 * gmin conductances would leak is one the circuit can carry: `Nᵀ·D·x0 = 0` for the left
 * null vectors `N`. A floating island thus settles where its gmin currents sum to zero;
 * blocks are solved apart, so islands of very different resistances do not mix. When
 * `Nᵀ·D·Z` is singular the limit does not exist (the gmin solution grows as 1/gmin), and
 * the basic solution of that small system is taken: `x0` still solves `A·x0 = b`.
 */
function gminLimit({ index, qr, col, x, left }: Block, nodeCount: number): number[] {
  const right = qr.rightNullSpace().map((z) => z.map((v, j) => v * (col[j] as number)));
  if (right.length === 0) return x;
  const leak = (q: readonly number[], v: readonly number[], f = (p: number) => p) =>
    q.reduce((s, a, i) => ((index[i] as number) < nodeCount ? s + f(a * (v[i] as number)) : s), 0);
  // An entry that cancels to rounding is zero: no limit along that direction.
  const M = left.map((q) =>
    right.map((z) => {
      const m = leak(q, z);
      return Math.abs(m) <= 16 * x.length * Number.EPSILON * leak(q, z, Math.abs) ? 0 : m;
    }),
  );
  const c = columnScales(M);
  const w = new PivotedQR(M.map((r) => r.map((v, j) => v * (c[j] as number))))
    .solve(left.map((q) => -leak(q, x)))
    .map((v, j) => v * (c[j] as number));
  return x.map((v, i) => right.reduce((s, z, l) => s + (w[l] as number) * (z[i] as number), v));
}

/** Analysis of one block of `A·x = b`; `t` is set only when the block has no solution. */
interface Block {
  /** Unknowns (and equations) of the block. */
  index: number[];
  /** Its QR, on columns scaled by `col`. */
  qr: PivotedQR;
  col: number[];
  /** Basic solution of the block. */
  x: number[];
  /** Left null vectors of the block. */
  left: number[][];
  /** `qᵀ·r` for each left null vector, when it exceeds the rounding bound. */
  t: number[] | undefined;
}

/**
 * Splits `A·x = b` into the blocks of unknowns its non-zero entries connect (a floating
 * island, the rest of the circuit…) and factorises each by a rank-revealing QR, rows then
 * columns scaled to 1 and rows sorted. That QR is backward stable row by row, not accurate: one
 * step of iterative refinement makes its basic solution `x` accurate on the regular part.
 *
 * The left null vectors `q` (`qᵀ·A = 0`) are the combinations of equations whose
 * left-hand sides cancel: a cut set with no DC path to ground, an inconsistent
 * controlled-source loop. The block has a solution exactly when `qᵀ·b = 0` for each of
 * them, tested on the residual `r = b − A·x`. Its entry `i` is the rounding of the `k[i]`
 * terms row `i` adds up (its stamps and source terms), of magnitudes `m[i]` (the source
 * terms and the `|A[i][j]·x[j]|`): `b` is inconsistent when `qᵀ·r` exceeds
 * `4·ε·|q|ᵀ·(k·m)`, a bound that only depends on the rows `q` combines. Entries of `A`
 * whose stamped terms cancel to rounding (`0.3 − 0.1 − 0.2` in three controlled-source
 * gains) are zeroed first.
 */
function analyse(system: MnaSystem, b: readonly number[], values: SourceValues): Block[] {
  const stamps = stampMagnitudes(system);
  const sources = sourceTerms(system, values);
  const A = withoutCancellations(system.dcMatrix(), stamps.magnitudes);
  return blocks(A).map((index) => {
    const sub = (M: readonly (readonly number[])[]) =>
      index.map((i) => index.map((j) => (M[i] as number[])[j] as number));
    const a = sub(A);
    const rhs = index.map((i) => b[i] as number);
    const row = columnScales(transpose(a));
    const col = columnScales(a.map((r, i) => r.map((v) => v * (row[i] as number))));
    const qr = new PivotedQR(
      a.map((r, i) => r.map((v, j) => v * (row[i] as number) * (col[j] as number))),
    );
    const solve = (y: readonly number[]) =>
      qr.solve(y.map((v, i) => v * (row[i] as number))).map((v, j) => v * (col[j] as number));
    const residual = (x: readonly number[]) => rhs.map((v, i) => v - dot(a[i] as number[], x));
    const x0 = solve(rhs);
    const x = solve(residual(x0)).map((d, j) => d + (x0[j] as number));
    const r = residual(x);
    const magnitudes = sub(stamps.magnitudes);
    const error = index.map(
      (g, i) =>
        ((stamps.count[g] as number) + (sources.count[g] as number)) *
        ((sources.size[g] as number) + dot(magnitudes[i] as number[], x.map(Math.abs))),
    );
    const left = echelon(qr.leftNullSpace().map((q) => q.map((v, i) => v * (row[i] as number))));
    const t = left.map((q) => dot(q, r));
    const bound = left.map((q) => 4 * Number.EPSILON * dot(q.map(Math.abs), error));
    const consistent = Math.hypot(...t) <= Math.hypot(...bound);
    return { index, qr, col, x, left, t: consistent ? undefined : t };
  });
}

/** Sets of unknowns connected by the non-zero entries of `A`, each in increasing order. */
function blocks(A: readonly (readonly number[])[]): number[][] {
  const parent = A.map((_, i) => i);
  const root = (i: number): number =>
    parent[i] === i ? i : (parent[i] = root(parent[i] as number));
  A.forEach((row, i) => row.forEach((v, j) => v !== 0 && (parent[root(i)] = root(j))));
  const sets = new Map<number, number[]>();
  A.forEach((_, i) => sets.set(root(i), [...(sets.get(root(i)) ?? []), i]));
  return [...sets.values()];
}

function transpose(A: readonly (readonly number[])[]): number[][] {
  return (A[0] ?? []).map((_, j) => A.map((r) => r[j] as number));
}

/**
 * Reduced echelon basis of the span of `vectors`, each scaled to unit length: every
 * pivot entry is zero in the other vectors, so a block holding several islands gets
 * one vector per island instead of rounding-level mixtures of them.
 */
function echelon(vectors: readonly (readonly number[])[]): number[][] {
  const rows = vectors.map((v) => [...v]);
  for (let s = 0; s < rows.length; s++) {
    let [pr, pc] = [s, 0];
    for (let r = s; r < rows.length; r++) {
      (rows[r] as number[]).forEach((v, c) => {
        if (Math.abs(v) > Math.abs((rows[pr] as number[])[pc] as number)) [pr, pc] = [r, c];
      });
    }
    [rows[s], rows[pr]] = [rows[pr] as number[], rows[s] as number[]];
    const pivot = rows[s] as number[];
    const d = pivot[pc] as number;
    if (d === 0) break;
    pivot.forEach((v, c) => (pivot[c] = v / d));
    rows.forEach((row, r) => {
      const f = row[pc] as number;
      if (r !== s && f !== 0)
        row.forEach((v, c) => (row[c] = c === pc ? 0 : v - f * (pivot[c] as number)));
    });
  }
  return rows.map((row) => row.map((v) => v / Math.hypot(...row)));
}

function dot(u: readonly number[], v: readonly number[]): number {
  return u.reduce((s, a, i) => s + a * (v[i] as number), 0);
}

/** Power-of-two factors bringing the largest entry of each column into [0.5, 1). */
function columnScales(A: readonly (readonly number[])[]): number[] {
  return A.map((_, j) => {
    const m = A.reduce((s, r) => Math.max(s, Math.abs(r[j] as number)), 0);
    return m > 0 ? 2 ** -Math.min(1000, Math.max(-1000, Math.floor(Math.log2(m)) + 1)) : 1;
  });
}

/** Zeroes the entries whose stamped terms cancel up to rounding (`0.3 − 0.1 − 0.2`). */
function withoutCancellations(A: number[][], magnitudes: number[][]): number[][] {
  return A.map((r, i) =>
    r.map((a, j) =>
      Math.abs(a) <= CANCELLED * ((magnitudes[i] as number[])[j] as number) ? 0 : a,
    ),
  );
}

/** Sum, per entry of `G`, of the magnitudes of every term stamped into it, and their count per row. */
function stampMagnitudes(system: MnaSystem): { magnitudes: number[][]; count: number[] } {
  const m = Array.from({ length: system.size }, () => new Array<number>(system.size).fill(0));
  const count = new Array<number>(system.size).fill(0);
  const ctx: StampContext = {
    node: (name) => system.node(name),
    branch: (id) => system.branch(id),
    addG: (r, c, v) => {
      if (r < 0 || c < 0) return;
      (m[r] as number[])[c] = ((m[r] as number[])[c] as number) + Math.abs(v);
      count[r] = (count[r] as number) + 1;
    },
    addC: () => undefined,
    component: (id) => system.circuit.component(id),
  };
  for (const c of system.circuit.components) modelOf(c).stamp(c, ctx);
  return { magnitudes: m, count };
}

/** Sum, per row, of the magnitudes of the sources' contributions to the right-hand side, and their count. */
function sourceTerms(system: MnaSystem, values: SourceValues): { size: number[]; count: number[] } {
  const size = new Array<number>(system.size).fill(0);
  const count = new Array<number>(system.size).fill(0);
  for (const c of system.circuit.components) {
    if (Complex.from(values(c)).isZero()) continue;
    system
      .rhs((d) => (d === c ? values(d) : 0))
      .forEach((v, i) => {
        if (v.isZero()) return;
        size[i] = (size[i] as number) + v.abs();
        count[i] = (count[i] as number) + 1;
      });
  }
  return { size, count };
}
