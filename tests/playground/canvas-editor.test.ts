import { describe, expect, it } from "vitest";
import { probeOf } from "../../docs/playground/canvas-editor";
import { bounds } from "../../docs/playground/canvas/hosted";
import { emptyDrawing } from "../../docs/playground/model";
import type { Drawing } from "../../docs/playground/model";

const d: Drawing = {
  ...emptyDrawing(),
  wires: [
    { x1: 0, y1: 0, x2: 4, y2: 0 },
    { x1: 10, y1: 0, x2: 10, y2: 6 },
  ],
  grounds: [{ x: 10, y: 6 }],
};

describe("playground canvas editor", () => {
  it("probes the node of the wire under a click, or the part", () => {
    expect(probeOf(d, { kind: "wire", at: { x: 2, y: 0 } })?.kind).toBe("node");
    expect(probeOf(d, { kind: "wire", at: { x: 10, y: 3 } })).toEqual({ kind: "node", value: "0" });
    expect(probeOf(d, { kind: "part", id: "R1" })).toEqual({ kind: "part", value: "R1" });
    expect(probeOf(d, { kind: "ground", index: 0 })).toBeUndefined();
  });

  it("fits around the points and texts, three cells out", () => {
    const text = [{ box: { x: 200, y: -60, width: 100, height: 20 } }];
    expect(bounds(d, { text })).toEqual({ minX: -60, minY: -120, maxX: 360, maxY: 180 });
    expect(bounds(emptyDrawing(), { text: [] })).toEqual({
      minX: -60,
      minY: -60,
      maxX: 60,
      maxY: 60,
    });
  });
});
