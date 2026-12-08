/**
 * Replays a sprite's draw ops (sprites.ts) on a 2D context. Strokes and dashes
 * keep a constant screen size whatever the zoom and the op's own transform;
 * `Path2D` objects are built once per op and kept.
 */
import type { Pt } from "./camera";
import { STROKE } from "./ctx2d";
import type { Ctx2D, PathFactory, PathLike } from "./ctx2d";
import type { Sprite } from "./sprites";
import { multiply } from "./svg-ops";
import type { DrawOp, Ink, Matrix } from "./svg-ops";

/** Dash pattern of `dashed` ops (class `k` in the SVG), in screen pixels. */
export const DASH = [4, 3];

/** Where a sprite goes and how the view maps the world. */
export interface Placement {
  /** World to device pixels (`deviceTransform`). */
  device: Matrix;
  /** Camera scale, screen pixels per world pixel: `device` without the pixel ratio. */
  scale: number;
  /** World position of the sprite's origin. */
  at: Pt;
}

/** Colours of the two inks; a highlighted symbol gets the same colour for both. */
export interface Inks {
  fg: string;
  wire: string;
}

/** Scale factor of a matrix whose axes scale alike (rotations, uniform scales, mirrors). */
const scaleOf = (m: Matrix): number => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));

/** Builds the sprite drawer; it leaves the device transform and no dash behind. */
export function createSpritePainter(path: PathFactory) {
  const paths = new WeakMap<DrawOp, PathLike>();
  const pathOf = (op: DrawOp & { op: "path" }): PathLike => {
    let p = paths.get(op);
    if (!p) paths.set(op, (p = path(op.d)));
    return p;
  };

  function drawOp(ctx: Ctx2D, op: DrawOp, place: Placement, ink: (i: Ink) => string): void {
    const m = multiply([1, 0, 0, 1, place.at.x, place.at.y], op.transform);
    ctx.setTransform(...multiply(place.device, m));
    const k = place.scale * scaleOf(m);
    ctx.lineWidth = STROKE.line / k;
    ctx.setLineDash(op.dashed ? DASH.map((d) => d / k) : []);
    let shape: PathLike | undefined;
    if (op.op === "path") shape = pathOf(op);
    else {
      ctx.beginPath();
      if (op.op === "circle") ctx.arc(op.cx, op.cy, op.r, 0, 2 * Math.PI);
      else ctx.rect(op.x, op.y, op.width, op.height);
    }
    if (op.fill !== null) {
      ctx.fillStyle = ink(op.fill);
      if (shape) ctx.fill(shape);
      else ctx.fill();
    }
    if (op.stroke !== null) {
      ctx.strokeStyle = ink(op.stroke);
      if (shape) ctx.stroke(shape);
      else ctx.stroke();
    }
  }

  /** Draws `sprite` at `place.at` with `inks`, round caps and joins as in the SVG. */
  function drawSprite(ctx: Ctx2D, sprite: Sprite, place: Placement, inks: Inks): void {
    const ink = (i: Ink): string => (i === "wire" ? inks.wire : inks.fg);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const op of sprite.ops) drawOp(ctx, op, place, ink);
    ctx.setLineDash([]);
    ctx.setTransform(...place.device);
  }

  return { drawSprite };
}
