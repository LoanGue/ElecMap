import type { Ctx2D, PathLike } from "../../../docs/playground/canvas/ctx2d";

export type M = [number, number, number, number, number, number];

/** One drawing call with the context state it ran under. */
export interface Call {
  name: string;
  args: unknown[];
  stroke: unknown;
  fill: unknown;
  width: number;
  cap: CanvasLineCap;
  join: CanvasLineJoin;
  alpha: number;
  font: string;
  align: CanvasTextAlign;
  dash: number[];
  transform: M;
}

/** A fake 2D context recording every call with the state it ran under. */
export class Recorder implements Ctx2D {
  strokeStyle: string | CanvasGradient | CanvasPattern = "";
  fillStyle: string | CanvasGradient | CanvasPattern = "";
  lineWidth = 1;
  lineCap: CanvasLineCap = "butt";
  lineJoin: CanvasLineJoin = "miter";
  globalAlpha = 1;
  font = "";
  textAlign: CanvasTextAlign = "start";
  textBaseline: CanvasTextBaseline = "alphabetic";
  calls: Call[] = [];
  transform: M = [1, 0, 0, 1, 0, 0];
  dash: number[] = [];

  private log(name: string, args: unknown[]): void {
    this.calls.push({
      name,
      args,
      stroke: this.strokeStyle,
      fill: this.fillStyle,
      width: this.lineWidth,
      cap: this.lineCap,
      join: this.lineJoin,
      alpha: this.globalAlpha,
      font: this.font,
      align: this.textAlign,
      dash: this.dash,
      transform: this.transform,
    });
  }
  setTransform(...m: M): void {
    this.transform = m;
    this.log("setTransform", m);
  }
  setLineDash(d: number[]): void {
    this.dash = d;
  }
  clearRect(...a: number[]): void {
    this.log("clearRect", a);
  }
  beginPath(): void {
    this.log("beginPath", []);
  }
  moveTo(...a: number[]): void {
    this.log("moveTo", a);
  }
  lineTo(...a: number[]): void {
    this.log("lineTo", a);
  }
  arc(...a: number[]): void {
    this.log("arc", a);
  }
  rect(...a: number[]): void {
    this.log("rect", a);
  }
  roundRect(...a: number[]): void {
    this.log("roundRect", a);
  }
  fillText(text: string, x: number, y: number): void {
    this.log("fillText", [text, x, y]);
  }
  stroke(p?: PathLike): void {
    this.log("stroke", p ? [p] : []);
  }
  fill(p?: PathLike): void {
    this.log("fill", p ? [p] : []);
  }
  /** Calls of one method. */
  named(name: string): Call[] {
    return this.calls.filter((c) => c.name === name);
  }
}

/** Stroke width of a call in screen pixels, `dpr` being the device pixel ratio. */
export const screenWidth = (c: Call, dpr = 1): number =>
  (c.width *
    Math.sqrt(Math.abs(c.transform[0] * c.transform[3] - c.transform[1] * c.transform[2]))) /
  dpr;
