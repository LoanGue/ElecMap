import { describe, expect, it } from "vitest";
import { hitTest, selectionOf, TOLERANCE } from "../../../docs/playground/canvas/hit";
import type { HitInput } from "../../../docs/playground/canvas/hit";
import { scene } from "../../../docs/playground/canvas/scene";
import { NAME_FONT, sceneText } from "../../../docs/playground/canvas/scene-text";
import type { TextItem } from "../../../docs/playground/canvas/scene-text";
import { SpriteCache } from "../../../docs/playground/canvas/sprites";
import { emptyDrawing } from "../../../docs/playground/model";
import type { Drawing, Part } from "../../../docs/playground/model";

const R1: Part = { id: "R1", kind: "resistor", x: 0, y: 0, dir: "right", value: "1k" };

/** Scene and text of `d`, 7 px per character, id as name. */
function input(more: Partial<Drawing>, extra: TextItem[] = []): HitInput {
  const drawing = { ...emptyDrawing(), ...more };
  const s = scene(drawing, { style: "iec", sprites: new SpriteCache() });
  const labelOf = (p: Part) => ({ name: p.id, value: p.value });
  const text = sceneText(drawing, s, { labelOf, measure: (t) => t.length * 7 });
  return { drawing, scene: s, text: [...text, ...extra] };
}

/** A text box of R1's name laid over `box`. */
const nameOver = (box: TextItem["box"]): TextItem => ({
  owner: { kind: "part", id: "R1", role: "name" },
  text: "R1",
  x: box.x,
  y: box.y + box.height,
  align: "start",
  font: NAME_FONT,
  hl: false,
  box,
});

// A horizontal wire from (100, 0) to (200, 0) in world pixels.
const wire = input({ wires: [{ x1: 5, y1: 0, x2: 10, y2: 0 }] });

