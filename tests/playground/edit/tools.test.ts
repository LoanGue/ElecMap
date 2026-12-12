import { describe, expect, it } from "vitest";
import { initialTools, setTool, toolStep } from "../../../docs/playground/edit/tools";
import type { ToolInput, ToolState } from "../../../docs/playground/edit/tools";
import { emptyDrawing } from "../../../docs/playground/model";
import type { Drawing, Part } from "../../../docs/playground/model";

const r = (id: string, x: number, y: number): Part => ({
  id,
  kind: "resistor",
  x,
  y,
  dir: "right",
  value: "1k",
});
/** A bare wire from (0, 0) to (20, 0) and R1 below it, pins (6, 10) and (10, 10). */
const start = (d: Partial<Drawing> = {}): ToolState =>
  initialTools({
    ...emptyDrawing(),
    parts: [r("R1", 6, 10)],
    wires: [{ x1: 0, y1: 0, x2: 20, y2: 0 }],
    ...d,
  });
const run = (s: ToolState, ...inputs: ToolInput[]) => {
  let state = s;
  const records: Drawing[] = [];
  const effects = [];
  for (const i of inputs) {
    const step = toolStep(state, i);
    state = step.state;
    if (step.record) records.push(step.record);
    effects.push(...step.effects);
  }
  return { state, records, effects };
};
const part = (s: ToolState, id: string) => s.drawing.parts.find((p) => p.id === id);
const R1 = { kind: "part", id: "R1" } as const;

