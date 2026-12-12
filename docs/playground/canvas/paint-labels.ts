/**
 * Net labels and text of the canvas scene: the marker of each label (a dot
 * and a stem), then each text item (scene-text.ts), a label's name drawn in
 * its tag, in the styles of the engine's schematics (`.elecmap .id`, `.val`).
 */
import { STROKE } from "./ctx2d";
import type { Ctx2D } from "./ctx2d";
import { dotsPath } from "./glyphs";
import type { PaintInput, Palette } from "./painter";
import type { TextFont, TextItem } from "./scene-text";

/** CSS font families of the playground theme. */
export const FONT_FAMILY = {
  sans: "Inter, system-ui, sans-serif",
  mono: '"JetBrains Mono", ui-monospace, monospace',
};

/** CSS font of a text item; text widths given to `sceneText` must be measured with it. */
export const cssFont = (f: TextFont): string => `${f.weight} ${f.size}px ${FONT_FAMILY[f.family]}`;

/** Label marker and tag, in world pixels: dot radius, stem length, tag corner radius. */
export const LABEL = { dot: 2.5, stem: 8, radius: 4 };

/** Dot and stem of each label, the stem in the highlight colour when its net is. */
export function labelMarkers(ctx: Ctx2D, { scene, palette, camera }: PaintInput): void {
  if (scene.labels.length === 0) return;
  dotsPath(ctx, scene.labels, LABEL.dot);
  ctx.fillStyle = palette.accent;
  ctx.fill();
  ctx.lineWidth = STROKE.pin / camera.scale;
  for (const { x, y, hl } of scene.labels) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - LABEL.stem);
    ctx.strokeStyle = hl ? palette.hl : palette.accent;
    ctx.stroke();
  }
}

function inkOf(t: TextItem, palette: Palette): string {
  if (t.hl) return palette.hl;
  if (t.owner.kind === "label") return palette.accent;
  if (t.owner.kind === "note") return palette.fg;
  return t.owner.role === "value" ? palette.muted : palette.fg;
}

/** Text items in order, placeholders skipped; a label's text sits in its tag, its box. */
export function texts(ctx: Ctx2D, { text = [], palette, camera }: PaintInput): void {
  if (text.length === 0) return;
  ctx.textBaseline = "alphabetic";
  for (const t of text) {
    if (t.placeholder) continue;
    if (t.owner.kind === "label") {
      const b = t.box;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.width, b.height, LABEL.radius);
      ctx.fillStyle = palette.soft;
      ctx.fill();
      ctx.lineWidth = STROKE.label / camera.scale;
      ctx.strokeStyle = t.hl ? palette.hl : palette.accent;
      ctx.stroke();
    }
    ctx.font = cssFont(t.font);
    ctx.textAlign = t.align === "middle" ? "center" : "start";
    ctx.fillStyle = inkOf(t, palette);
    ctx.fillText(t.text, t.x, t.y);
  }
}
