import { describe, expect, it, vi } from "vitest";
import { STROKE } from "../../../docs/playground/canvas/ctx2d";
import { ghost, outlines, OVERLAY, preview } from "../../../docs/playground/canvas/paint-overlays";
import type { PaintInput } from "../../../docs/playground/canvas/painter";
import type { Scene } from "../../../docs/playground/canvas/scene";
import type { Placement } from "../../../docs/playground/canvas/sprite-painter";
import { SpriteCache } from "../../../docs/playground/canvas/sprites";
import type { SpriteKey } from "../../../docs/playground/canvas/sprites";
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
const EMPTY: Scene = {
  wires: [],
  dots: [],
  freePins: [],
  symbols: [],
  grounds: [],
  labels: [],
  couplings: [],
  outlines: [],
};
const KEY: SpriteKey = { kind: "inductor", orientation: "down", style: "iec", variant: "" };

const sprites = new SpriteCache();
const input = (more: Partial<Scene>, scale = 1): PaintInput => ({
  scene: { ...EMPTY, ...more },
  sprites,
  palette: PALETTE,
  camera: { scale, x: 0, y: 0 },
  viewport: { width: 400, height: 300 },
  dpr: 1,
});

const run = (draw: (ctx: Recorder, i: PaintInput) => void, i: PaintInput): Recorder => {
  const ctx = new Recorder();
  ctx.transform = [i.camera.scale, 0, 0, i.camera.scale, 0, 0];
  draw(ctx, i);
  return ctx;
};

describe("canvas overlays", () => {
  it("outlines a selected box with a rounded rect dashed 5-4, 1.5 screen pixels wide", () => {
    for (const scale of [0.5, 3]) {
      const rect = { kind: "rect" as const, x: 10, y: 20, width: 60, height: 40 };
      const ctx = run(outlines, input({ outlines: [rect] }, scale));
      expect(ctx.named("roundRect")[0]?.args).toEqual([10, 20, 60, 40, OVERLAY.radius]);
      const [s] = ctx.named("stroke");
      expect(s?.stroke).toBe("accent");
      expect(screenWidth(s as never)).toBeCloseTo(STROKE.outline, 9);
      expect(s?.dash).toEqual([5 / scale, 4 / scale]);
      expect(ctx.dash).toEqual([]);
    }
  });

  it("lays a translucent band 6 screen pixels wide along a selected wire", () => {
    const wire = { kind: "wire" as const, x1: 0, y1: 0, x2: 80, y2: 0 };
    const ctx = run(outlines, input({ outlines: [wire] }, 2));
    expect(ctx.named("lineTo")[0]?.args).toEqual([80, 0]);
    const [s] = ctx.named("stroke");
    expect(screenWidth(s as never)).toBeCloseTo(STROKE.selectedWire, 9);
    expect(s?.alpha).toBe(OVERLAY.wireAlpha);
    expect(s?.dash).toEqual([]);
    expect(ctx.globalAlpha).toBe(1);
  });

  it("dashes the wire being drawn 6-4 along its points", () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 60, y: 0 },
      { x: 60, y: 40 },
    ];
    const ctx = run(preview, input({ preview: pts }, 2));
    expect(ctx.named("moveTo").map((c) => c.args)).toEqual([[0, 0]]);
    expect(ctx.named("lineTo").map((c) => c.args)).toEqual([
      [60, 0],
      [60, 40],
    ]);
    const [s] = ctx.named("stroke");
    expect(s?.stroke).toBe("accent");
    expect(screenWidth(s as never)).toBeCloseTo(STROKE.line, 9);
    expect(s?.dash).toEqual([3, 2]);
    expect(ctx.dash).toEqual([]);
    expect(run(preview, input({ preview: [{ x: 0, y: 0 }] })).calls).toEqual([]);
  });

  it("draws a ghost part's sprite at its translation, translucent", () => {
    const place: Placement = { device: [2, 0, 0, 2, 0, 0], scale: 2, at: { x: 0, y: 0 } };
    const i = input({ ghost: { kind: "part", key: KEY, translate: { x: 100, y: 40 } } }, 2);
    const ctx = new Recorder();
    const draw = vi.fn((c: Recorder) => {
      expect(c.globalAlpha).toBe(OVERLAY.ghostAlpha);
    });
    ghost(ctx, i, draw as never, place);
    expect(draw).toHaveBeenCalledWith(
      ctx,
      sprites.get(KEY),
      { ...place, at: { x: 100, y: 40 } },
      PALETTE,
    );
    expect(ctx.globalAlpha).toBe(1);
  });

  it("strokes a ghost ground in the wire colour, translucent", () => {
    const place: Placement = { device: [1, 0, 0, 1, 0, 0], scale: 1, at: { x: 0, y: 0 } };
    const ctx = new Recorder();
    const draw = vi.fn();
    ghost(ctx, input({ ghost: { kind: "ground", x: 40, y: 20 } }), draw, place);
    expect(draw).not.toHaveBeenCalled();
    expect(ctx.named("moveTo")[0]?.args).toEqual([40, 20]);
    const [s] = ctx.named("stroke");
    expect([s?.stroke, s?.alpha]).toEqual(["wire", OVERLAY.ghostAlpha]);
    expect(ctx.globalAlpha).toBe(1);
  });
});
