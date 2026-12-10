/**
 * The canvas editor's controller set up in the page: its scene built with the
 * sprite cache and measured text, painted on a `CanvasHost`, and zoom
 * controls on its camera for the page's buttons.
 */
import type { ComponentJSON } from "../../../src";
import type { Highlights } from "../probe";
import { emptyDrawing } from "../model";
import type { Drawing, Part } from "../model";
import { displayName } from "../edit/naming";
import type { Effect } from "../edit/tools";
import { fit, zoomAt } from "./camera";
import type { Bounds, Camera } from "./camera";
import { CanvasHost, createMeasure, readPalette } from "./canvas-host";
import type { Overlay } from "./control";
import { createController } from "./controller";
import type { Controller, View } from "./controller";
import type { TextItem } from "./scene-text";
import { createPainter } from "./painter";
import { scene } from "./scene";
import { sceneText } from "./scene-text";
import { CELL, SpriteCache } from "./sprites";

export interface HostedOptions {
  style(): "iec" | "ansi";
  info(): ReadonlyMap<string, ComponentJSON>;
  highlight(): Highlights;
  changed(): void;
  effect(e: Effect): void;
  /** The zoom level changed (wheel, pinch, buttons or fit). */
  zoomed(): void;
}

/** Zoom buttons' step, as in the SVG editor. */
const STEP = 1.25;
/** Screen pixels kept free around a fitted drawing. */
const MARGIN = 32;

/**
 * Strings painted next to a part: its display name (the chosen one, else the
 * id with a subscript) and its value. The SPICE id stays in the netlist.
 */
export const labelOf = (p: Part): { name: string; value: string } => ({
  name: displayName(p),
  value: p.value,
});

/** World box around the drawing's points and texts, three cells wider on each side. */
export function bounds(d: Drawing, v: { text: readonly Pick<TextItem, "box">[] }): Bounds {
  const xs = [...d.wires.flatMap((w) => [w.x1, w.x2]), ...d.parts.map((p) => p.x)];
  const ys = [...d.wires.flatMap((w) => [w.y1, w.y2]), ...d.parts.map((p) => p.y)];
  for (const p of [...d.grounds, ...d.labels, ...d.notes]) {
    xs.push(p.x);
    ys.push(p.y);
  }
  const bx = v.text.flatMap((t) => [t.box.x / CELL, (t.box.x + t.box.width) / CELL]);
  const by = v.text.flatMap((t) => [t.box.y / CELL, (t.box.y + t.box.height) / CELL]);
  const all = (a: number[], b: number[]) => (a.length + b.length ? [...a, ...b] : [0]);
  const [x, y] = [all(xs, bx), all(ys, by)];
  return {
    minX: (Math.min(...x) - 3) * CELL,
    minY: (Math.min(...y) - 3) * CELL,
    maxX: (Math.max(...x) + 3) * CELL,
    maxY: (Math.max(...y) + 3) * CELL,
  };
}

export function createHostedController(box: HTMLElement, o: HostedOptions) {
  const sprites = new SpriteCache();
  const text = createMeasure();
  const painter = createPainter((d) => new Path2D(d));
  const render = (d: Drawing, overlay: Overlay): View => {
    const s = scene(d, {
      style: o.style(),
      sprites,
      info: o.info(),
      highlight: o.highlight(),
      ...overlay,
    });
    return { scene: s, text: sceneText(d, s, { labelOf, measure: text.measure }) };
  };
  const host = new CanvasHost(box, {
    pointer: (input) => ctrl.pointer(input),
    key: (k, down) => (down ? ctrl.key(k) : ctrl.keyUp(k)),
    paint: (ctx, viewport, dpr) => {
      const v = ctrl.view();
      const palette = readPalette(box);
      painter.paint(ctx, { ...v, sprites, palette, camera: ctrl.camera(), viewport, dpr });
    },
    resized: () => {
      text.reset();
      ctrl.refresh();
      if (!zoom.manual) zoom.fit();
    },
  });
  /** Camera last painted: a move not made by `fit` makes the view manual. */
  let shown: Camera | undefined;
  let fitting = false;
  const ctrl: Controller = createController({
    drawing: emptyDrawing(),
    render,
    changed: () => {
      host.request();
      const cam = ctrl.camera();
      if (shown && cam !== shown) {
        if (!fitting) zoom.manual = true;
        if (cam.scale !== shown.scale) o.zoomed();
      }
      shown = cam;
      o.changed();
    },
    effect: o.effect,
  });
  const centre = () => ({ x: host.size.width / 2, y: host.size.height / 2 });
  const zoom = {
    manual: false,
    get scale() {
      return ctrl.camera().scale;
    },
    zoomIn: () => ctrl.setCamera(zoomAt(ctrl.camera(), centre(), STEP)),
    zoomOut: () => ctrl.setCamera(zoomAt(ctrl.camera(), centre(), 1 / STEP)),
    fit: () => {
      if (!host.size.width) return;
      const cam = fit(bounds(ctrl.state().drawing, ctrl.view()), host.size, MARGIN);
      fitting = true;
      ctrl.setCamera(cam.scale > 1 ? zoomAt(cam, centre(), 1 / cam.scale) : cam);
      fitting = false;
      zoom.manual = false;
    },
  };
  return { ctrl, canvas: host.canvas, zoom, refresh: () => ctrl.refresh() };
}

export type Hosted = ReturnType<typeof createHostedController>;
