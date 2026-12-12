import { describe, expect, it } from "vitest";
import { visibleWorld } from "../../../docs/playground/canvas/camera";
import type { Camera, Viewport } from "../../../docs/playground/canvas/camera";
import { STROKE } from "../../../docs/playground/canvas/ctx2d";
import type { PathLike } from "../../../docs/playground/canvas/ctx2d";
import { createPainter, RADIUS } from "../../../docs/playground/canvas/painter";
import type { PaintInput, Palette } from "../../../docs/playground/canvas/painter";
import { scene } from "../../../docs/playground/canvas/scene";
import { sceneText } from "../../../docs/playground/canvas/scene-text";
import type { Scene } from "../../../docs/playground/canvas/scene";
import { CELL, SpriteCache } from "../../../docs/playground/canvas/sprites";
import { multiply } from "../../../docs/playground/canvas/svg-ops";
import { emptyDrawing } from "../../../docs/playground/model";
import type { Drawing } from "../../../docs/playground/model";
import { Recorder, screenWidth } from "./recorder";
import type { Call, M } from "./recorder";

const PALETTE: Palette = {
  fg: "fg",
  wire: "wire",
  muted: "muted",
  accent: "accent",
  hl: "hl",
  card: "card",
  soft: "soft",
};
const VIEW: Viewport = { width: 400, height: 300 };
const NO_PARTS: Scene = {
  wires: [],
  dots: [],
  freePins: [],
  symbols: [],
  grounds: [],
  labels: [],
  couplings: [],
  outlines: [],
};

/** R1 from (0,0) to (4,0), a wire on to (8,0), a T down to a ground at (6,4). */
const small = (): Drawing => ({
  ...emptyDrawing(),
  parts: [{ id: "R1", kind: "resistor", x: 0, y: 0, dir: "right", value: "1k" }],
  wires: [
    { x1: 4, y1: 0, x2: 8, y2: 0 },
    { x1: 6, y1: 0, x2: 6, y2: 4 },
  ],
  grounds: [{ x: 6, y: 4 }],
});

const sprites = new SpriteCache();
const input = (more: Partial<PaintInput> = {}): PaintInput => ({
  scene: scene(small(), { style: "iec", sprites }),
  sprites,
  palette: PALETTE,
  camera: { scale: 1, x: 0, y: 0 },
  viewport: VIEW,
  dpr: 1,
  ...more,
});

const paint = (more: Partial<PaintInput> = {}, path = (d: string): PathLike => ({ d })) => {
  const ctx = new Recorder();
  createPainter(path).paint(ctx, input(more));
  return ctx;
};

