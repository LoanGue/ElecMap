import { describe, expect, it } from "vitest";
import { ElecMap } from "../../../src";
import type { ComponentJSON } from "../../../src";
import { scene } from "../../../docs/playground/canvas/scene";
import { couplings } from "../../../docs/playground/canvas/scene-couplings";
import { CELL, SpriteCache } from "../../../docs/playground/canvas/sprites";
import { emptyDrawing } from "../../../docs/playground/model";
import type { Drawing, Part } from "../../../docs/playground/model";

const coil = (id: string, x: number, y: number, dir: Part["dir"]): Part => ({
  id,
  kind: "inductor",
  x,
  y,
  dir,
  value: "10m",
});

const drawing = (...parts: Part[]): Drawing => ({ ...emptyDrawing(), parts });

/** Compiled components of a netlist, by id, as the canvas editor keeps them. */
const infoOf = (text: string): Map<string, ComponentJSON> =>
  new Map(new ElecMap(text).components().map((c) => [c.id, c]));

const TWO = infoOf("L1 a 0 10m\nL2 b 0 10m\nR1 a b 1k\nK1 L1 L2 0.98\n");

describe("canvas scene couplings", () => {
  it("puts two bars between parallel vertical windings at the same height", () => {
    // L1 from (2,2) to (2,6), L2 from (8,2) to (8,6): centres (2,4) and (8,4), middle (5,4).
    const [k] = couplings(drawing(coil("L1", 2, 2, "down"), coil("L2", 8, 2, "down")), TWO);
    expect(k).toEqual({
      id: "K1",
      dots: [
        { x: (2 - 0.75) * CELL, y: (2 + 1.2) * CELL },
        { x: (8 - 0.75) * CELL, y: (2 + 1.2) * CELL },
      ],
      core: { kind: "bars", x1: 5 * CELL - 3, x2: 5 * CELL + 3, y1: 3 * CELL, y2: 5 * CELL },
      label: { text: "K1 k = 0.98", x: 5 * CELL, y: 2.6 * CELL },
      hl: false,
    });
  });

  it("joins the centres with a dashed line otherwise, dots below horizontal windings", () => {
    // L1 from (0,0) to (4,0), L2 from (6,0) to (10,0).
    const [k] = couplings(drawing(coil("L1", 0, 0, "right"), coil("L2", 6, 0, "right")), TWO);
    expect(k?.core).toEqual({ kind: "dashed", x1: 2 * CELL, y1: 0, x2: 8 * CELL, y2: 0 });
    expect(k?.dots).toEqual([
      { x: 1.2 * CELL, y: 0.75 * CELL },
      { x: 7.2 * CELL, y: 0.75 * CELL },
    ]);
  });

  it("matches inductor ids exactly, as renderSvg does, and flags a highlighted coupling", () => {
    const net = "l1 a 0 1m\nl2 b 0 1m\nL1 a b 1m\nL2 b 0 1m\nR1 a 0 1\nk1 l1 l2 0.5\n";
    const circuit = new ElecMap(net);
    const info = new Map(circuit.components().map((c) => [c.id, c]));
    // Drawn upper-case coils only: they are other parts, so nothing is drawn.
    const upper = drawing(coil("L1", 2, 2, "down"), coil("L2", 8, 2, "down"));
    expect(couplings(upper, info)).toEqual([]);
    const lower = drawing(coil("l1", 2, 2, "down"), coil("l2", 8, 2, "down"));
    const [k] = couplings(lower, info, new Set(["k1"]));
    expect(k?.hl).toBe(true);
    expect(k?.label.text).toBe("k1 k = 0.5");
    // The SVG export draws that same coupling, between l1 and l2.
    expect(circuit.toSVG()).toContain('data-id="k1" data-type="coupling"');
  });

  it("draws nothing without a compiled circuit or when an inductor is not drawn", () => {
    expect(
      couplings(drawing(coil("L1", 2, 2, "down"), coil("L2", 8, 2, "down")), undefined),
    ).toEqual([]);
    expect(couplings(drawing(coil("L1", 2, 2, "down")), TWO)).toEqual([]);
  });

  it("fills the scene's couplings slot from the compiled circuit", () => {
    const d = drawing(coil("L1", 2, 2, "down"), coil("L2", 8, 2, "down"));
    const opts = { style: "iec" as const, sprites: new SpriteCache() };
    expect(scene(d, opts).couplings).toEqual([]);
    expect(scene(d, { ...opts, info: TWO }).couplings.map((k) => k.id)).toEqual(["K1"]);
  });
});
