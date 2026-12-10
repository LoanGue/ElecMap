/**
 * Whether a drawing imported from netlist text is faithful to it. The drawing
 * may rename nodes (`1` becomes `n1`), but some details are lost (a separate
 * MOSFET bulk is tied to the source): the guard names the parts that changed.
 */
import type { ComponentJSON, ElecMap } from "../../src";

/** Node terminals of a component, in order (controls included). */
function terminals(c: ComponentJSON): string[] {
  const nodes = "nodes" in c ? c.nodes : [];
  return "control" in c ? [...nodes, ...c.control] : [...nodes];
}

/** Ids a component refers to (controlling source, coupled inductors). */
function references(c: ComponentJSON): string {
  if ("controlSource" in c) return c.controlSource.toUpperCase();
  if ("inductors" in c) return c.inductors.map((id) => id.toUpperCase()).join(",");
  return "";
}

/**
 * A node correspondence from one circuit to another, built part by part: a
 * bijection that maps ground to ground and nothing else to ground.
 */
function correspondence(source: ElecMap, drawn: ElecMap) {
  const forward = new Map<string, string>();
  const backward = new Map<string, string>();
  /** Adds the pairs `a[i] → b[i]` if they all agree with the ones so far. */
  return (a: string[], b: string[]): boolean => {
    const f = new Map(forward);
    const g = new Map(backward);
    for (const [i, x] of a.entries()) {
      const y = b[i] as string;
      const gx = source.circuit.isGround(x);
      if (gx || drawn.circuit.isGround(y)) {
        if (gx && drawn.circuit.isGround(y)) continue;
        return false;
      }
      if ((f.get(x) ?? y) !== y || (g.get(y) ?? x) !== x) return false;
      f.set(x, y);
      g.set(y, x);
    }
    for (const [x, y] of f) forward.set(x, y);
    for (const [y, x] of g) backward.set(y, x);
    return true;
  };
}

/**
 * Ids of the parts of `source` that `drawn` does not reproduce, in source
 * order, then the parts only `drawn` has. Empty when the drawing is faithful.
 *
 * Both circuits must hold the same ids (case-insensitive) with the same types
 * and references, and each part's terminals must match under one node
 * correspondence. That correspondence grows part by part, so of two parts that
 * disagree, the later one is reported.
 */
export function unfaithfulParts(source: ElecMap, drawn: ElecMap): string[] {
  const match = correspondence(source, drawn);
  const others = new Map(drawn.components().map((c) => [c.id.toUpperCase(), c]));
  const differ: string[] = [];
  for (const c of source.components()) {
    const d = others.get(c.id.toUpperCase());
    others.delete(c.id.toUpperCase());
    const a = terminals(c);
    const same =
      d !== undefined &&
      d.type === c.type &&
      references(d) === references(c) &&
      terminals(d).length === a.length &&
      match(a, terminals(d));
    if (!same) differ.push(c.id);
  }
  return [...differ, ...[...others.values()].map((c) => c.id)];
}
