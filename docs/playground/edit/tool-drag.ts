/**
 * Drags of the canvas editor's select tool: an item dragged across the grid,
 * or a wire pulled out of a pin. The drawing is rebuilt at each step from the
 * one the drag started on, so the routes never pile up; a part shows where it
 * will land on a nearby wire (`snap`) and is set down there on release.
 *
 * Pure functions on grid units, called through `toolStep` (tools.ts).
 */
import { distance, pinsOf } from "../model";
import type { Drawing, Pt } from "../model";
import { selectionOf } from "../canvas/hit";
import type { Hit } from "../canvas/hit";
import { settle, snap } from "./drop";
import { shorted } from "./fitting";
import type { Landing } from "./drop";
import { move } from "./moves";
import type { Move } from "./moves";
import type { Effect, Gesture, Step, ToolState } from "./tools";
import { addWire } from "./wiring";

export const grid = (p: Pt): Pt => ({ x: Math.round(p.x), y: Math.round(p.y) });
export const same = (a: Pt, b: Pt): boolean => a.x === b.x && a.y === b.y;

/** The state without the gesture or the selection named. */
export function without(s: ToolState, keys: ("gesture" | "selection")[]): ToolState {
  const { gesture, selection, ...rest } = s;
  const out: ToolState = rest;
  if (gesture && !keys.includes("gesture")) out.gesture = gesture;
  if (selection && !keys.includes("selection")) out.selection = selection;
  return out;
}

/** Starts a drag in the select tool: a pin pulls a wire, an item moves. */
export function dragStart(s: ToolState, from: Pt, hit: Hit | undefined): ToolState {
  if (s.tool.kind !== "select" || !hit) return s;
  if (hit.kind === "pin")
    return { ...s, gesture: { kind: "wire", start: hit.at, temporary: true } };
  const target = selectionOf(hit);
  return { ...s, selection: target, gesture: { kind: "move", target, from: s.drawing } };
}

/** Where a dragged part lands: on a nearby wire, else on the nearest grid point. */
function partTarget(d: Drawing, id: string, from: Pt, at: Pt): Landing | Pt | undefined {
  const p = d.parts.find((q) => q.id === id);
  if (!p) return undefined;
  const exact = { x: p.x + at.x - from.x, y: p.y + at.y - from.y };
  return snap(d, id, exact) ?? grid(exact);
}

/** The wire picked at `at` and the moves of its ends that hold nothing (no pin, ground or label). */
function wireMoves(d: Drawing, at: Pt, dx: number, dy: number): Move[] {
  let best = -1;
  d.wires.forEach((w, i) => {
    if (best < 0 || distance(at, w) < distance(at, d.wires[best] as typeof w)) best = i;
  });
  const w = d.wires[best];
  if (!w) return [];
  const held = [...d.parts.flatMap(pinsOf), ...d.grounds, ...d.labels];
  return [
    { x: w.x1, y: w.y1 },
    { x: w.x2, y: w.y2 },
  ]
    .filter((p) => !held.some((q) => same(p, q)))
    .map((p): Move => [p, { x: p.x + dx, y: p.y + dy }]);
}

/** The drawing with the dragged item moved by the pointer from `from` to `at`. */
function moved(g: Extract<Gesture, { kind: "move" }>, from: Pt, at: Pt, final: boolean): Drawing {
  const d = g.from;
  const t = g.target;
  const dx = Math.round(at.x - from.x);
  const dy = Math.round(at.y - from.y);
  if (t.kind === "part") {
    const to = partTarget(d, t.id, from, at);
    if (!to) return d;
    if (!("dir" in to)) return move(d, { kind: "part", id: t.id, to });
    return final ? settle(d, t.id, to) : move(d, { kind: "part", id: t.id, ...to });
  }
  if (t.kind === "wire") return move(d, { kind: "ends", moves: wireMoves(d, t.at, dx, dy) });
  const list = t.kind === "note" ? d.notes : t.kind === "ground" ? d.grounds : d.labels;
  const old = list[t.index];
  if (!old) return d;
  return move(d, { kind: t.kind, index: t.index, to: { x: old.x + dx, y: old.y + dy } });
}

/** A `shorted` effect when the drop left the dragged part shorted on a wire, as it was not before. */
function shortedBy(g: Extract<Gesture, { kind: "move" }>, drawing: Drawing): Effect[] {
  const t = g.target;
  if (t.kind !== "part" || !shorted(drawing, t.id) || shorted(g.from, t.id)) return [];
  return [{ kind: "shorted", id: t.id }];
}

/** One drag step: the item follows the pointer; a pulled wire only moves the cursor. */
export function drag(s: ToolState, from: Pt, at: Pt): ToolState {
  const g = s.gesture;
  if (g?.kind !== "move") return { ...s, cursor: grid(at) };
  return { ...s, cursor: grid(at), drawing: moved(g, from, at, false) };
}

/** Ends a drag: the item is set down, a pulled wire is drawn; one undo step if anything changed. */
export function dragEnd(s: ToolState, from: Pt, at: Pt): Step {
  const g = s.gesture;
  const base = without(s, ["gesture"]);
  if (g?.kind === "move") {
    const drawing = moved(g, from, at, true);
    const changed = JSON.stringify(drawing) !== JSON.stringify(g.from);
    const state = { ...base, drawing: changed ? drawing : g.from };
    if (!changed) return { state, effects: [] };
    return { state, record: g.from, effects: shortedBy(g, drawing) };
  }
  if (g?.kind === "wire" && g.temporary) {
    const drawing = addWire(s.drawing, g.start, grid(at));
    const state = { ...base, drawing };
    return drawing === s.drawing
      ? { state, effects: [] }
      : { state, record: s.drawing, effects: [] };
  }
  return { state: s, effects: [] };
}