describe("canvas painter", () => {
  it("clears the whole backing store, then draws in world coordinates", () => {
    const ctx = paint({ camera: { scale: 2, x: 10, y: 5 }, dpr: 2 });
    expect(ctx.calls.slice(0, 3).map((c) => [c.name, c.args])).toEqual([
      ["setTransform", [1, 0, 0, 1, 0, 0]],
      ["clearRect", [0, 0, 800, 600]],
      ["setTransform", [4, 0, 0, 4, 20, 10]],
    ]);
    expect([ctx.lineCap, ctx.lineJoin]).toEqual(["round", "round"]);
  });

  it("draws grid dots on the grid points of the visible area only", () => {
    const camera: Camera = { scale: 1.5, x: -37, y: 22 };
    const ctx = paint({ scene: NO_PARTS, camera });
    const b = visibleWorld(camera, VIEW);
    const arcs = ctx.named("arc").map((c) => c.args as number[]);
    expect(arcs.length).toBeGreaterThan(0);
    for (const [x = NaN, y = NaN] of arcs) {
      expect(Math.abs(x % CELL)).toBe(0);
      expect(Math.abs(y % CELL)).toBe(0);
      expect(x).toBeGreaterThanOrEqual(b.minX);
      expect(x).toBeLessThanOrEqual(b.maxX);
      expect(y).toBeGreaterThanOrEqual(b.minY);
      expect(y).toBeLessThanOrEqual(b.maxY);
    }
    const cols = Math.floor(b.maxX / CELL) - Math.ceil(b.minX / CELL) + 1;
    const rows = Math.floor(b.maxY / CELL) - Math.ceil(b.minY / CELL) + 1;
    expect(arcs).toHaveLength(cols * rows);
    const [fill] = ctx.named("fill");
    expect(fill).toMatchObject({ fill: "muted", alpha: 0.35 });
    expect(ctx.globalAlpha).toBe(1);
  });

  it("skips the grid when its dots would be closer than 8 screen pixels", () => {
    const at = (scale: number) => paint({ scene: NO_PARTS, camera: { scale, x: 0, y: 0 } });
    expect(at(0.35).named("arc")).toHaveLength(0);
    expect(at(0.4).named("arc").length).toBeGreaterThan(0);
  });

  it("keeps every stroke 2 screen pixels wide at any zoom and pixel ratio", () => {
    for (const scale of [0.5, 1, 3]) {
      for (const dpr of [1, 2]) {
        const ctx = paint({ camera: { scale, x: 3, y: 4 }, dpr });
        const strokes = ctx.named("stroke");
        // Wires, ground, the resistor's two leads and body, the free pin ring.
        expect(strokes.length).toBeGreaterThanOrEqual(4);
        for (const s of strokes) {
          const want = s.stroke === "accent" ? STROKE.pin : STROKE.line;
          expect(screenWidth(s, dpr)).toBeCloseTo(want, 9);
        }
      }
    }
  });

  it("strokes wires, then draws junctions, grounds, symbols and free pins on top", () => {
    const ctx = paint();
    const inks = ctx.calls
      .filter((c) => c.name === "stroke" || c.name === "fill")
      .map((c) => `${c.name}:${String(c.name === "stroke" ? c.stroke : c.fill)}`);
    expect(inks[0]).toBe("fill:muted");
    expect(inks.slice(1, 4)).toEqual(["stroke:wire", "fill:wire", "stroke:fg"]);
    expect(inks.slice(-2)).toEqual(["fill:card", "stroke:accent"]);
    const junction = ctx.calls.find((c) => c.name === "arc" && c.args[2] === RADIUS.junction);
    expect(junction?.args.slice(0, 2)).toEqual([6 * CELL, 0]);
  });

  it("paints highlighted wires, junctions, grounds and symbols in the highlight colour", () => {
    const base = input().scene;
    const hl: Scene = {
      ...base,
      wires: base.wires.map((w, i) => ({ ...w, hl: i === 0 })),
      dots: base.dots.map((d) => ({ ...d, hl: true })),
      grounds: base.grounds.map((g) => ({ ...g, hl: true })),
      symbols: base.symbols.map((s) => ({ ...s, hl: true })),
    };
    const ctx = paint({ scene: hl });
    const wireStrokes = ctx.named("stroke").slice(0, 2);
    expect(wireStrokes.map((s) => s.stroke)).toEqual(["wire", "hl"]);
    const after = ctx.calls.slice(ctx.calls.indexOf(wireStrokes[1] as Call) + 1);
    const inks = after
      .filter((c) => (c.name === "stroke" || c.name === "fill") && c.stroke !== "accent")
      .filter((c) => c.fill !== "card")
      .map((c) => (c.name === "stroke" ? c.stroke : c.fill));
    expect(inks.length).toBeGreaterThan(2);
    expect(new Set(inks)).toEqual(new Set(["hl"]));
  });

  it("places each sprite op at its symbol's translation", () => {
    const base = input().scene;
    const [sym] = base.symbols;
    if (!sym) throw new Error("symbol missing");
    const moved: Scene = { ...base, symbols: [{ ...sym, translate: { x: 100, y: 40 } }] };
    const ctx = paint({ scene: moved, camera: { scale: 2, x: 5, y: 7 } });
    const world: M = [2, 0, 0, 2, 5, 7];
    const place = multiply(world, [1, 0, 0, 1, 100, 40]);
    const sets = ctx.named("setTransform").map((c) => c.args);
    const ops = sprites.get(sym.key).ops;
    expect(sets.slice(2, -1)).toEqual(ops.map((op) => multiply(place, op.transform)));
    // Back to the plain world transform for what follows.
    expect(sets[sets.length - 1]).toEqual(world);
  });

  it("draws grid dots just outside the view that the edge cuts", () => {
    // The view starts at x = 0.5: the dots of column 0 still show half a pixel.
    const ctx = paint({ scene: NO_PARTS, camera: { scale: 1, x: -0.5, y: 0 } });
    expect(ctx.named("arc").some((c) => c.args[0] === 0)).toBe(true);
  });

  it("draws labels, text, outlines, the wire preview and the ghost last, in that order", () => {
    const d: Drawing = { ...small(), labels: [{ x: 8, y: 0, name: "out" }] };
    const s = scene(d, {
      style: "iec",
      sprites,
      selection: { kind: "part", id: "R1" },
      preview: [
        { x: 8, y: 0 },
        { x: 8, y: 2 },
      ],
      ghost: { kind: "ground", at: { x: 10, y: 2 } },
    });
    const text = sceneText(d, s, {
      labelOf: (p) => ({ name: p.id, value: p.value }),
      measure: (t) => t.length * 7,
    });
    const ctx = paint({ scene: s, text, camera: { scale: 0.3, x: 0, y: 0 } });
    const after = ctx.calls.slice(ctx.calls.findIndex((c) => c.fill === "card"));
    const steps = after
      .filter((c) => ["fill", "stroke", "fillText", "roundRect"].includes(c.name))
      .map((c) =>
        c.name === "fillText"
          ? `text:${String(c.args[0])}`
          : `${c.name}:${String(c.name === "fill" ? c.fill : c.stroke)}`,
      );
    expect(steps).toEqual([
      "fill:card",
      "stroke:accent",
      "fill:accent",
      "stroke:accent",
      "text:R1",
      "text:1k",
      "roundRect:accent",
      "fill:soft",
      "stroke:accent",
      "text:out",
      "roundRect:accent",
      "stroke:accent",
      "stroke:accent",
      "stroke:wire",
    ]);
  });
});
