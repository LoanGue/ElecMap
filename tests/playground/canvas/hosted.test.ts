import { describe, expect, it } from "vitest";
import { labelOf } from "../../../docs/playground/canvas/hosted";
import { scene } from "../../../docs/playground/canvas/scene";
import { sceneText } from "../../../docs/playground/canvas/scene-text";
import { SpriteCache } from "../../../docs/playground/canvas/sprites";
import { emptyDrawing } from "../../../docs/playground/model";
import type { Drawing, Part } from "../../../docs/playground/model";

const part = (id: string, x: number, value: string, name?: string): Part => ({
  id,
  kind: "resistor",
  x,
  y: 0,
  dir: "down",
  value,
  ...(name === undefined ? {} : { name }),
});

describe("hosted canvas labels", () => {
  it("names a part by its display name, not its SPICE id", () => {
    expect(labelOf(part("R1", 0, "1k", "R_load"))).toEqual({ name: "R_load", value: "1k" });
    expect(labelOf(part("R12", 0, "10k"))).toEqual({ name: "R₁₂", value: "10k" });
  });

  it("paints the display names on the canvas", () => {
    const d: Drawing = {
      ...emptyDrawing(),
      parts: [part("R1", 0, "1k", "Rload"), part("R2", 6, "2k")],
    };
    const s = scene(d, {
      style: "iec",
      sprites: new SpriteCache(),
      info: new Map(),
      highlight: { nodes: new Set(), parts: new Set() },
    });
    const text = sceneText(d, s, { labelOf, measure: (t) => t.length * 7 });
    expect(text.map((t) => t.text)).toEqual(["Rload", "1k", "R₂", "2k"]);
  });
});
