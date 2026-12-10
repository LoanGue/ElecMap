/**
 * Controller of the canvas editor: a thin facade joining the pointer
 * gestures, the camera, the hit test, the tools and the undo history. The
 * page feeds it pointer and key events and paints `view()` when told; the
 * steps themselves live in control.ts and the tools in edit/tools.ts.
 *
 * No DOM: the scene and its texts come from `render`, so the controller runs
 * in Node as well as in the page.
 */
import type { Drawing, Pt } from "../model";
import { createHistory } from "../edit/history";
import { initialTools, setTool as handTool, toolStep } from "../edit/tools";
import type { Effect, Tool, ToolInput, ToolState } from "../edit/tools";
import { IDENTITY_CAMERA, toWorld } from "./camera";
import type { Camera } from "./camera";
import { applyStep, moveCamera, overlay, toolInput } from "./control";
import type { Overlay } from "./control";
import { createGestures } from "./gestures";
import type { Intent, PointerInput } from "./gestures";
import { hitTest } from "./hit";
import type { Hit, PointerKind } from "./hit";
import { createPinch, routeTouch } from "./pinch";
import type { Scene } from "./scene";
import type { TextItem } from "./scene-text";

export interface View {
  scene: Scene;
  text: TextItem[];
}

export interface ControllerOptions {
  drawing: Drawing;
  camera?: Camera;
  /** Scene and texts of a drawing with the tool's overlays. */
  render(drawing: Drawing, overlay: Overlay): View;
  /** Something shown changed: repaint on the next frame. */
  changed(): void;
  /** What the page carries out: probe a node, open an in-place field. */
  effect(e: Effect): void;
}

export interface KeyInput {
  key: string;
  ctrl?: boolean;
  shift?: boolean;
  alt?: boolean;
}

const isEmpty = (d: Drawing): boolean =>
  d.parts.length +
    d.wires.length +
    d.grounds.length +
    d.labels.length +
    d.notes.length +
    d.nodes.length ===
    0 && d.directives.trim() === "";

export function createController(o: ControllerOptions) {
  const history = createHistory<Drawing>();
  const gestures = createGestures();
  const route = routeTouch(gestures, createPinch());
  let state: ToolState = initialTools(o.drawing);
  let camera = o.camera ?? IDENTITY_CAMERA;
  let pointer: PointerKind = "mouse";
  let shift = false;
  let shown: { state: ToolState; view: View } | undefined;

  const view = (): View => {
    if (shown?.state !== state) shown = { state, view: o.render(state.drawing, overlay(state)) };
    return shown.view;
  };
  const hitAt = (screen: Pt): Hit | undefined =>
    hitTest({ drawing: state.drawing, ...view() }, toWorld(camera, screen), camera.scale, pointer);
  const run = (input: ToolInput) => {
    const out = applyStep(history, toolStep(state, input));
    const moved = out.state !== state;
    state = out.state;
    if (moved) o.changed();
    out.effects.forEach(o.effect);
  };
  const intent = (i: Intent) => {
    const cam = moveCamera(camera, i);
    if (cam) camera = cam;
    const input = cam ? undefined : toolInput(i, camera, hitAt, shift);
    if (input) run(input);
    else if (cam) o.changed();
  };

  return {
    /** A pointer or wheel event, as `gestures.ts` reads it. */
    pointer(input: PointerInput & { shiftKey?: boolean }) {
      pointer = input.pointerType === "touch" ? "touch" : "mouse";
      shift = input.shiftKey ?? false;
      route(input).forEach(intent);
    },
    /** A key pressed; Space only arms panning. */
    key(k: KeyInput) {
      if (k.key === " ") gestures.setSpace(true);
      else run({ kind: "key", ...k });
    },
    keyUp(k: KeyInput) {
      if (k.key === " ") gestures.setSpace(false);
    },
    setTool(tool: Tool) {
      state = handTool(state, tool);
      o.changed();
    },
    /** A change made outside the tools (in-place field, panel): one undo step; a drag in progress is dropped first. */
    commit(drawing: Drawing) {
      if (drawing === state.drawing) return;
      const settled = applyStep(history, toolStep(state, { kind: "cancel" })).state;
      history.push(settled.drawing);
      state = { ...settled, drawing };
      o.changed();
    },
    /**
     * A loaded drawing (example, link, netlist): one undo step back to the
     * drawing it replaces. Over an empty page with nothing to undo it leaves
     * no step, so the first load starts a clean history.
     */
    load(drawing: Drawing) {
      const settled = applyStep(history, toolStep(state, { kind: "cancel" })).state;
      if (history.canUndo || !isEmpty(settled.drawing)) history.push(settled.drawing);
      else history.clear();
      state = initialTools(drawing);
      o.changed();
    },
    /** Rebuilds the scene: new highlights, circuit values, style or fonts. */
    refresh() {
      shown = undefined;
      o.changed();
    },
    setCamera(cam: Camera) {
      camera = cam;
      o.changed();
    },
    camera: () => camera,
    state: () => state,
    view,
    canUndo: () => history.canUndo,
    canRedo: () => history.canRedo,
  };
}

export type Controller = ReturnType<typeof createController>;
