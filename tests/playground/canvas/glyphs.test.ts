import { describe, expect, it } from "vitest";
import { dotsPath, groundPath, polylinePath } from "../../../docs/playground/canvas/glyphs";
import { CELL } from "../../../docs/playground/canvas/sprites";
import { Recorder } from "./recorder";

const steps = (ctx: Recorder) => ctx.calls.map((c) => [c.name, ...c.args]);

describe("canvas glyph paths", () => {
  it("puts every dot in one path, each circle started by its own moveTo", () => {
    const ctx = new Recorder();
    dotsPath(
      ctx,
      [
        { x: 0, y: 0 },
        { x: 10, y: 5 },
      ],
      2,
    );
    expect(steps(ctx)).toEqual([
      ["beginPath"],
      ["moveTo", 2, 0],
      ["arc", 0, 0, 2, 0, 2 * Math.PI],
      ["moveTo", 12, 5],
      ["arc", 10, 5, 2, 0, 2 * Math.PI],
    ]);
  });

  it("draws a ground as a one-cell stem then three narrowing bars", () => {
    const ctx = new Recorder();
    groundPath(ctx, 100, 50);
    const s = steps(ctx);
    expect(s.slice(0, 3)).toEqual([["beginPath"], ["moveTo", 100, 50], ["lineTo", 100, 50 + CELL]]);
    const bars = s.slice(3);
    expect(bars).toHaveLength(6);
    const widths = [0, 2, 4].map((i) => (bars[i + 1]?.[1] as number) - (bars[i]?.[1] as number));
    expect(widths).toEqual([1.2 * CELL, 0.76 * CELL, 0.3 * CELL].map((w) => expect.closeTo(w, 9)));
    const depths = [0, 2, 4].map((i) => bars[i]?.[2]);
    expect(depths).toEqual([50 + CELL, 50 + 1.25 * CELL, 50 + 1.5 * CELL]);
  });

  it("opens a polyline with moveTo then joins the remaining points", () => {
    const ctx = new Recorder();
    polylinePath(ctx, [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 30 },
    ]);
    expect(steps(ctx)).toEqual([
      ["beginPath"],
      ["moveTo", 0, 0],
      ["lineTo", 20, 0],
      ["lineTo", 20, 30],
    ]);
  });
});
