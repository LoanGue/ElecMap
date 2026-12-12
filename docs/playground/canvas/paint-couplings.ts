/**
 * Magnetic couplings on the canvas (scene-couplings.ts): polarity dots, the
 * core (two bars, or a dashed line) and the `k = …` label, in the styles of
 * the engine's schematics (`.elecmap .f`, `.s`, `.k`, `.val`).
 */
import { STROKE } from "./ctx2d";
import type { Ctx2D } from "./ctx2d";
import { dotsPath } from "./glyphs";
import { cssFont } from "./paint-labels";
import type { PaintInput } from "./painter";
import { COUPLING_DOT } from "./scene-couplings";
import { VALUE_FONT } from "./scene-text";
import { DASH } from "./sprite-painter";

/** Draws every coupling of the scene, in the highlight colour when its id is highlighted. */
export function paintCouplings(ctx: Ctx2D, { scene, palette, camera }: PaintInput): void {
  const k = camera.scale;
  for (const c of scene.couplings) {
    const ink = c.hl ? palette.hl : palette.fg;
    dotsPath(ctx, c.dots, COUPLING_DOT);
    ctx.fillStyle = ink;
    ctx.fill();
    const core = c.core;
    ctx.beginPath();
    if (core.kind === "bars") {
      for (const x of [core.x1, core.x2]) {
        ctx.moveTo(x, core.y1);
        ctx.lineTo(x, core.y2);
      }
    } else {
      ctx.moveTo(core.x1, core.y1);
      ctx.lineTo(core.x2, core.y2);
      ctx.setLineDash(DASH.map((d) => d / k));
    }
    ctx.lineWidth = STROKE.line / k;
    ctx.strokeStyle = ink;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = cssFont(VALUE_FONT);
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = c.hl ? palette.hl : palette.muted;
    ctx.fillText(c.label.text, c.label.x, c.label.y);
  }
}
