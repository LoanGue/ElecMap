/**
 * Path builders shared by the canvas painters. Each one starts a new path and
 * leaves filling or stroking to the caller.
 */
import type { Pt } from "./camera";
import type { Ctx2D } from "./ctx2d";
import { CELL } from "./sprites";

/** Ground bars below the stem: half width and depth, in cells (`renderSvg`). */
const GROUND_BARS = [
  [0.6, 1],
  [0.38, 1.25],
  [0.15, 1.5],
] as const;

/** One path holding a circle per point; a `moveTo` keeps them apart. */
export function dotsPath(ctx: Ctx2D, pts: readonly Pt[], r: number): void {
  ctx.beginPath();
  for (const p of pts) {
    ctx.moveTo(p.x + r, p.y);
    ctx.arc(p.x, p.y, r, 0, 2 * Math.PI);
  }
}

/** Ground glyph at `(x, y)`: a stem one cell long and three bars. */
export function groundPath(ctx: Ctx2D, x: number, y: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y + CELL);
  for (const [w, dy] of GROUND_BARS) {
    ctx.moveTo(x - w * CELL, y + dy * CELL);
    ctx.lineTo(x + w * CELL, y + dy * CELL);
  }
}

/** Open polyline through `pts`. */
export function polylinePath(ctx: Ctx2D, pts: readonly Pt[]): void {
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
}
