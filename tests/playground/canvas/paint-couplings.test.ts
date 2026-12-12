import { describe, expect, it } from "vitest";
import { STROKE } from "../../../docs/playground/canvas/ctx2d";
import { cssFont } from "../../../docs/playground/canvas/paint-labels";
import { paintCouplings } from "../../../docs/playground/canvas/paint-couplings";
import type { PaintInput, Palette } from "../../../docs/playground/canvas/painter";
import type { Scene } from "../../../docs/playground/canvas/scene";
import { COUPLING_DOT } from "../../../docs/playground/canvas/scene-couplings";
import type { CouplingItem } from "../../../docs/playground/canvas/scene-couplings";
import { VALUE_FONT } from "../../../docs/playground/canvas/scene-text";
import { DASH } from "../../../docs/playground/canvas/sprite-painter";
import { SpriteCache } from "../../../docs/playground/canvas/sprites";
import { Recorder } from "./recorder";

const PALETTE: Palette = {
  fg: "fg",
  wire: "wire",
  muted: "muted",
  accent: "accent",
  hl: "hl",
  card: "card",
  soft: "soft",
};

const BARS: CouplingItem = {
  id: "K1",
  dots: [
    { x: 25, y: 64 },
    { x: 145, y: 64 },
  ],
  core: { kind: "bars", x1: 97, x2: 103, y1: 60, y2: 100 },
  label: { text: "K1 k = 0.98", x: 100, y: 52 },
  hl: false,
};
const DASHED: CouplingItem = {
  ...BARS,
  core: { kind: "dashed", x1: 40, y1: 0, x2: 160, y2: 0 },
};

const paint = (couplings: CouplingItem[], scale = 1) => {
  const scene: Scene = {
    wires: [],
    dots: [],
    freePins: [],
    symbols: [],
    grounds: [],
    labels: [],
    couplings,
    outlines: [],
  };
  const input: PaintInput = {
    scene,
    sprites: new SpriteCache(),
    palette: PALETTE,
    camera: { scale, x: 0, y: 0 },
    viewport: { width: 400, height: 300 },
    dpr: 1,
  };
  const ctx = new Recorder();
  paintCouplings(ctx, input);
  return ctx;
};

describe("canvas coupling painter", () => {
  it("fills the polarity dots, strokes the two core bars and writes the label", () => {
    const ctx = paint([BARS], 2);
    const dots = ctx.named("arc").map((c) => c.args.slice(0, 3));
    expect(dots).toEqual([
      [25, 64, COUPLING_DOT],
      [145, 64, COUPLING_DOT],
    ]);
    expect(ctx.named("fill")[0]?.fill).toBe("fg");
    expect(ctx.named("lineTo").map((c) => c.args)).toEqual([
      [97, 100],
      [103, 100],
    ]);
    const [stroke] = ctx.named("stroke");
    expect(stroke).toMatchObject({ stroke: "fg", width: STROKE.line / 2, dash: [] });
    const [text] = ctx.named("fillText");
    expect(text).toMatchObject({
      args: ["K1 k = 0.98", 100, 52],
      fill: "muted",
      font: cssFont(VALUE_FONT),
      align: "center",
    });
  });

  it("dashes a centre-to-centre core with a screen-constant pattern, then resets the dash", () => {
    const ctx = paint([DASHED], 2);
    expect(ctx.named("stroke")[0]?.dash).toEqual(DASH.map((d) => d / 2));
    expect(ctx.dash).toEqual([]);
  });

  it("paints a highlighted coupling in the highlight colour", () => {
    const ctx = paint([{ ...BARS, hl: true }]);
    expect(ctx.named("fill")[0]?.fill).toBe("hl");
    expect(ctx.named("stroke")[0]?.stroke).toBe("hl");
    expect(ctx.named("fillText")[0]?.fill).toBe("hl");
  });
});
