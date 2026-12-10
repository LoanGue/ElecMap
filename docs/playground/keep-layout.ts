/**
 * Value-only edits of the netlist text keep the hand layout: when the old and
 * the new text lay out the same way, the drawing on screen only takes the new
 * values and directives instead of being redrawn from scratch.
 */
import type { Drawing } from "./model";

/** Everything of an automatic layout but the values and directives, as comparable text. */
function shape(d: Drawing): string {
  const sorted = (items: string[]) => [...items].sort().join(";");
  return [
    sorted(d.parts.map((p) => `${p.id}:${p.kind}@${p.x},${p.y},${p.dir}`)),
    sorted(d.wires.map((w) => `${w.x1},${w.y1}-${w.x2},${w.y2}`)),
    sorted(d.grounds.map((g) => `${g.x},${g.y}`)),
    sorted(d.labels.map((l) => `${l.name}@${l.x},${l.y}`)),
  ].join("|");
}

const sameIds = (a: Drawing, b: Drawing): boolean => {
  const ids = (d: Drawing) => d.parts.map((p) => p.id.toUpperCase()).sort();
  return ids(a).join(",") === ids(b).join(",");
};

/**
 * The current drawing with the values and directives of `after`, when the edit
 * from `before` to `after` changed nothing else; `undefined` otherwise.
 *
 * `before` and `after` are the automatic layouts (`fromCircuit`) of the old and
 * the new text. They match when their parts (ids, kinds, positions,
 * orientations), wires, grounds and labels are the same. `current` must hold
 * the same part ids; its positions, wires, names, notes and junctions stay.
 */
export function keepLayout(current: Drawing, before: Drawing, after: Drawing): Drawing | undefined {
  if (shape(before) !== shape(after) || !sameIds(current, after)) return undefined;
  const value = new Map(after.parts.map((p) => [p.id.toUpperCase(), p.value]));
  return {
    ...current,
    parts: current.parts.map((p) => ({ ...p, value: value.get(p.id.toUpperCase()) ?? p.value })),
    directives: after.directives,
  };
}