describe("playground editor tools", () => {
  it("places a part on the nearest grid point, then hands back the select tool", () => {
    const s = setTool(start(), { kind: "place", part: "capacitor" });
    const { state, records } = run(s, { kind: "click", at: { x: 30.2, y: 9.8 } });
    expect(part(state, "C1")).toMatchObject({ x: 28, y: 10 });
    expect(state.selection).toEqual({ kind: "part", id: "C1" });
    expect(state.tool).toEqual({ kind: "select" });
    expect(records).toHaveLength(1);
    const kept = run(s, { kind: "click", at: { x: 30, y: 10 }, shift: true }).state;
    expect(kept.tool).toEqual({ kind: "place", part: "capacitor" });
  });

  it("adds a ground, and a label whose name opens for editing", () => {
    const g = run(setTool(start(), { kind: "ground" }), { kind: "click", at: { x: 3, y: 3 } });
    expect(g.state.drawing.grounds).toEqual([{ x: 3, y: 3 }]);
    const l = run(setTool(start(), { kind: "label" }), { kind: "click", at: { x: 2, y: 0 } });
    expect(l.state.drawing.labels).toEqual([{ x: 2, y: 0, name: "in" }]);
    expect(l.effects).toEqual([{ kind: "edit", owner: { kind: "label", index: 0 } }]);
  });

  it("draws a wire click by click and stops on a connection", () => {
    const s = setTool(start(), { kind: "wire" });
    const { state, records } = run(
      s,
      { kind: "click", at: { x: 6, y: 10 } },
      { kind: "click", at: { x: 6, y: 20 } },
      { kind: "click", at: { x: 10, y: 10 } },
    );
    expect(records).toHaveLength(2);
    expect(state.gesture).toBeUndefined();
    // The bare wire, the straight stroke down, the L back up to the other pin.
    expect(state.drawing.wires).toHaveLength(4);
  });

  it("selects and probes in the select tool; a name opens its field, a pin starts a wire", () => {
    const s = start();
    expect(run(s, { kind: "click", at: { x: 8, y: 10 }, hit: R1 }).effects).toEqual([
      { kind: "probe", selection: R1 },
    ]);
    const owner = { kind: "part", id: "R1", role: "value" } as const;
    const text = run(s, { kind: "click", at: { x: 8, y: 9 }, hit: { kind: "text", owner } });
    expect(text.effects).toEqual([{ kind: "edit", owner }]);
    expect(text.state.selection).toEqual(R1);
    const pin = { kind: "pin", part: "R1", pin: 0, at: { x: 6, y: 10 } } as const;
    const wire = run(s, { kind: "click", at: { x: 6, y: 10 }, hit: pin }).state;
    expect(wire.tool).toEqual({ kind: "wire" });
    expect(wire.gesture).toEqual({ kind: "wire", start: { x: 6, y: 10 }, temporary: false });
    expect(run(s, { kind: "click", at: { x: 50, y: 50 } }).state.selection).toBeUndefined();
  });

  it("drags a part onto a nearby wire and inserts it on release, in one undo step", () => {
    const from = { x: 8, y: 10 };
    const at = { x: 8.3, y: 0.8 };
    const { state, records, effects } = run(
      start(),
      { kind: "dragStart", from, at: from, hit: R1 },
      { kind: "drag", from, at: { x: 8, y: 5 } },
      { kind: "drag", from, at },
      { kind: "dragEnd", from, at },
    );
    expect(part(state, "R1")).toMatchObject({ x: 6, y: 0 });
    expect(state.drawing.wires).toEqual([
      { x1: 0, y1: 0, x2: 6, y2: 0 },
      { x1: 10, y1: 0, x2: 20, y2: 0 },
    ]);
    expect(records).toEqual([start().drawing]);
    expect(state.gesture).toBeUndefined();
    expect(effects).toEqual([]);
  });

  it("reports a part left shorted on a wire it could not cut (a ground between its pins)", () => {
    const grounded = { grounds: [{ x: 8, y: 0 }] };
    const placing = setTool(start(grounded), { kind: "place", part: "resistor" });
    const placed = run(placing, { kind: "click", at: { x: 8, y: 0 } });
    expect(part(placed.state, "R2")).toMatchObject({ x: 6, y: 0 });
    expect(placed.effects).toEqual([{ kind: "shorted", id: "R2" }]);
    const from = { x: 8, y: 10 };
    const dropped = run(
      start(grounded),
      { kind: "dragStart", from, at: from, hit: R1 },
      { kind: "dragEnd", from, at: { x: 8, y: 0 } },
    );
    expect(part(dropped.state, "R1")).toMatchObject({ x: 6, y: 0 });
    expect(dropped.effects).toEqual([{ kind: "shorted", id: "R1" }]);
    const free = run(setTool(start(), { kind: "place", part: "resistor" }), {
      kind: "click",
      at: { x: 8, y: 0 },
    });
    expect(free.effects).toEqual([]);
    const bridged = { wires: [{ x1: 6, y1: 10, x2: 10, y2: 10 }] };
    const moved = run(
      start(bridged),
      { kind: "dragStart", from, at: from, hit: R1 },
      { kind: "dragEnd", from, at: { x: 8, y: 20 } },
    );
    expect(moved.records).toHaveLength(1);
    expect(moved.effects).toEqual([]);
  });

  it("records nothing for a drag that ends where it began, and Escape puts a drag back", () => {
    const from = { x: 8, y: 10 };
    const back = run(
      start(),
      { kind: "dragStart", from, at: from, hit: R1 },
      { kind: "drag", from, at: { x: 8, y: 20 } },
      { kind: "dragEnd", from, at: { x: 8.2, y: 10.1 } },
    );
    expect(back.records).toEqual([]);
    const esc = run(
      start(),
      { kind: "dragStart", from, at: from, hit: R1 },
      { kind: "drag", from, at: { x: 8, y: 20 } },
      { kind: "key", key: "Escape" },
    );
    expect(part(esc.state, "R1")).toMatchObject({ x: 6, y: 10 });
    expect(esc.state.gesture).toBeUndefined();
  });

  it("keeps the cursor on the grid point under a dragged part", () => {
    const from = { x: 8, y: 10 };
    const moving = run(
      start(),
      { kind: "dragStart", from, at: from, hit: R1 },
      { kind: "drag", from, at: { x: 8.4, y: 19.6 } },
    );
    expect(moving.state.cursor).toEqual({ x: 8, y: 20 });
  });

  it("pulls a wire out of a pin", () => {
    const pin = { kind: "pin", part: "R1", pin: 1, at: { x: 10, y: 10 } } as const;
    const from = { x: 10, y: 10 };
    const { state, records } = run(
      start(),
      { kind: "dragStart", from, at: from, hit: pin },
      { kind: "drag", from, at: { x: 14, y: 12 } },
      { kind: "dragEnd", from, at: { x: 14, y: 12 } },
    );
    expect(records).toHaveLength(1);
    // From the pin (10, 10) across to x = 14, then down to (14, 12).
    expect(state.drawing.wires).toContainEqual({ x1: 10, y1: 10, x2: 14, y2: 10 });
    expect(state.drawing.wires).toContainEqual({ x1: 14, y1: 10, x2: 14, y2: 12 });
  });

  it("moves a ground with its wire, and a wire's free ends", () => {
    const d = { grounds: [{ x: 30, y: 0 }], wires: [{ x1: 20, y1: 0, x2: 30, y2: 0 }] };
    const from = { x: 30, y: 0 };
    const g = run(
      start(d),
      { kind: "dragStart", from, at: from, hit: { kind: "ground", index: 0 } },
      { kind: "dragEnd", from, at: { x: 30, y: 4 } },
    ).state;
    expect(g.drawing.grounds).toEqual([{ x: 30, y: 4 }]);
    const w = run(
      start(),
      {
        kind: "dragStart",
        from: { x: 5, y: 0 },
        at: { x: 5, y: 0 },
        hit: { kind: "wire", at: { x: 5, y: 0 } },
      },
      { kind: "dragEnd", from: { x: 5, y: 0 }, at: { x: 5, y: 3 } },
    ).state;
    expect(w.drawing.wires).toEqual([{ x1: 0, y1: 3, x2: 20, y2: 3 }]);
  });

  it("answers the keys: tools, turn, delete, undo, Escape", () => {
    const sel = { ...start(), selection: R1 };
    expect(run(sel, { kind: "key", key: "w" }).state.tool).toEqual({ kind: "wire" });
    expect(part(run(sel, { kind: "key", key: "r" }).state, "R1")?.dir).toBe("down");
    const placing = setTool(sel, { kind: "place", part: "resistor" });
    expect(run(placing, { kind: "key", key: "R" }).state.dir).toBe("down");
    const del = run(sel, { kind: "key", key: "Delete" });
    expect(del.state.drawing.parts).toEqual([]);
    expect(del.records).toHaveLength(1);
    expect(run(sel, { kind: "key", key: "z", ctrl: true }).effects).toEqual([{ kind: "undo" }]);
    expect(run(sel, { kind: "key", key: "Z", ctrl: true, shift: true }).effects).toEqual([
      { kind: "redo" },
    ]);
    const esc = run(placing, { kind: "key", key: "Escape" }, { kind: "key", key: "Escape" });
    expect(esc.state.tool).toEqual({ kind: "select" });
    expect(esc.state.selection).toBeUndefined();
  });

  it("opens a note with the text tool and follows the pointer", () => {
    const s = setTool(start(), { kind: "text" });
    expect(run(s, { kind: "click", at: { x: 4.4, y: 7.6 } }).effects).toEqual([
      { kind: "note", at: { x: 4, y: 8 } },
    ]);
    expect(run(s, { kind: "hover", at: { x: 1.6, y: 2.2 } }).state.cursor).toEqual({ x: 2, y: 2 });
  });
});
