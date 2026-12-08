/**
 * What the canvas painters need from the browser: the part of
 * `CanvasRenderingContext2D` they call and a `Path2D` factory. Both are
 * injected, so painters run in tests on a recording fake.
 */

/** A path object built by the factory: a `Path2D` in the browser. */
export type PathLike = object;
export type PathFactory = (d: string) => PathLike;

/** The part of `CanvasRenderingContext2D` the painters use. */
export interface Ctx2D {
  strokeStyle: string | CanvasGradient | CanvasPattern;
  fillStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  globalAlpha: number;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  clearRect(x: number, y: number, width: number, height: number): void;
  setLineDash(segments: number[]): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, radius: number, start: number, end: number): void;
  rect(x: number, y: number, width: number, height: number): void;
  roundRect(x: number, y: number, width: number, height: number, radii: number): void;
  stroke(path?: PathLike): void;
  fill(path?: PathLike): void;
  fillText(text: string, x: number, y: number): void;
}

/** Stroke widths in screen pixels, as in the SVG editor (`non-scaling-stroke`). */
export const STROKE = { line: 2, pin: 1.5, label: 1.2, outline: 1.5, selectedWire: 6 };
