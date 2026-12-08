/**
 * Painter of the canvas editor: replays a scene (scene.ts) on a 2D context,
 * bottom to top: grid, wires, junctions, grounds, symbols, free pins. The
 * context, the `Path2D` factory and the theme palette are injected. Strokes
 * keep a constant screen width; dots and glyphs are in world pixels and
 * follow the zoom, as in the SVG editor.
 */
import { backingSize, deviceTransform, visibleWorld } from "./camera";
import type { Camera, Pt, Viewport } from "./camera";
import { STROKE } from "./ctx2d";
import type { Ctx2D, PathFactory } from "./ctx2d";
import type { Scene } from "./scene";
import { createSpritePainter } from "./sprite-painter";
import { CELL } from "./sprites";
import type { Sprite, SpriteKey } from "./sprites";
import type { Matrix } from "./svg-ops";

/** Theme colours, read by the caller from the page's CSS variables (`--fig-*`). */
export interface Palette {
  fg: string;
  wire: string;
  muted: string;
  accent: string;
  hl: string;
  /** Background of a free pin's ring. */
  card: string;
}

/** Where sprites come from: a `SpriteCache` in the editor. */
export interface SpriteSource {
  get(key: SpriteKey): Sprite;
}

export interface PaintInput {
  scene: Scene;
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
/** Ground bars below the stem: half width and depth, in cells. */
const GROUND_BARS = [
  [0.6, 1],
  [0.38, 1.25],
  [0.15, 1.5],
] as const;

/** Starts one path holding a circle per point; a `moveTo` keeps them apart. */
function dots(ctx: Ctx2D, pts: readonly Pt[], r: number): void {
  ctx.beginPath();
  for (const p of pts) {
    ctx.moveTo(p.x + r, p.y);
    ctx.arc(p.x, p.y, r, 0, 2 * Math.PI);
  }
}

/** Grid dots on the grid points of the visible area, skipped when too dense. */
function grid(ctx: Ctx2D, { camera, viewport, palette }: PaintInput): void {
  if (CELL * camera.scale < GRID.minSpacing) return;
  const b = visibleWorld(camera, viewport);
  const pts: Pt[] = [];
  for (let i = Math.ceil(b.minX / CELL); i <= Math.floor(b.maxX / CELL); i++)
    for (let j = Math.ceil(b.minY / CELL); j <= Math.floor(b.maxY / CELL); j++)
      pts.push({ x: i * CELL, y: j * CELL });
  dots(ctx, pts, GRID.radius);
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
    dots(ctx, ds, RADIUS.junction);
    ctx.fillStyle = hl ? palette.hl : palette.wire;
    ctx.fill();
  }
}

/** Ground glyphs, the strokes of `renderSvg`: a stem one cell long and three bars. */
function grounds(ctx: Ctx2D, { scene, palette }: PaintInput): void {
  for (const { x, y, hl } of scene.grounds) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + CELL);
    for (const [w, dy] of GROUND_BARS) {
      ctx.moveTo(x - w * CELL, y + dy * CELL);
      ctx.lineTo(x + w * CELL, y + dy * CELL);
    }
    ctx.strokeStyle = hl ? palette.hl : palette.fg;
    ctx.stroke();
  }
}

/** Rings on pins connected to nothing. */
function freePins(ctx: Ctx2D, { scene, palette, camera }: PaintInput): void {
  if (scene.freePins.length === 0) return;
  dots(ctx, scene.freePins, RADIUS.pin);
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
    freePins(ctx, input);
  }

  return { paint };
}

export type Painter = ReturnType<typeof createPainter>;
