import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyField, fieldPlace, fieldText } from "../../../docs/playground/canvas/in-place";
import type { TextField } from "../../../docs/playground/canvas/text-field";
import type { FieldPlace, FieldTarget } from "../../../docs/playground/canvas/in-place";
import { NAME_FONT } from "../../../docs/playground/canvas/scene-text";
import type { TextItem } from "../../../docs/playground/canvas/scene-text";
import { followText, openField } from "../../../docs/playground/canvas/text-field";
import { emptyDrawing } from "../../../docs/playground/model";
import type { Drawing } from "../../../docs/playground/model";

const d: Drawing = {
  ...emptyDrawing(),
  parts: [{ id: "R1", kind: "resistor", x: 2, y: 3, dir: "right", value: "1k" }],
  labels: [{ x: 5, y: 5, name: "in" }],
  notes: [{ x: 1, y: 1, text: "gain stage" }],
};
const part = (role: "name" | "value"): FieldTarget => ({
  kind: "text",
  owner: { kind: "part", id: "R1", role },
});
const item = (role: "name" | "value", y: number): TextItem => ({
  owner: { kind: "part", id: "R1", role },
  text: "",
  x: 40,
  y,
  align: "start",
  font: NAME_FONT,
  hl: false,
  box: { x: 40, y: y - 12, width: 30, height: 15 },
});
const cam = { scale: 2, x: 10, y: 20 };

afterEach(() => vi.unstubAllGlobals());

describe("playground in-place fields", () => {
  it("opens with the name as shown, the netlist value, the label and the note", () => {
    expect(fieldText(d, part("name"))).toBe("R₁");
    expect(fieldText(d, part("value"))).toBe("1k");
    expect(fieldText(d, { kind: "text", owner: { kind: "label", index: 0 } })).toBe("in");
    expect(fieldText(d, { kind: "text", owner: { kind: "note", index: 0 } })).toBe("gain stage");
    expect(fieldText(d, { kind: "new-note", at: { x: 0, y: 0 } })).toBe("");
  });

  it("writes the text back, and leaves the drawing as is when nothing changes", () => {
    expect(applyField(d, part("name"), "R_f").parts[0]?.name).toBe("R_f");
    expect(applyField(d, part("value"), " 4.7k ").parts[0]?.value).toBe("4.7k");
    expect(applyField(d, part("value"), "1k")).toBe(d);
    const label = { kind: "text", owner: { kind: "label", index: 0 } } as const;
    expect(applyField(d, label, "out").labels[0]?.name).toBe("out");
    expect(applyField(d, label, "two words")).toBe(d);
    const note = { kind: "new-note", at: { x: 4, y: 2 } } as const;
    expect(applyField(d, note, "bias").notes[1]).toEqual({ x: 4, y: 2, text: "bias" });
    expect(applyField(d, note, "  ")).toBe(d);
  });

  it("lays the field over its text, zoomed, readable and at least four letters wide", () => {
    expect(fieldPlace(d, part("name"), [item("name", 60)], cam)).toEqual({
      x: 90,
      y: 116,
      width: 96,
      height: 30,
      font: { ...NAME_FONT, size: 24 },
      multiline: false,
    });
    const far = fieldPlace(d, part("name"), [item("name", 60)], { scale: 0.25, x: 0, y: 0 });
    expect(far).toMatchObject({ width: 48, height: 15, font: { size: 12 } });
  });

  it("opens an empty value under the name, a new note on its grid point", () => {
    expect(fieldPlace(d, part("value"), [item("name", 60)], cam)).toMatchObject({ x: 90, y: 146 });
    expect(fieldPlace(d, part("value"), [], cam)).toMatchObject({ x: 90, y: 140 });
    const note = fieldPlace(d, { kind: "new-note", at: { x: 1, y: 2 } }, [], cam);
    expect(note).toMatchObject({ x: 50, y: 100, multiline: true });
    const lost = { kind: "text", owner: { kind: "label", index: 3 } } as const;
    expect(fieldPlace(d, lost, [], cam)).toBeUndefined();
  });

  describe("field", () => {
    const listeners = (): Record<string, (e: object) => void> => ({});
    const make = () => {
      const on = listeners();
      return {
        on,
        value: "",
        style: {},
        spellcheck: true,
        addEventListener: (type: string, f: (e: object) => void) => (on[type] = f),
        remove: vi.fn(),
        focus: () => {},
        select: () => {},
      };
    };
    const box = { ...make(), append: () => {} };
    let el = make();
    beforeEach(() => vi.stubGlobal("document", { createElement: () => (el = make()) }));
    const place = fieldPlace(d, part("value"), [item("value", 60)], cam) as FieldPlace;
    const run = (act: (ui: TextField) => void, multiline = false) => {
      const done = vi.fn();
      const ui = openField(box as never, { ...place, multiline } as never, "1k", done);
      el.value = "2k";
      act(ui);
      return done.mock.calls;
    };
    const key = (k: string, shiftKey = false, isComposing = false) => ({
      key: k,
      shiftKey,
      isComposing,
      stopPropagation: () => {},
      preventDefault: () => {},
    });
    it("keeps the text on Enter, a blur or a press elsewhere, drops it on Escape", () => {
      expect(run(() => el.on["keydown"]?.(key("Enter")))).toEqual([["2k"]]);
      expect(run(() => el.on["keydown"]?.(key("Escape")))).toEqual([[undefined]]);
      expect(run(() => box.on["pointerdown"]?.({ target: box }))).toEqual([["2k"]]);
      expect(run(() => box.on["pointerdown"]?.({ target: el }))).toEqual([]);
      expect(run(() => el.on["blur"]?.({}))).toEqual([["2k"]]);
    });

    it("waits through a composition, and Shift+Enter only in a note", () => {
      expect(run(() => el.on["keydown"]?.(key("Enter", false, true)))).toEqual([]);
      expect(run(() => el.on["keydown"]?.(key("Enter", true)), true)).toEqual([]);
      expect(run(() => el.on["keydown"]?.(key("Enter", true)))).toEqual([["2k"]]);
    });

    it("closes once, keeping or dropping the text", () => {
      expect(run((ui) => ui.close())).toEqual([["2k"]]);
      expect(run((ui) => ui.close(false))).toEqual([[undefined]]);
      const twice = (ui: TextField) => {
        ui.close(false);
        ui.close();
        el.on["blur"]?.({});
      };
      expect(run(twice)).toEqual([[undefined]]);
    });

    it("follows its text, and closes without a change once the text is gone", () => {
      expect(run((ui) => followText(ui, { ...place, x: 5 }))).toEqual([]);
      expect(el.style).toMatchObject({ left: "5px" });
      expect(run((ui) => followText(ui, undefined))).toEqual([[undefined]]);
    });
  });
});
