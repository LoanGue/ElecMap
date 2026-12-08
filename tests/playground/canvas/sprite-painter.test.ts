import { describe, expect, it } from "vitest";
import { deviceTransform } from "../../../docs/playground/canvas/camera";
import { STROKE } from "../../../docs/playground/canvas/ctx2d";
import type { PathLike } from "../../../docs/playground/canvas/ctx2d";
import { createSpritePainter, DASH } from "../../../docs/playground/canvas/sprite-painter";
import type { Placement } from "../../../docs/playground/canvas/sprite-painter";
import { buildSprite } from "../../../docs/playground/canvas/sprites";
import { PALETTE as KINDS } from "../../../docs/playground/model";
import type { Sprite } from "../../../docs/playground/canvas/sprites";
import { IDENTITY, multiply } from "../../../docs/playground/canvas/svg-ops";
import type { Matrix } from "../../../docs/playground/canvas/svg-ops";
import { Recorder, screenWidth } from "./recorder";

const INKS = { fg: "fg", wire: "wire" };

/** A dashed path scaled 3×, a filled dot, and a rect drawn with the wire ink. */
const custom: Sprite = {
  ops: [
    {
      op: "path",
      d: "M0 0 H10",
      transform: [3, 0, 0, 3, 0, 0],
      stroke: "fg",
      fill: null,
      dashed: true,
    },
    {
      op: "circle",
      cx: 1,
      cy: 2,
      r: 2,
      transform: IDENTITY,
      stroke: null,
      fill: "fg",
      dashed: false,
    },
    {
      op: "rect",
      x: 0,
      y: 0,
      width: 4,
      height: 2,
      transform: IDENTITY,
      stroke: "wire",
      fill: null,
      dashed: false,
    },
  ],
  anchor: { x: 0, y: 0 },
  bounds: { x: 0, y: 0, width: 30, height: 30 },
};

const placement = (scale: number, dpr: number, at = { x: 0, y: 0 }): Placement => ({
  device: deviceTransform({ scale, x: 7, y: -3 }, dpr),
  scale,
  at,
});

const draw = (sprite: Sprite, place: Placement, path = (d: string): PathLike => ({ d })) => {
  const ctx = new Recorder();
  createSpritePainter(path).drawSprite(ctx, sprite, place, INKS);
  return ctx;
};

describe("canvas sprite painter", () => {
  it("places every op at the sprite's world position, then restores the device transform", () => {
    const place = placement(2, 1, { x: 100, y: 40 });
    const sprite = buildSprite({
      kind: "resistor",
      orientation: "down",
      style: "iec",
      variant: "",
    });
    const ctx = draw(sprite, place);
    const sets = ctx.named("setTransform").map((c) => c.args);
    const origin: Matrix = multiply(place.device, [1, 0, 0, 1, 100, 40]);
    expect(sets.slice(0, -1)).toEqual(sprite.ops.map((op) => multiply(origin, op.transform)));
    expect(sets[sets.length - 1]).toEqual(place.device);
    expect(ctx.dash).toEqual([]);
  });

  it("keeps strokes 2 screen pixels wide and dashes 4-3 at any zoom and pixel ratio", () => {
    for (const scale of [0.5, 1, 3]) {
      for (const dpr of [1, 2]) {
        const ctx = draw(custom, placement(scale, dpr));
        const strokes = ctx.named("stroke");
        expect(strokes).toHaveLength(2);
        for (const s of strokes) {
          expect(screenWidth(s, dpr)).toBeCloseTo(STROKE.line, 9);
          expect([s.cap, s.join]).toEqual(["round", "round"]);
        }
        const [dashed, plain] = strokes;
        const k = scale * 3;
        expect(dashed?.dash).toEqual(DASH.map((d) => d / k));
        expect(plain?.dash).toEqual([]);
      }
    }
  });

  it("fills and strokes with the colour of each op's ink", () => {
    const ctx = draw(custom, placement(1, 1));
    expect(ctx.named("fill").map((c) => c.fill)).toEqual(["fg"]);
    expect(ctx.named("stroke").map((c) => c.stroke)).toEqual(["fg", "wire"]);
    expect(ctx.named("arc")[0]?.args).toEqual([1, 2, 2, 0, 2 * Math.PI]);
    expect(ctx.named("rect")[0]?.args).toEqual([0, 0, 4, 2]);
  });

  it("builds each path once and strokes it as a path object", () => {
    const built: string[] = [];
    const painter = createSpritePainter((d) => {
      built.push(d);
      return { d };
    });
    const ctx = new Recorder();
    painter.drawSprite(ctx, custom, placement(1, 1), INKS);
    painter.drawSprite(ctx, custom, placement(2, 1), INKS);
    expect(built).toEqual(["M0 0 H10"]);
    expect(ctx.named("stroke")[0]?.args).toEqual([{ d: "M0 0 H10" }]);
  });

  it("relies on sprite transforms scaling both axes alike", () => {
    // Stroke widths divide by sqrt(|det|), exact only when both axes scale alike.
    for (const kind of KINDS)
      for (const orientation of ["right", "down", "left", "up"] as const)
        for (const style of ["iec", "ansi"] as const)
          for (const op of buildSprite({ kind, orientation, style, variant: "" }).ops) {
            // Orthogonal columns of equal length: rotations, uniform scales and mirrors.
            const [a, b, c, d] = op.transform;
            expect(a * a + b * b).toBeCloseTo(c * c + d * d, 9);
            expect(a * c + b * d).toBeCloseTo(0, 9);
          }
  });
});
