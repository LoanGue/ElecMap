/**
 * The steps of the canvas editor's controller (controller.ts), as plain
 * functions: what a gesture intent does to the camera, the tool input it
 * becomes in grid units, the overlays the scene shows for the tool in hand,
 * and how a tool step meets the undo history.
 */
import type { Drawing, Pt } from "../model";
import { ghost } from "../edit/operations";
import type { Effect, Step, ToolInput, ToolState } from "../edit/tools";
import type { History } from "../edit/history";
import { corner } from "../edit/wiring";
import { panBy, toWorld, zoomAt } from "./camera";
import type { Camera } from "./camera";
import type { Intent } from "./gestures";
import type { Hit } from "./hit";
import type { SceneOptions } from "./scene";
import { CELL } from "./sprites";

/** What the scene draws over the drawing for the tool in hand. */
export type Overlay = Pick<SceneOptions, "ghost" | "preview" | "selection">;

/** Grid point (not rounded) under a screen point. */
export function toGrid(cam: Camera, screen: Pt): Pt {
  const w = toWorld(cam, screen);
  return { x: w.x / CELL, y: w.y / CELL };
}

/** The camera after a pan or a zoom, or undefined for any other intent. */
export function moveCamera(cam: Camera, i: Intent): Camera | undefined {
  if (i.kind === "pan") return panBy(cam, i.dx, i.dy);
  if (i.kind === "zoom") return zoomAt(cam, i.at, i.factor);
  return undefined;
}

/**
 * The tool input of a pointer intent, or undefined for those the tools
 * ignore (press, pan, zoom). `hitAt` says what lies under a screen point.
 */
export function toolInput(
  i: Intent,
  cam: Camera,
  hitAt: (screen: Pt) => Hit | undefined,
  shift = false,
): ToolInput | undefined {
  const g = (p: Pt) => toGrid(cam, p);
  const under = (p: Pt) => {
    const hit = hitAt(p);
    return hit ? { hit } : {};
  };
  switch (i.kind) {
    case "hover":
      return { kind: "hover", at: g(i.at) };
    case "click":
      return { kind: "click", at: g(i.at), ...under(i.at), shift };
    case "dragStart":
      return { kind: "dragStart", from: g(i.from), at: g(i.at), ...under(i.from) };
    case "drag":
    case "dragEnd":
      return { kind: i.kind, from: g(i.from), at: g(i.at) };
    case "cancel":
      return { kind: "cancel" };
    default:
      return undefined;
  }
}

/** The ghost under the pointer, the wire being drawn and the selection. */
export function overlay(s: ToolState): Overlay {
  const out: Overlay = s.selection ? { selection: s.selection } : {};
  const at = s.cursor;
  const g = s.gesture;
  if (g?.kind === "wire" && at) out.preview = [g.start, corner(s.drawing, g.start, at), at];
  else if (at && s.tool.kind === "place")
    out.ghost = { kind: "part", part: ghost(s.drawing, s.tool.part, at, s.dir) };
  else if (at && s.tool.kind === "ground") out.ghost = { kind: "ground", at };
  return out;
}

/** The drawing shown before the gesture in progress, for the undo history. */
const settled = (s: ToolState): Drawing =>
  s.gesture?.kind === "move" ? s.gesture.from : s.drawing;

/**
 * Takes a tool step into the history: its `record` is pushed, an undo or a
 * redo effect is carried out. Returns the state to keep and the effects left
 * for the page (probe, edit, note).
 */
export function applyStep(
  history: History<Drawing>,
  step: Step,
): { state: ToolState; effects: Effect[] } {
  if (step.record) history.push(step.record);
  let state = step.state;
  const effects: Effect[] = [];
  for (const e of step.effects) {
    if (e.kind !== "undo" && e.kind !== "redo") {
      effects.push(e);
      continue;
    }
    const current = settled(state);
    const back = e.kind === "undo" ? history.undo(current) : history.redo(current);
    if (back) state = { drawing: back, tool: state.tool, dir: state.dir };
  }
  return { state, effects };
}
