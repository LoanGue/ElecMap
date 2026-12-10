/**
 * The DOM side of the canvas editor: one `<canvas>` filling its box, sized
 * for the device pixel ratio and kept so by a ResizeObserver, painted once
 * per animation frame on request, and the pointer, wheel and key events
 * passed on as the gesture machine reads them.
 */
import type { Viewport } from "./camera";
import type { Ctx2D } from "./ctx2d";
import type { PointerInput } from "./gestures";
import { cssFont } from "./paint-labels";
import type { Palette } from "./painter";
import type { TextFont } from "./scene-text";

export interface HostEvents {
  pointer(input: PointerInput & { shiftKey: boolean }): void;
  key(k: { key: string; ctrl: boolean; shift: boolean; alt: boolean }, down: boolean): void;
  /** Paints a frame on a context already sized for `viewport` × `dpr`. */
  paint(ctx: Ctx2D, viewport: Viewport, dpr: number): void;
  /** The box was resized, or the web fonts arrived: text boxes may change (a repaint follows). */
  resized(): void;
}

/** Keys the page would otherwise act on (scrolling, going back). */
const OWNED = new Set([" ", "Backspace", "Delete", "Escape"]);

const variable = (style: CSSStyleDeclaration, name: string): string =>
  style.getPropertyValue(name).trim();

/** Theme colours from the CSS variables in force on `el`. */
export function readPalette(el: Element): Palette {
  const s = getComputedStyle(el);
  const fig = (n: string) => variable(s, `--fig-${n}`);
  return {
    fg: fig("fg"),
    wire: fig("wire"),
    muted: fig("muted"),
    accent: fig("accent"),
    hl: fig("hl"),
    card: variable(s, "--card"),
    soft: variable(s, "--soft"),
  };
}

/** Text width in world pixels, measured on a scratch canvas with the painter's fonts. */
export function createMeasure(): {
  measure: (text: string, font: TextFont) => number;
  reset(): void;
} {
  const ctx = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
  const cache = new Map<string, number>();
  return {
    measure(text, font) {
      const css = cssFont(font);
      const k = `${css}\n${text}`;
      let w = cache.get(k);
      if (w === undefined) {
        ctx.font = css;
        w = ctx.measureText(text).width;
        cache.set(k, w);
      }
      return w;
    },
    reset: () => cache.clear(),
  };
}

export class CanvasHost {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private viewport: Viewport = { width: 0, height: 0 };
  private dpr = 1;
  private frame = 0;
  private readonly stop = new AbortController();
  private readonly observer = new ResizeObserver(() => this.resize());

  constructor(
    readonly box: HTMLElement,
    private readonly on: HostEvents,
  ) {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "ed-surface";
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute("aria-label", box.getAttribute("aria-label") ?? "");
    box.append(this.canvas);
    this.ctx = this.canvas.getContext("2d") as CanvasRenderingContext2D;
    this.observer.observe(box);
    void document.fonts.ready.then(() => {
      if (this.stop.signal.aborted) return;
      this.on.resized();
      this.request();
    });
    this.listen();
  }

  /** Lets go of the observer, the listeners and a pending frame. */
  destroy(): void {
    this.observer.disconnect();
    this.stop.abort();
    cancelAnimationFrame(this.frame);
    this.canvas.remove();
  }

  /** The window moved to a screen of another pixel ratio: same box, new backing size. */
  private watchDpr(): void {
    const query = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    const again = () => (this.resize(), this.watchDpr());
    query.addEventListener("change", again, { once: true, signal: this.stop.signal });
  }

  /** Asks for a repaint on the next frame (several asks, one paint). */
  request(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.on.paint(this.ctx, this.viewport, this.dpr);
    });
  }

  get size(): Viewport {
    return this.viewport;
  }

  private resize(): void {
    const r = this.box.getBoundingClientRect();
    this.viewport = { width: r.width, height: r.height };
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    this.canvas.style.width = `${r.width}px`;
    this.canvas.style.height = `${r.height}px`;
    this.on.resized();
    this.request();
  }

  private input(e: PointerEvent | WheelEvent, type: PointerInput["type"]) {
    const r = this.canvas.getBoundingClientRect();
    const p = e instanceof PointerEvent ? e : undefined;
    const w = e instanceof WheelEvent ? e : undefined;
    this.on.pointer({
      type,
      x: e.clientX - r.left,
      y: e.clientY - r.top,
      button: e.button,
      pointerId: p?.pointerId ?? 1,
      pointerType: p?.pointerType ?? "mouse",
      deltaX: w?.deltaX ?? 0,
      deltaY: w?.deltaY ?? 0,
      deltaMode: w?.deltaMode ?? 0,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      shiftKey: e.shiftKey,
    });
  }

  private listen(): void {
    const c = this.canvas;
    const on = { signal: this.stop.signal };
    this.watchDpr();
    c.addEventListener(
      "pointerdown",
      (e) => {
        c.focus();
        c.setPointerCapture(e.pointerId);
        this.input(e, "down");
      },
      on,
    );
    c.addEventListener("pointermove", (e) => this.input(e, "move"), on);
    c.addEventListener("pointerup", (e) => this.input(e, "up"), on);
    c.addEventListener("pointercancel", (e) => this.input(e, "cancel"), on);
    c.addEventListener("wheel", (e) => (e.preventDefault(), this.input(e, "wheel")), {
      ...on,
      passive: false,
    });
    c.addEventListener("contextmenu", (e) => e.preventDefault(), on);
    const key = (e: KeyboardEvent, down: boolean) => {
      const ctrl = e.ctrlKey || e.metaKey;
      if (OWNED.has(e.key) || (ctrl && /^[zy]$/i.test(e.key))) e.preventDefault();
      this.on.key({ key: e.key, ctrl, shift: e.shiftKey, alt: e.altKey }, down);
    };
    c.addEventListener("keydown", (e) => key(e, true), on);
    c.addEventListener("keyup", (e) => key(e, false), on);
  }
}