describe("canvas hit testing", () => {
  it("keeps a constant screen tolerance at every zoom (mouse)", () => {
    for (const scale of [0.5, 1, 4]) {
      const near = hitTest(wire, { x: 150, y: 5 / scale }, scale);
      expect(near).toEqual({ kind: "wire", at: { x: 7.5, y: 0 } });
      expect(hitTest(wire, { x: 150, y: 15 / scale }, scale)).toBeUndefined();
    }
  });

  it("gives touch a wider tolerance than the mouse", () => {
    expect(TOLERANCE.touch).toBeGreaterThan(TOLERANCE.mouse);
    for (const scale of [0.5, 1, 4]) {
      const at = { x: 150, y: 15 / scale };
      expect(hitTest(wire, at, scale, "touch")).toEqual({ kind: "wire", at: { x: 7.5, y: 0 } });
      expect(hitTest(wire, { x: 150, y: 25 / scale }, scale, "touch")).toBeUndefined();
    }
  });

  it("reports the point of the wire nearest the pointer, clamped to its ends", () => {
    expect(hitTest(wire, { x: 133, y: -4 }, 1)).toEqual({ kind: "wire", at: { x: 6.65, y: 0 } });
    expect(hitTest(wire, { x: 204, y: 3 }, 1)).toEqual({ kind: "wire", at: { x: 10, y: 0 } });
  });

  it("reports names, values and label names as edit targets", () => {
    const d = input({ parts: [R1], labels: [{ x: 10, y: 5, name: "out" }] });
    // R1: name box 33..47 x -37..-22, value box 33..47 x 25..40; label tag 196..227 x 74..92.
    expect(hitTest(d, { x: 40, y: -30 }, 1)).toEqual({
      kind: "text",
      owner: { kind: "part", id: "R1", role: "name" },
    });
    expect(hitTest(d, { x: 40, y: 30 }, 1)).toEqual({
      kind: "text",
      owner: { kind: "part", id: "R1", role: "value" },
    });
    expect(hitTest(d, { x: 220, y: 80 }, 1)).toEqual({
      kind: "text",
      owner: { kind: "label", index: 0 },
    });
  });

  it("maps each hit onto the editor selection", () => {
    const name = { kind: "text", owner: { kind: "part", id: "R1", role: "name" } } as const;
    expect(selectionOf(name)).toEqual({ kind: "part", id: "R1" });
    const tag = { kind: "text", owner: { kind: "label", index: 2 } } as const;
    expect(selectionOf(tag)).toEqual({ kind: "label", index: 2 });
    const note = { kind: "text", owner: { kind: "note", index: 1 } } as const;
    expect(selectionOf(note)).toEqual({ kind: "note", index: 1 });
    const pin = { kind: "pin", part: "R1", pin: 1, at: { x: 4, y: 0 } } as const;
    expect(selectionOf(pin)).toEqual({ kind: "part", id: "R1" });
    expect(selectionOf({ kind: "wire", at: { x: 1, y: 2 } })).toEqual({
      kind: "wire",
      at: { x: 1, y: 2 },
    });
    expect(selectionOf({ kind: "ground", index: 0 })).toEqual({ kind: "ground", index: 0 });
  });

  it("puts a text over the body under it", () => {
    const d = input({ parts: [R1] }, [nameOver({ x: 30, y: -5, width: 20, height: 10 })]);
    expect(hitTest(d, { x: 40, y: 0 }, 1)).toMatchObject({ kind: "text" });
    expect(hitTest(d, { x: 60, y: 0 }, 1)).toEqual({ kind: "part", id: "R1" });
  });

  it("puts a text over a wire under it", () => {
    const d = input({ parts: [R1], wires: [{ x1: 5, y1: 0, x2: 10, y2: 0 }] }, [
      nameOver({ x: 140, y: -5, width: 20, height: 10 }),
    ]);
    expect(hitTest(d, { x: 150, y: 0 }, 1)).toMatchObject({ kind: "text" });
  });

  it("puts a label over the pin and the wire at its point", () => {
    const d = input({
      parts: [R1],
      wires: [{ x1: 4, y1: 0, x2: 10, y2: 0 }],
      labels: [{ x: 4, y: 0, name: "a" }],
    });
    expect(hitTest(d, { x: 82, y: 2 }, 1)).toEqual({ kind: "label", index: 0 });
    const mid = input({
      wires: [{ x1: 4, y1: 0, x2: 10, y2: 0 }],
      labels: [{ x: 7, y: 0, name: "a" }],
    });
    expect(hitTest(mid, { x: 145, y: 0 }, 1)).toEqual({ kind: "label", index: 0 });
  });

  it("puts a pin over the wire ending on it", () => {
    const d = input({ parts: [R1], wires: [{ x1: 4, y1: 0, x2: 10, y2: 0 }] });
    expect(hitTest(d, { x: 84, y: 3 }, 1)).toEqual({
      kind: "pin",
      part: "R1",
      pin: 1,
      at: { x: 4, y: 0 },
    });
    expect(hitTest(d, { x: 2, y: -3 }, 1)).toEqual({
      kind: "pin",
      part: "R1",
      pin: 0,
      at: { x: 0, y: 0 },
    });
  });

  it("puts a ground over the wire ending on it", () => {
    const d = input({ wires: [{ x1: 4, y1: 0, x2: 10, y2: 0 }], grounds: [{ x: 10, y: 0 }] });
    expect(hitTest(d, { x: 195, y: 2 }, 1)).toEqual({ kind: "ground", index: 0 });
    expect(hitTest(d, { x: 200, y: 30 }, 1)).toEqual({ kind: "ground", index: 0 });
    expect(hitTest(d, { x: 180, y: 2 }, 1)).toMatchObject({ kind: "wire" });
  });

  it("puts a wire over the body it crosses", () => {
    const d = input({ parts: [R1], wires: [{ x1: 2, y1: -3, x2: 2, y2: 3 }] });
    expect(hitTest(d, { x: 43, y: 4 }, 1)).toEqual({ kind: "wire", at: { x: 2, y: 0.2 } });
    expect(hitTest(d, { x: 60, y: 4 }, 1)).toEqual({ kind: "part", id: "R1" });
  });

  it("hits bodies from the moves.ts body points, the last painted part on top", () => {
    const opamp: Part = { id: "X1", kind: "opamp", x: 10, y: 0, dir: "right", value: "" };
    const d = input({ parts: [R1, opamp], wires: [] }, []);
    expect(hitTest(d, { x: 150, y: 30 }, 1)).toEqual({ kind: "part", id: "X1" });
    expect(hitTest(d, { x: 150, y: 60 }, 1)).toBeUndefined();
    // Two parts on the same cells: the second one is drawn last.
    const twin = input({ parts: [R1, { ...R1, id: "R2", value: "" }] });
    expect(hitTest(twin, { x: 60, y: 0 }, 1)).toEqual({ kind: "part", id: "R2" });
  });

  it("reaches an empty value through its placeholder, under anything drawn", () => {
    const D1: Part = { id: "D1", kind: "diode", x: 0, y: 0, dir: "right", value: "" };
    // The placeholder box spans x 16..64, y 25..40; a wire runs along y = 30 from x = 60.
    const d = input({ parts: [D1], wires: [{ x1: 3, y1: 1.5, x2: 6, y2: 1.5 }] });
    const value = { kind: "text", owner: { kind: "part", id: "D1", role: "value" } };
    expect(hitTest(d, { x: 30, y: 35 }, 1)).toEqual(value);
    expect(hitTest(d, { x: 62, y: 30 }, 1)).toMatchObject({ kind: "wire" });
  });

  it("finds nothing on an empty drawing", () => {
    expect(hitTest(input({}), { x: 0, y: 0 }, 1)).toBeUndefined();
    expect(hitTest(input({}), { x: 0, y: 0 }, 0.1, "touch")).toBeUndefined();
  });

  it("hits a note by its block box", () => {
    const d = input({ notes: [{ x: 2, y: 3, text: "Hello\nworld" }] });
    const hit = hitTest(d, { x: 50, y: 75 }, 1);
    expect(hit).toEqual({ kind: "text", owner: { kind: "note", index: 0 } });
    expect(hit && selectionOf(hit)).toEqual({ kind: "note", index: 0 });
  });
});
