import { describe, expect, it } from "vitest";
import { fromCircuit } from "../../docs/playground/circuit-import";
import { keepLayout } from "../../docs/playground/keep-layout";
import type { Drawing } from "../../docs/playground/model";
import { ElecMap } from "../../src";

const layout = (text: string): Drawing => fromCircuit(new ElecMap(text));

const OLD = "V1 in 0 DC 5\nR1 in out 1k\nC1 out 0 100n\n";

/** The automatic layout of OLD, then moved, named and annotated by hand. */
function handDrawn(): Drawing {
  const d = layout(OLD);
  d.parts = d.parts.map((p) => (p.id === "R1" ? { ...p, x: p.x + 10, name: "R_load" } : p));
  d.notes.push({ x: 1, y: 1, text: "input stage" });
  d.nodes.push({ x: 3, y: 3 });
  return d;
}

describe("keepLayout", () => {
  it("patches the values and keeps the hand layout", () => {
    const current = handDrawn();
    const next = "V1 in 0 DC 9 AC 1\nR1 in out 47k\nC1 out 0 1u\n";
    const kept = keepLayout(current, layout(OLD), layout(next));
    expect(kept?.parts.map((p) => [p.id, p.value])).toEqual([
      ["V1", "DC 9 AC 1"],
      ["R1", "47k"],
      ["C1", "1u"],
    ]);
    const r1 = current.parts.find((p) => p.id === "R1");
    expect(kept?.parts.find((p) => p.id === "R1")).toEqual({ ...r1, value: "47k" });
    expect(kept?.wires).toEqual(current.wires);
    expect(kept?.notes).toEqual(current.notes);
    expect(kept?.nodes).toEqual(current.nodes);
  });

  it("takes the directives of the new text", () => {
    const diode = (is: string) =>
      `V1 in 0 DC 5\nR1 in out 1k\nD1 out 0 DX\n.model DX D(IS=${is})\n`;
    const before = layout(diode("1n"));
    const kept = keepLayout(before, before, layout(diode("2n")));
    expect(kept?.directives).toBe(".model DX D(IS=2n)");
  });

  it("leaves the current drawing untouched", () => {
    const current = handDrawn();
    const copy = structuredClone(current);
    keepLayout(current, layout(OLD), layout("V1 in 0 DC 9\nR1 in out 2k\nC1 out 0 1u\n"));
    expect(current).toEqual(copy);
  });

  it.each([
    ["an added part", "V1 in 0 DC 5\nR1 in out 1k\nC1 out 0 100n\nR2 out 0 1k\n"],
    ["a removed part", "V1 in 0 DC 5\nR1 in 0 1k\n"],
    ["a renamed node", "V1 a 0 DC 5\nR1 a out 1k\nC1 out 0 100n\n"],
    ["a moved connection", "V1 in 0 DC 5\nR1 in out 1k\nC1 in 0 100n\n"],
    ["a changed kind", "V1 in 0 DC 5\nR1 in out 1k\nL1 out 0 1m\n"],
  ])("redraws after %s", (_what, next) => {
    expect(keepLayout(handDrawn(), layout(OLD), layout(next))).toBeUndefined();
  });

  it("redraws when the current drawing holds other parts", () => {
    const current = handDrawn();
    current.parts = current.parts.filter((p) => p.id !== "C1");
    expect(keepLayout(current, layout(OLD), layout(OLD))).toBeUndefined();
  });
});
