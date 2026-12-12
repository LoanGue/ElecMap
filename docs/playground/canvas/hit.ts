/**
 * Hit testing of the canvas editor: what lies under the pointer, in priority
 * order text, label, pin, ground, wire, placeholder of an empty name or value,
 * part body. Works in world pixels on the geometry already computed for
 * painting (scene and text items), with a tolerance fixed in screen pixels:
 * `tolPx / scale` in world pixels, so a wire is as easy to catch at any zoom.
 * Pure, no DOM.
 */
import { bodyOf } from "../edit/moves";
import { pinsOf } from "../model";
import type { Drawing, Pt, Selection } from "../model";
import type { Scene } from "./scene";
import type { Box, TextItem, TextOwner } from "./scene-text";
import { CELL } from "./sprites";

export type PointerKind = "mouse" | "touch";

/** Tolerance in CSS pixels: a finger covers more than a cursor tip. */
export const TOLERANCE: Record<PointerKind, number> = { mouse: 8, touch: 18 };

/** What is under the pointer. Points (`at`) are in grid units. */
export type Hit =
  /** A part's name or value, or a label's name: an edit target. */
  | { kind: "text"; owner: TextOwner }
  /** A label's connection point. */
  | { kind: "label"; index: number }
  /** Pin `pin` (netlist order) of part `part`, at grid point `at`. */
  | { kind: "pin"; part: string; pin: number; at: Pt }
  | { kind: "ground"; index: number }
  /** A wire, `at` the point of it nearest the pointer. */
  | { kind: "wire"; at: Pt }
  | { kind: "part"; id: string };

export interface HitInput {
  drawing: Drawing;
  /** Scene of `drawing` (canvas/scene.ts). */
  scene: Scene;
  /** Text items of that scene (canvas/scene-text.ts). */
  text: readonly TextItem[];
}

/** Selection a hit gives in the select tool: a text or a pin selects its owner. */
export function selectionOf(h: Hit): Selection {
  if (h.kind === "text")
    return h.owner.kind === "part"
      ? { kind: "part", id: h.owner.id }
      : h.owner.kind === "label"
        ? { kind: "label", index: h.owner.index }
        : { kind: "note", index: h.owner.index };
  if (h.kind === "pin") return { kind: "part", id: h.part };
  return h;
}

const inside = (p: Pt, b: Box, pad = 0): boolean =>
  p.x >= b.x - pad && p.x <= b.x + b.width + pad && p.y >= b.y - pad && p.y <= b.y + b.height + pad;

/** Last item matching `ok`: the one painted on top. */
function last<T>(items: readonly T[], ok: (t: T) => boolean): T | undefined {
  for (let i = items.length - 1; i >= 0; i--) if (ok(items[i] as T)) return items[i];
  return undefined;
}

/** Nearest item within `tol` of `p`, by `dist`; the first one wins a tie. */
function nearest<T>(items: readonly T[], dist: (t: T) => number, tol: number): T | undefined {
  let best: T | undefined;
  let min = tol;
  for (const t of items) {
    const v = dist(t);
    if (v <= min && (best === undefined || v < min)) [best, min] = [t, v];
  }
  return best;
}

/** Point of segment `w` nearest `p`, world pixels. */
function project(p: Pt, w: Scene["wires"][number]): Pt {
  const vx = w.x2 - w.x1;
  const vy = w.y2 - w.y1;
  const len = vx * vx + vy * vy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - w.x1) * vx + (p.y - w.y1) * vy) / len));
  return { x: w.x1 + t * vx, y: w.y1 + t * vy };
}

const gap = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Ground symbol box around its connection point. */
const groundBox = (g: Pt): Box => ({
  x: g.x - 0.8 * CELL,
  y: g.y - 0.3 * CELL,
  width: 1.6 * CELL,
  height: 2.1 * CELL,
});

/** Box of a part's body points (moves.ts `bodyOf`), half a cell around each, world pixels. */
function bodyBox(p: Drawing["parts"][number]): Box {
  const pts = bodyOf(p);
  const xs = pts.map((q) => q.x);
  const ys = pts.map((q) => q.y);
  const x = (Math.min(...xs) - 0.5) * CELL;
  const y = (Math.min(...ys) - 0.5) * CELL;
  return {
    x,
    y,
    width: (Math.max(...xs) + 0.5) * CELL - x,
    height: (Math.max(...ys) + 0.5) * CELL - y,
  };
}

/**
 * What lies under world point `at` (pixels) at camera scale `scale`, or
 * `undefined`. Text, ground and body boxes are hit as drawn (bodies padded by
 * the tolerance); pins, label points and wires within the pointer tolerance.
 * Among overlapping texts and bodies the last painted wins.
 */
export function hitTest(
  input: HitInput,
  at: Pt,
  scale: number,
  pointer: PointerKind = "mouse",
): Hit | undefined {
  const { drawing: d, scene: s } = input;
  const tol = TOLERANCE[pointer] / scale;
  const text = last(input.text, (t) => !t.placeholder && inside(at, t.box));
  if (text) return { kind: "text", owner: text.owner };
  const label = nearest(s.labels, (l) => gap(at, l), tol);
  if (label) return { kind: "label", index: label.index };
  const pins = d.parts.flatMap((p) => pinsOf(p).map((q, pin) => ({ part: p.id, pin, at: q })));
  const pin = nearest(pins, (q) => gap(at, { x: q.at.x * CELL, y: q.at.y * CELL }), tol);
  if (pin) return { kind: "pin", ...pin };
  const ground = last(s.grounds, (g) => inside(at, groundBox(g)));
  if (ground) return { kind: "ground", index: ground.index };
  const wire = nearest(s.wires, (w) => gap(at, project(at, w)), tol);
  if (wire) {
    const q = project(at, wire);
    return { kind: "wire", at: { x: q.x / CELL, y: q.y / CELL } };
  }
  // Invisible: it must not take a click meant for anything drawn.
  const empty = last(input.text, (t) => t.placeholder === true && inside(at, t.box));
  if (empty) return { kind: "text", owner: empty.owner };
  const part = last(d.parts, (p) => inside(at, bodyBox(p), tol));
  return part && { kind: "part", id: part.id };
}
