import { Complex } from "../math/complex";
import { RealLU } from "../math/linear";
import type { MnaSystem, SourceValues } from "../mna/system";

/** Leak conductances of the two consistency solves, relative to each node's own conductance. */
const LEAKS = [1e-9, 1e-12] as const;

/**
 * Nodes where a singular linear DC system `A·x = b` has no solution at all.
 *
 * Each node `i` gets a leak `ε·s[i]` to ground, where `s[i]` is the largest coefficient
 * of its row (its own conductance scale; `gmin` for a node with no conductance). Since
 * `(A + ε·S)·x = b` on the node rows, the residual of the original equations at node
 * `i` is exactly the leak current `ε·s[i]·x[i]`. When the singular system is consistent
 * (a node behind capacitors, an isolated loop), that current is proportional to ε and
 * vanishes with it. When it is not (current sources into a cut set with no DC path, an
 * inconsistent controlled-source loop), it tends to the part of the excitation that no
 * element of the circuit can carry, whatever ε is. So the system is solved with ε = 1e-9
 * and ε = 1e-12: a node is unbalanced when its leak current does not shrink with ε (it
 * keeps over 10 % of its size) and is not rounding noise: over 1e-9 of the leak current
 * driven through the same node by the magnitudes of every term of each row, taken
 * before they cancel: the source terms of `b` and the terms `A[i][j]·c[j]` of the finite
 * part `c` of the solution (so that `0.3m − 0.1m − 0.2m` stays balanced, whether the
 * currents come from independent or from controlled sources).
 *
 * The leak is relative so that the test is scale-free: an absolute gmin is not far below
 * a 1e-15 S path (1e15 Ω) and is lost to rounding next to a 1 mS one.
 *
 * @param gmin the conductance scale of nodes with no conductance of their own
 * @param b the right-hand side
 * @param values the source values `b` was built from
 */
export function unbalancedNodes(
  system: MnaSystem,
  gmin: number,
  b: readonly number[],
  values: SourceValues,
): string[] {
  const A = system.dcMatrix();
  const scale = A.map((row) => row.reduce((m, v) => Math.max(m, Math.abs(v)), 0) || gmin);
  const leak = (eps: number) =>
    new RealLU(
      A.map((row, i) =>
        row.map((a, j) => (i === j && i < system.nodeCount ? a + eps * (scale[i] as number) : a)),
      ),
      0,
    );
  const [e0, e1] = LEAKS;
  const x0 = leak(e0).solve(b);
  const shrunk = leak(e1);
  const x1 = shrunk.solve(b);
  // x(ε) ≈ n/ε + c: c is the part that stays finite, without the null-space part that
  // grows as 1/ε (and would mask an inconsistent circuit if it counted as rounding).
  const c = x0.map((v, i) => (e0 * v - e1 * (x1[i] as number)) / (e0 - e1));
  const terms = sourceTerms(system, values).map(
    (t, i) => t + (A[i] as number[]).reduce((m, a, j) => m + Math.abs(a * (c[j] as number)), 0),
  );
  const noise = shrunk.solve(terms).map(Math.abs);
  // Leak currents ε·s[i]·x[i]: s[i] cancels in each per-node comparison, ε does not.
  return system.circuit.nodes.filter((_, i) => {
    const kept = Math.abs(x1[i] as number);
    return kept > 1e-9 * (noise[i] as number) && e1 * kept > 0.1 * e0 * Math.abs(x0[i] as number);
  });
}

/** Sum, per row, of the magnitudes of every source's contribution to the right-hand side. */
function sourceTerms(system: MnaSystem, values: SourceValues): number[] {
  const terms = new Array<number>(system.size).fill(0);
  for (const c of system.circuit.components) {
    if (Complex.from(values(c)).isZero()) continue;
    system
      .rhs((d) => (d === c ? values(d) : 0))
      .forEach((v, i) => (terms[i] = (terms[i] as number) + v.abs()));
  }
  return terms;
}
