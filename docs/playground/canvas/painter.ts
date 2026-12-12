/**
 * Painter of the canvas editor: replays a scene (scene.ts) and its text
 * (scene-text.ts) on a 2D context, bottom to top: grid, wires, junctions,
 * grounds, symbols, magnetic couplings, free pins, labels, text, then the
 * editing overlays. The context, the `Path2D` factory and the theme palette are
 * injected. Strokes keep a constant screen width; dots and glyphs are in world
 * pixels and follow the zoom.
 */
import { backingSize, deviceTransform, visibleWorld } from "./camera";
import type { Camera, Pt, Viewport } from "./camera";
import { STROKE } from "./ctx2d";
import type { Ctx2D, PathFactory } from "./ctx2d";
import { dotsPath, groundPath } from "./glyphs";
import { paintCouplings } from "./paint-couplings";
import { labelMarkers, texts } from "./paint-labels";
import { ghost, outlines, preview } from "./paint-overlays";
import type { Scene } from "./scene";
import type { TextItem } from "./scene-text";
import { createSpritePainter } from "./sprite-painter";
import { CELL } from "./sprites";
import type { Sprite, SpriteKey } from "./sprites";
import type { Matrix } from "./svg-ops";

/** Theme colours, read by the caller from the page's CSS variables: `--fig-*`, except `card` and `soft`. */
export interface Palette {
  fg: string;
  wire: string;
  muted: string;
  accent: string;
  hl: string;
  /** `--card`: background of a free pin's ring. */
  card: string;
  /** `--soft`: background of a label's tag. */
  soft: string;
}

/** Where sprites come from: a `SpriteCache` in the editor. */
export interface SpriteSource {
  get(key: SpriteKey): Sprite;
}

export interface PaintInput {
  scene: Scene;
  /** Names, values and label names (`sceneText`); none drawn when absent. */
  text?: readonly TextItem[];
  sprites: SpriteSource;
  palette: Palette;
  camera: Camera;
  /** Canvas size in CSS pixels. */
  viewport: Viewport;
  dpr: number;
}

/** Grid dots: world radius, opacity, and the smallest screen spacing still drawn. */
export const GRID = { radius: 1.1, alpha: 0.35, minSpacing: 8 };
/** World radii: junction dot (`renderSvg`: 0.17 cell) and free pin ring. */
export const RADIUS = { junction: 0.17 * CELL, pin: 3.5 };
/** Grid dots on the grid points of the visible area, skipped when too dense. */
function grid(ctx: Ctx2D, { camera, viewport, palette }: PaintInput): void {
  if (CELL * camera.scale < GRID.minSpacing) return;
  // Widened by a dot's radius so dots cut by the edge are drawn too.
  const v = visibleWorld(camera, viewport);
  const r = GRID.radius;
  const b = { minX: v.minX - r, minY: v.minY - r, maxX: v.maxX + r, maxY: v.maxY + r };
  const pts: Pt[] = [];
  for (let i = Math.ceil(b.minX / CELL); i <= Math.floor(b.maxX / CELL); i++)
    for (let j = Math.ceil(b.minY / CELL); j <= Math.floor(b.maxY / CELL); j++)
      pts.push({ x: i * CELL, y: j * CELL });
  dotsPath(ctx, pts, GRID.radius);
  ctx.globalAlpha = GRID.alpha;
  ctx.fillStyle = palette.muted;
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** Wires as two paths, plain then highlighted on top, then junction dots likewise. */
function wires(ctx: Ctx2D, { scene, palette }: PaintInput): void {
  for (const hl of [false, true]) {
    const ws = scene.wires.filter((w) => w.hl === hl);
    if (ws.length === 0) continue;
    ctx.beginPath();
    for (const w of ws) {
      ctx.moveTo(w.x1, w.y1);
      ctx.lineTo(w.x2, w.y2);
    }
    ctx.strokeStyle = hl ? palette.hl : palette.wire;
    ctx.stroke();
  }
  for (const hl of [false, true]) {
    const ds = scene.dots.filter((d) => d.hl === hl);
    if (ds.length === 0) continue;
    dotsPath(ctx, ds, RADIUS.junction);
    ctx.fillStyle = hl ? palette.hl : palette.wire;
    ctx.fill();
  }
}

/** Ground glyphs, the strokes of `renderSvg`. */
function grounds(ctx: Ctx2D, { scene, palette }: PaintInput): void {
  for (const { x, y, hl } of scene.grounds) {
    groundPath(ctx, x, y);
    ctx.strokeStyle = hl ? palette.hl : palette.fg;
    ctx.stroke();
  }
}

/** Rings on pins connected to nothing. */
function freePins(ctx: Ctx2D, { scene, palette, camera }: PaintInput): void {
  if (scene.freePins.length === 0) return;
  dotsPath(ctx, scene.freePins, RADIUS.pin);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.lineWidth = STROKE.pin / camera.scale;
  ctx.strokeStyle = palette.accent;
  ctx.stroke();
}

/** Builds the painter; `path` makes the `Path2D` of sprite ops, once each. */
export function createPainter(path: PathFactory) {
  const { drawSprite } = createSpritePainter(path);

  function symbols(ctx: Ctx2D, input: PaintInput, device: Matrix): void {
    const { palette, camera } = input;
    for (const s of input.scene.symbols) {
      const inks = s.hl ? { fg: palette.hl, wire: palette.hl } : palette;
      const place = { device, scale: camera.scale, at: s.translate };
      drawSprite(ctx, input.sprites.get(s.key), place, inks);
    }
  }

  /** Clears the canvas and draws the scene. */
  function paint(ctx: Ctx2D, input: PaintInput): void {
    const size = backingSize(input.viewport, input.dpr);
    const device = deviceTransform(input.camera, input.dpr);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size.width, size.height);
    ctx.setTransform(...device);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = STROKE.line / input.camera.scale;
    grid(ctx, input);
    wires(ctx, input);
    grounds(ctx, input);
    symbols(ctx, input, device);
    paintCouplings(ctx, input);
    freePins(ctx, input);
    labelMarkers(ctx, input);
    texts(ctx, input);
    outlines(ctx, input);
    preview(ctx, input);
    ghost(ctx, input, drawSprite, { device, scale: input.camera.scale, at: { x: 0, y: 0 } });
  }

  return { paint };
}

export type Painter = ReturnType<typeof createPainter>;
