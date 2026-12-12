import { describe, expect, it } from "vitest";
import { STROKE } from "../../../docs/playground/canvas/ctx2d";
import { cssFont, LABEL, labelMarkers, texts } from "../../../docs/playground/canvas/paint-labels";
import type { PaintInput } from "../../../docs/playground/canvas/painter";
import { scene } from "../../../docs/playground/canvas/scene";
import { LABEL_FONT, NAME_FONT, sceneText } from "../../../docs/playground/canvas/scene-text";
import { CELL, SpriteCache } from "../../../docs/playground/canvas/sprites";
import { emptyDrawing } from "../../../docs/playground/model";
import type { Drawing } from "../../../docs/playground/model";
import { Recorder, screenWidth } from "./recorder";

const PALETTE = {
  fg: "fg",
  wire: "wire",
  muted: "muted",
  accent: "accent",
  hl: "hl",
  card: "card",
  soft: "soft",
};

/** R1 with a wire on to a label `out` at (8,0). */
const drawing: Drawing = {
  ...emptyDrawing(),
  parts: [{ id: "R1", kind: "resistor", x: 0, y: 0, dir: "right", value: "1k" }],
  wires: [{ x1: 4, y1: 0, x2: 8, y2: 0 }],
  labels: [{ x: 8, y: 0, name: "out" }],
};

const sprites = new SpriteCache();
const input = (scale = 1, hl = false): PaintInput => {
  const highlight = hl ? { nodes: new Set(["out"]), parts: new Set(["R1"]) } : {};
  const s = scene(drawing, { style: "iec", sprites, highlight });
  const text = sceneText(drawing, s, {
    labelOf: (p) => ({ name: p.id, value: p.value }),
    measure: (t) => t.length * 7,
  });
  return {
    scene: s,
    text,
    sprites,
    palette: PALETTE,
    camera: { scale, x: 0, y: 0 },
    viewport: { width: 400, height: 300 },
    dpr: 1,
  };
};

const run = (draw: (ctx: Recorder, i: PaintInput) => void, i: PaintInput): Recorder => {
  const ctx = new Recorder();
  ctx.transform = [i.camera.scale, 0, 0, i.camera.scale, 0, 0];
  draw(ctx, i);
  return ctx;
};

describe("canvas labels and text", () => {
  it("maps a text font to the playground's CSS font", () => {
    expect(cssFont(NAME_FONT)).toBe("600 12px Inter, system-ui, sans-serif");
    expect(cssFont(LABEL_FONT)).toBe('600 12px "JetBrains Mono", ui-monospace, monospace');
  });

  it("draws a label's dot and its stem up to the tag, 1.5 screen pixels wide", () => {
    for (const scale of [0.5, 2]) {
      const ctx = run(labelMarkers, input(scale));
      expect(ctx.named("arc").map((c) => c.args.slice(0, 3))).toEqual([[8 * CELL, 0, LABEL.dot]]);
      expect(ctx.named("fill").map((c) => c.fill)).toEqual(["accent"]);
      expect(ctx.named("lineTo")[0]?.args).toEqual([8 * CELL, -LABEL.stem]);
      const [stem] = ctx.named("stroke");
      expect(stem?.stroke).toBe("accent");
      expect(screenWidth(stem as never)).toBeCloseTo(STROKE.pin, 9);
    }
    expect(run(labelMarkers, input(1, true)).named("stroke")[0]?.stroke).toBe("hl");
  });

  it("writes names, values and label names in their fonts, colours and alignment", () => {
    const ctx = run(texts, input());
    const written = ctx.named("fillText").map((c) => [c.args[0], c.fill, c.font, c.align]);
    expect(written).toEqual([
      ["R1", "fg", cssFont(NAME_FONT), "center"],
      ["1k", "muted", "400 12px Inter, system-ui, sans-serif", "center"],
      ["out", "accent", cssFont(LABEL_FONT), "start"],
    ]);
    const out = input().text?.[2];
    expect(ctx.named("fillText")[2]?.args).toEqual(["out", out?.x, out?.y]);
  });

  it("puts a label's name in a rounded tag filled soft and outlined in accent", () => {
    const i = input(2);
    const tag = i.text?.find((t) => t.owner.kind === "label")?.box;
    const ctx = run(texts, i);
    expect(ctx.named("roundRect").map((c) => c.args)).toEqual([
      [tag?.x, tag?.y, tag?.width, tag?.height, LABEL.radius],
    ]);
    expect(ctx.named("fill").map((c) => c.fill)).toEqual(["soft"]);
    const [outline] = ctx.named("stroke");
    expect(outline?.stroke).toBe("accent");
    expect(screenWidth(outline as never)).toBeCloseTo(STROKE.label, 9);
  });

  it("writes highlighted text and tags in the highlight colour", () => {
    const ctx = run(texts, input(1, true));
    expect(ctx.named("fillText").map((c) => c.fill)).toEqual(["hl", "hl", "hl"]);
    expect(ctx.named("stroke").map((c) => c.stroke)).toEqual(["hl"]);
  });

  it("writes nothing without text items", () => {
    const bare = input();
    delete bare.text;
    expect(run(texts, bare).calls).toEqual([]);
  });

  it("paints nothing for the placeholder of an empty name or value", () => {
    const base = input();
    const d = {
      ...emptyDrawing(),
      parts: [{ id: "D1", kind: "diode" as const, x: 0, y: 0, dir: "right" as const, value: "" }],
    };
    base.text = sceneText(d, base.scene, {
      labelOf: (p) => ({ name: p.id, value: p.value }),
      measure: (s) => s.length * 7,
    });
    expect(base.text.some((t) => t.placeholder)).toBe(true);
    expect(
      run(texts, base)
        .named("fillText")
        .map((c) => c.args[0]),
    ).toEqual(["D1"]);
  });

  it("writes notes in fg with no tag box", () => {
    const base = input();
    const d = { ...emptyDrawing(), notes: [{ x: 2, y: 3, text: "Stage 1" }] };
    base.text = sceneText(d, base.scene, {
      labelOf: () => ({ name: "", value: "" }),
      measure: (s) => s.length * 7,
    });
    const ctx = run(texts, base);
    expect(ctx.named("roundRect")).toEqual([]);
    expect(ctx.named("fillText").map((c) => [c.args[0], c.fill, c.align])).toEqual([
      ["Stage 1", "fg", "start"],
    ]);
  });
});
