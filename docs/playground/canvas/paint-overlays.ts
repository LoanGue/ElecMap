/**
 * Editing overlays of the canvas scene, drawn above everything: selection
 * outlines, the wire being drawn and the ghost of what is being placed.
 * Styles copy the SVG editor (`.ed-sel`, `.ed-sel-wire`, `.ed-preview`,
 * `.ed-ghost`). Widths and dashes are in screen pixels.
 */
import { STROKE } from "./ctx2d";
import type { Ctx2D } from "./ctx2d";
import { groundPath, polylinePath } from "./glyphs";
import type { PaintInput } from "./painter";
import type { Placement } from "./sprite-painter";
import type { Sprite } from "./sprites";

/** Dashes in screen pixels, corner radius in world pixels, opacities. */
export const OVERLAY = {
  outlineDash: [5, 4],
  previewDash: [6, 4],
  radius: 4,
  wireAlpha: 0.35,
  ghostAlpha: 0.45,
};

/** Dashed boxes around selected items, a wide translucent band along a selected wire. */
export function outlines(ctx: Ctx2D, { scene, palette, camera }: PaintInput): void {
  const k = camera.scale;
  ctx.strokeStyle = palette.accent;
  for (const o of scene.outlines) {
    ctx.beginPath();
    if (o.kind === "rect") {
      ctx.roundRect(o.x, o.y, o.width, o.height, OVERLAY.radius);
      ctx.lineWidth = STROKE.outline / k;
      ctx.setLineDash(OVERLAY.outlineDash.map((d) => d / k));
    } else {
      ctx.moveTo(o.x1, o.y1);
      ctx.lineTo(o.x2, o.y2);
      ctx.lineWidth = STROKE.selectedWire / k;
      ctx.setLineDash([]);
      ctx.globalAlpha = OVERLAY.wireAlpha;
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.setLineDash([]);
}

/** The wire being drawn, dashed. */
export function preview(ctx: Ctx2D, { scene, palette, camera }: PaintInput): void {
  const pts = scene.preview;
  if (!pts || pts.length < 2) return;
  const k = camera.scale;
  polylinePath(ctx, pts);
  ctx.lineWidth = STROKE.line / k;
  ctx.setLineDash(OVERLAY.previewDash.map((d) => d / k));
  ctx.strokeStyle = palette.accent;
  ctx.stroke();
  ctx.setLineDash([]);
}

type DrawSprite = (
  ctx: Ctx2D,
  sprite: Sprite,
  place: Placement,
  inks: PaintInput["palette"],
) => void;

/** The part or ground being placed, translucent. */
export function ghost(ctx: Ctx2D, input: PaintInput, draw: DrawSprite, place: Placement): void {
  const g = input.scene.ghost;
  if (!g) return;
  ctx.globalAlpha = OVERLAY.ghostAlpha;
  if (g.kind === "part") {
    draw(ctx, input.sprites.get(g.key), { ...place, at: g.translate }, input.palette);
  } else {
    groundPath(ctx, g.x, g.y);
    ctx.lineWidth = STROKE.line / input.camera.scale;
    ctx.strokeStyle = input.palette.wire;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
