/**
 * Tools of the canvas editor as a state machine: what a click, a drag or a
 * key does with the tool in hand. The controller feeds it pointer intents
 * already in grid units, with what lies under the pointer (`Hit`), and gets
 * back the next state and the side effects it must carry out (probe a node,
 * open an in-place field, undo).
 *
 * Pure: no DOM, the drawing is never modified in place. A finished change
 * comes with `record`, the drawing before it, for the undo history; a drag is
 * recorded once, when it ends.
 */
import type { Orientation } from "../../../src";
import { TURN } from "../model";
import type { Drawing, Kind, Pt, Selection } from "../model";
import type { Hit } from "../canvas/hit";
import type { TextOwner } from "../canvas/scene-text";
import { drag, dragEnd, dragStart } from "./tool-drag";
import { addGround, addLabel, place, remove, rotate } from "./operations";
import { addWire, connectable } from "./wiring";

export type Gesture =
  /** An item dragged; `from` is the drawing when the drag began. */
  | { kind: "move"; target: Selection; from: Drawing }
  /** A wire being drawn from `start`: by the wire tool, or pulled out of a pin (`temporary`). */
  | { kind: "wire"; start: Pt; temporary: boolean };

export type Tool =
  | { kind: "select" }
  | { kind: "wire" }
  | { kind: "place"; part: Kind }
  | { kind: "ground" }
  | { kind: "label" }
  | { kind: "text" };

export interface ToolState {
  drawing: Drawing;
  tool: Tool;
  /** Orientation of the next placed part. */
  dir: Orientation;
  selection?: Selection;
  gesture?: Gesture;
  /** Grid point under the pointer, for the ghost and the wire preview. */
  cursor?: Pt;
}

/** A pointer intent in grid units (not rounded); `hit` is what lies under `at`, or under `from` for a drag start. */
export type ToolInput =
  | { kind: "hover"; at: Pt }
  | { kind: "click"; at: Pt; hit?: Hit; shift?: boolean }
  | { kind: "dragStart"; from: Pt; at: Pt; hit?: Hit }
  | { kind: "drag" | "dragEnd"; from: Pt; at: Pt }
  | { kind: "cancel" }
  | { kind: "key"; key: string; ctrl?: boolean; shift?: boolean; alt?: boolean };

export type Effect =
  /** A click on a wire or a part: highlight its node or its currents. */
  | { kind: "probe"; selection: Selection }
  /** Open the in-place field on a name, a value or a label. */
  | { kind: "edit"; owner: TextOwner }
  /** Open an empty note field at a grid point. */
  | { kind: "note"; at: Pt }
  | { kind: "undo" }
  | { kind: "redo" };

export interface Step {
  state: ToolState;
  /** The drawing before a finished change: push it on the undo history. */
  record?: Drawing;
  effects: Effect[];
}

export const initialTools = (drawing: Drawing): ToolState => ({
  drawing,
  tool: { kind: "select" },
  dir: "right",
});

const grid = (p: Pt): Pt => ({ x: Math.round(p.x), y: Math.round(p.y) });
const same = (a: Pt, b: Pt): boolean => a.x === b.x && a.y === b.y;

/** The state with a new drawing, `record` set when it changed. */
function edited(s: ToolState, drawing: Drawing, patch: Partial<ToolState> = {}): Step {
  const state = { ...s, ...patch, drawing };
  return drawing === s.drawing ? { state, effects: [] } : { state, record: s.drawing, effects: [] };
}

/** The tool after one use: shift keeps a placing tool in hand. */
const after = (s: ToolState, shift?: boolean): Tool => (shift ? s.tool : { kind: "select" });

const without = (s: ToolState, keys: ("gesture" | "selection")[]): ToolState => {
  const { gesture, selection, ...rest } = s;
  const out: ToolState = rest;
  if (gesture && !keys.includes("gesture")) out.gesture = gesture;
  if (selection && !keys.includes("selection")) out.selection = selection;
  return out;
};

/** Hands over a tool: drops the gesture in progress. */
export function setTool(s: ToolState, tool: Tool): ToolState {
  return { ...without(s, ["gesture"]), tool };
}

function click(s: ToolState, at: Pt, hit: Hit | undefined, shift?: boolean): Step {
  const g = grid(at);
  const t = s.tool;
  if (t.kind === "place") {
    const d = place(s.drawing, t.part, g, s.dir);
    const id = d.parts[d.parts.length - 1]?.id ?? "";
    return edited(s, d, { tool: after(s, shift), selection: { kind: "part", id } });
  }
  if (t.kind === "ground") {
    const d = addGround(s.drawing, g);
    const index = d.grounds.findIndex((q) => same(q, g));
    return edited(s, d, { tool: after(s, shift), selection: { kind: "ground", index } });
  }
  if (t.kind === "label") {
    const d = addLabel(s.drawing, g);
    const index = d.labels.length - 1;
    const step = edited(s, d, { tool: { kind: "select" }, selection: { kind: "label", index } });
    return { ...step, effects: [{ kind: "edit", owner: { kind: "label", index } }] };
  }
  if (t.kind === "text")
    return { state: setTool(s, { kind: "select" }), effects: [{ kind: "note", at: g }] };
  if (t.kind === "wire") return wireClick(s, g);
  return selectClick(s, hit);
}

