import { Complex } from "../math/complex";
import { RealLU } from "../math/linear";
import type { MnaSystem, SourceValues } from "../mna/system";

/** Factor by which gmin is reduced for the second solve. */
const SHRINK = 1000;

/**
 * Nodes where a gmin solution of a singular linear DC system does not solve the
 * original equations `A·x = b`, i.e. where the system has no solution at all.
 *
 * Since `(A + gmin·I)·x = b` on the node rows, the residual of the original equations
 * at node `i` is exactly the current `gmin·x[i]` that its gmin conductance carries.
 * When the singular system is consistent (a node behind capacitors, an isolated
 * loop), that current is proportional to gmin and vanishes with it. When it is not
 * (current sources into a cut set with no DC path, an inconsistent controlled-source
 * loop), it tends to the part of the excitation that no element of the circuit can
 * carry, whatever gmin is. So the system is solved again with gmin / 1000: a node is
 * unbalanced when its gmin current does not shrink with gmin (it keeps over 10 % of
 * its size) and is not rounding noise (over 1e-9 of the largest source term, taken
 * before sources cancel in `b`, so that `0.3m − 0.1m − 0.2m` stays balanced). Rows are divided
 * by their largest coefficient, as in the LU equilibration, so that amperes and volts,
 * mS and pS rows compare.
 *
 * @param x the solution with `gmin`
 * @param b the right-hand side
 * @param values the source values `b` was built from
 */
export function unbalancedNodes(
  system: MnaSystem,
  gmin: number,
  x: readonly number[],
  b: readonly number[],
  values: SourceValues,
): string[] {
  const rowMax = system
    .dcMatrix(gmin)
    .map((row) => row.reduce((m, v) => Math.max(m, Math.abs(v)), 0) || 1);
  const scaled = (v: number, i: number) => Math.abs(v) / (rowMax[i] as number);
  const excitation = sourceTerms(system, values).reduce((m, v, i) => Math.max(m, scaled(v, i)), 0);
  const shrunk = gmin / SHRINK;
  const y = new RealLU(system.dcMatrix(shrunk), 0).solve(b);
  return system.circuit.nodes.filter((_, i) => {
    const kept = scaled(shrunk * (y[i] as number), i);
    return kept > 1e-9 * excitation && kept > 0.1 * scaled(gmin * (x[i] as number), i);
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
