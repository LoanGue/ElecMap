import { describe, expect, it } from "vitest";
import { overlay, toGrid, toolInput } from "../../../docs/playground/canvas/control";
import { createController } from "../../../docs/playground/canvas/controller";
import type { PointerInput } from "../../../docs/playground/canvas/gestures";
import { scene } from "../../../docs/playground/canvas/scene";
import { sceneText } from "../../../docs/playground/canvas/scene-text";
import { SpriteCache } from "../../../docs/playground/canvas/sprites";
import type { Effect } from "../../../docs/playground/edit/tools";
import { initialTools, setTool } from "../../../docs/playground/edit/tools";
import { emptyDrawing } from "../../../docs/playground/model";
import type { Drawing, Part } from "../../../docs/playground/model";

const sprites = new SpriteCache();
const bare = (): Drawing => ({ ...emptyDrawing(), wires: [{ x1: 0, y1: 0, x2: 20, y2: 0 }] });
const R1: Part = { id: "R1", kind: "resistor", x: 6, y: 10, dir: "right", value: "1k" };
const withR1 = (): Drawing => ({ ...bare(), parts: [R1] });

/** A controller on a bare wire (0,0)-(20,0) by default, identity camera: grid point (x, y) is screen (20x, 20y). */
function setup(start = bare()) {
  const effects: Effect[] = [];
  let changes = 0;
  const c = createController({
    drawing: start,
    render: (d, ov) => {
      const s = scene(d, { style: "iec", sprites, ...ov });
      const labelOf = (p: Part) => ({ name: p.id, value: p.value });
      return { scene: s, text: sceneText(d, s, { labelOf, measure: (t) => t.length * 7 }) };
    },
    changed: () => changes++,
    effect: (e) => effects.push(e),
  });
  const ev = (type: PointerInput["type"], x: number, y: number) => c.pointer({ type, x, y });
  const click = (x: number, y: number) => {
    ev("move", x, y);
    ev("down", x, y);
    ev("up", x, y);
  };
  return { c, ev, click, effects, changes: () => changes };
}