/** The wire tool: a click starts a stroke, the next ones bend it, a connection ends it. */
function wireClick(s: ToolState, g: Pt): Step {
  const open = s.gesture?.kind === "wire" ? s.gesture : undefined;
  if (!open)
    return { state: { ...s, gesture: { kind: "wire", start: g, temporary: false } }, effects: [] };
  const d = addWire(s.drawing, open.start, g);
  const ends = connectable(s.drawing, g) && !same(g, open.start);
  const base = without(s, ["gesture"]);
  return edited(base, d, ends ? {} : { gesture: { kind: "wire", start: g, temporary: false } });
}

/** The select tool: a name or value opens its field, a pin starts a wire, anything else is selected. */
function selectClick(s: ToolState, hit: Hit | undefined): Step {
  if (!hit) return { state: without(s, ["selection"]), effects: [] };
  if (hit.kind === "text") {
    const o = hit.owner;
    const selection: Selection =
      o.kind === "part" ? { kind: "part", id: o.id } : { kind: o.kind, index: o.index };
    return { state: { ...s, selection }, effects: [{ kind: "edit", owner: o }] };
  }
  if (hit.kind === "pin") {
    const gesture: Gesture = { kind: "wire", start: hit.at, temporary: false };
    return { state: { ...s, tool: { kind: "wire" }, gesture }, effects: [] };
  }
  const selection: Selection = hit;
  const probe = hit.kind === "wire" || hit.kind === "part";
  return { state: { ...s, selection }, effects: probe ? [{ kind: "probe", selection }] : [] };
}

/** R turns the selected part, or the part about to be placed. */
function turn(s: ToolState): Step {
  if (s.tool.kind === "place") return { state: { ...s, dir: TURN[s.dir] }, effects: [] };
  const sel = s.selection;
  if (sel?.kind !== "part") return { state: s, effects: [] };
  return edited(s, rotate(s.drawing, sel.id));
}

const KEY_TOOLS: Record<string, Tool> = {
  v: { kind: "select" },
  w: { kind: "wire" },
  g: { kind: "ground" },
  n: { kind: "label" },
  t: { kind: "text" },
};

function key(s: ToolState, k: string, ctrl?: boolean, shift?: boolean, alt?: boolean): Step {
  const lower = k.toLowerCase();
  if (ctrl && lower === "z") return { state: s, effects: [{ kind: shift ? "redo" : "undo" }] };
  if (ctrl && lower === "y") return { state: s, effects: [{ kind: "redo" }] };
  if (ctrl || alt) return { state: s, effects: [] };
  if (lower === "escape") return escape(s);
  if (lower === "delete" || lower === "backspace") {
    if (!s.selection) return { state: s, effects: [] };
    return edited(without(s, ["selection"]), remove(s.drawing, s.selection));
  }
  if (lower === "r") return turn(s);
  const tool = KEY_TOOLS[lower];
  return { state: tool ? setTool(s, tool) : s, effects: [] };
}

/** Escape: the gesture first, then the tool, then the selection. */
function escape(s: ToolState): Step {
  if (s.gesture) return cancel(s);
  if (s.tool.kind !== "select") return { state: setTool(s, { kind: "select" }), effects: [] };
  return { state: without(s, ["selection"]), effects: [] };
}

/** Drops the gesture; a drag in progress puts the drawing back as it was. */
function cancel(s: ToolState): Step {
  const g = s.gesture;
  const drawing = g?.kind === "move" ? g.from : s.drawing;
  return { state: { ...without(s, ["gesture"]), drawing }, effects: [] };
}

/** One step of the tool state machine. */
export function toolStep(s: ToolState, input: ToolInput): Step {
  switch (input.kind) {
    case "hover":
      return { state: { ...s, cursor: grid(input.at) }, effects: [] };
    case "click":
      return click(s, input.at, input.hit, input.shift);
    case "dragStart":
      return { state: dragStart(s, input.from, input.hit), effects: [] };
    case "drag":
      return { state: drag(s, input.from, input.at), effects: [] };
    case "dragEnd":
      return dragEnd(s, input.from, input.at);
    case "cancel":
      return cancel(s);
    case "key":
      return key(s, input.key, input.ctrl, input.shift, input.alt);
  }
}