describe("playground canvas controller", () => {
  it("turns screen points into grid points through the camera", () => {
    expect(toGrid({ scale: 2, x: 10, y: 0 }, { x: 50, y: 80 })).toEqual({ x: 1, y: 2 });
    const hitAt = () => ({ kind: "part", id: "R1" }) as const;
    const cam = { scale: 1, x: 0, y: 0 };
    expect(
      toolInput({ kind: "dragStart", from: { x: 20, y: 40 }, at: { x: 30, y: 40 } }, cam, hitAt),
    ).toEqual({
      kind: "dragStart",
      from: { x: 1, y: 2 },
      at: { x: 1.5, y: 2 },
      hit: { kind: "part", id: "R1" },
    });
    expect(toolInput({ kind: "pan", dx: 1, dy: 0 }, cam, hitAt)).toBeUndefined();
  });

  it("shows the ghost of the tool in hand and the wire being drawn", () => {
    const placing = {
      ...setTool(initialTools(bare()), { kind: "place", part: "resistor" }),
      cursor: { x: 8, y: 10 },
    };
    expect(overlay(placing).ghost).toMatchObject({ kind: "part", part: { id: "R1", x: 6, y: 10 } });
    const ground = { ...setTool(initialTools(bare()), { kind: "ground" }), cursor: { x: 3, y: 3 } };
    expect(overlay(ground).ghost).toEqual({ kind: "ground", at: { x: 3, y: 3 } });
    const wiring = {
      ...initialTools(bare()),
      cursor: { x: 4, y: 3 },
      gesture: { kind: "wire", start: { x: 0, y: 0 }, temporary: false } as const,
    };
    expect(overlay(wiring).preview).toHaveLength(3);
  });

  it("places a part, drags it onto the wire, and undoes then redoes each step", () => {
    const { c, ev, click } = setup();
    c.setTool({ kind: "place", part: "resistor" });
    ev("move", 160, 200);
    expect(c.view().scene.ghost).toBeDefined();
    click(160, 200);
    expect(c.state().drawing.parts).toMatchObject([{ id: "R1", x: 6, y: 10 }]);
    ev("down", 160, 200);
    ev("move", 160, 120);
    ev("move", 162, 6);
    ev("up", 162, 6);
    expect(c.state().drawing.parts[0]).toMatchObject({ x: 6, y: 0 });
    expect(c.state().drawing.wires).toHaveLength(2);
    c.key({ key: "z", ctrl: true });
    expect(c.state().drawing.parts[0]).toMatchObject({ x: 6, y: 10 });
    c.key({ key: "z", ctrl: true });
    expect(c.state().drawing.parts).toEqual([]);
    expect(c.canUndo()).toBe(false);
    c.key({ key: "y", ctrl: true });
    expect(c.state().drawing.parts).toHaveLength(1);
  });

  it("hands probe effects to the page and keeps the camera's pans", () => {
    const { c, click, effects, changes } = setup();
    c.commit(withR1());
    click(160, 200);
    expect(effects).toEqual([{ kind: "probe", selection: { kind: "part", id: "R1" } }]);
    const before = changes();
    c.pointer({ type: "wheel", x: 100, y: 100, deltaY: -100 });
    expect(c.camera()).toEqual({ scale: 1, x: 0, y: 100 });
    expect(changes()).toBe(before + 1);
  });

  it("records outside changes once, and drops the redo steps on load", () => {
    const { c } = setup();
    const d = { ...bare(), grounds: [{ x: 0, y: 0 }] };
    c.commit(d);
    c.commit(d);
    expect(c.canUndo()).toBe(true);
    c.key({ key: "z", ctrl: true });
    expect(c.canUndo()).toBe(false);
    c.load(d);
    expect(c.canRedo()).toBe(false);
    expect(c.state().drawing).toBe(d);
  });

  it("makes a load one undo step, except over an empty page", () => {
    const { c } = setup(emptyDrawing());
    c.load(withR1());
    expect(c.canUndo()).toBe(false);
    const d = { ...bare(), grounds: [{ x: 0, y: 0 }] };
    c.load(d);
    c.key({ key: "z", ctrl: true });
    expect(c.state().drawing).toEqual(withR1());
    expect(c.canUndo()).toBe(false);
    c.key({ key: "y", ctrl: true });
    expect(c.state().drawing).toEqual(d);
  });

  it("keeps the way back past a drawing emptied by hand, and settles a drag before a load", () => {
    const { c, ev } = setup();
    c.commit(withR1());
    c.commit(emptyDrawing());
    c.load(bare());
    c.key({ key: "z", ctrl: true });
    expect(c.state().drawing).toEqual(emptyDrawing());
    c.key({ key: "z", ctrl: true });
    expect(c.state().drawing).toEqual(withR1());
    ev("move", 160, 200);
    ev("down", 160, 200);
    ev("move", 160, 300);
    ev("move", 160, 400);
    expect(c.state().drawing.parts[0]?.y).toBe(20);
    c.load(bare());
    expect(c.state().gesture).toBeUndefined();
    c.key({ key: "z", ctrl: true });
    expect(c.state().drawing).toEqual(withR1());
  });

  it("undoes a drag in progress back to the drawing it began on", () => {
    const { c, ev } = setup();
    c.commit(withR1());
    ev("move", 160, 200);
    ev("down", 160, 200);
    ev("move", 160, 300);
    c.key({ key: "z", ctrl: true });
    expect(c.state().drawing.parts).toEqual([]);
    c.key({ key: "y", ctrl: true });
    expect(c.state().drawing.parts[0]).toMatchObject({ x: 6, y: 10 });
  });

  it("pans with Space held, and keeps the placing tool with Shift", () => {
    const { c, ev, click } = setup();
    c.key({ key: " " });
    ev("down", 100, 100);
    ev("move", 140, 100);
    ev("up", 140, 100);
    c.keyUp({ key: " " });
    expect(c.camera()).toEqual({ scale: 1, x: 40, y: 0 });
    expect(c.state().drawing).toEqual(bare());
    c.setTool({ kind: "place", part: "resistor" });
    c.pointer({ type: "move", x: 160, y: 200 });
    c.pointer({ type: "down", x: 160, y: 200, shiftKey: true });
    c.pointer({ type: "up", x: 160, y: 200, shiftKey: true });
    expect(c.state().tool).toEqual({ kind: "place", part: "resistor" });
    click(400, 200);
    expect(c.state().drawing.parts).toHaveLength(2);
    expect(c.state().tool).toEqual({ kind: "select" });
  });

  it("settles a drag before an outside commit, and repaints only on a change", () => {
    const { c, ev, changes } = setup();
    const r1 = withR1();
    c.commit(r1);
    ev("move", 160, 200);
    ev("down", 160, 200);
    ev("move", 160, 300);
    c.commit({ ...r1, grounds: [{ x: 0, y: 0 }] });
    expect(c.state().gesture).toBeUndefined();
    c.key({ key: "z", ctrl: true });
    expect(c.state().drawing).toEqual(r1);
    const n = changes();
    c.key({ key: "Shift", shift: true });
    expect(changes()).toBe(n);
  });

  it("rebuilds the scene on refresh only", () => {
    let renders = 0;
    let changes = 0;
    const c = createController({
      drawing: bare(),
      render: (d) => (renders++, { scene: scene(d, { style: "iec", sprites }), text: [] }),
      changed: () => changes++,
      effect: () => undefined,
    });
    c.view();
    c.view();
    expect(renders).toBe(1);
    c.refresh();
    c.view();
    expect([renders, changes]).toEqual([2, 1]);
  });
});
