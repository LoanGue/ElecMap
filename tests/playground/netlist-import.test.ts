import { describe, expect, it } from "vitest";
import { EXAMPLES } from "../../docs/playground/examples";
import { emptyDrawing } from "../../docs/playground/model";
import type { Drawing } from "../../docs/playground/model";
import { importNetlist } from "../../docs/playground/netlist-import";
import { toNetlist } from "../../docs/playground/netlist";
import { ElecMap } from "../../src";

const NOTE = { x: 1, y: 1, text: "input stage" };
const withNote = (): Drawing => ({ ...emptyDrawing(), notes: [{ ...NOTE }] });

const RC = "V1 in 0 DC 5\nR1 in out 1k\nC1 out 0 100n\n";

/** The imported drawing, failing the test on any other outcome. */
function drawingOf(text: string, current = withNote(), previous = ""): Drawing {
  const result = importNetlist(text, current, previous);
  if (!result.ok) throw new Error(`import failed: ${JSON.stringify(result)}`);
  return result.drawing;
}

/** RC imported, then R1 moved and named by hand. */
function handDrawn(): Drawing {
  const d = drawingOf(RC);
  d.parts = d.parts.map((p) => (p.id === "R1" ? { ...p, x: p.x + 20, name: "R_in" } : p));
  return d;
}

describe("importNetlist @integration", () => {
  it.each(EXAMPLES.map((e) => [e.id, e.netlist] as const))(
    "imports the %s example with the same ids and operating point",
    (_id, text) => {
      const a = new ElecMap(text);
      const b = new ElecMap(toNetlist(drawingOf(text)));
      const ids = (c: ElecMap) =>
        c
          .components()
          .map((x) => x.id)
          .sort();
      expect(ids(b)).toEqual(ids(a));
      const opA = a.operatingPoint();
      const opB = b.operatingPoint();
      for (const n of a.nodes()) expect(opB.voltage(n)).toBeCloseTo(opA.voltage(n), 9);
    },
  );

  it.each([
    ["empty", ""],
    ["comment-only", "* nothing yet\n\n; still nothing\n"],
    ["directive-only", ".model DX D(IS=1n)\n"],
  ])("gives an empty drawing with the notes for %s text", (_what, text) => {
    expect(drawingOf(text, handDrawn())).toEqual(withNote());
  });

  it("returns the engine's message for text that does not compile", () => {
    const result = importNetlist("V1 1 0 1\nR1 1 x\n", withNote());
    expect(result).toEqual({ ok: false, error: expect.stringContaining("R1") as unknown });
  });

  it("names the parts the drawing would change", () => {
    const text = "V1 d 0 5\nV2 g 0 2\nVb b 0 -1\nM1 d g 0 b NMOD\n.model NMOD NMOS(VTO=1)\n";
    expect(importNetlist(text, withNote())).toEqual({ ok: false, unfaithful: ["M1"] });
  });

  it("keeps the hand layout when only values change", () => {
    const current = handDrawn();
    const kept = drawingOf(RC.replace("1k", "2k"), current, RC);
    expect(kept.parts.find((p) => p.id === "R1")).toEqual({
      ...current.parts.find((p) => p.id === "R1"),
      value: "2k",
    });
  });

  it("redraws on a new topology and keeps names and notes by id", () => {
    const current = handDrawn();
    current.notes.push({ ...NOTE });
    const redrawn = drawingOf(`${RC}R2 out 0 10k\n`, current, RC);
    const r1 = redrawn.parts.find((p) => p.id === "R1");
    expect(r1?.name).toBe("R_in");
    expect(r1?.x).not.toBe(current.parts.find((p) => p.id === "R1")?.x);
    expect(redrawn.parts.find((p) => p.id === "R2")?.name).toBeUndefined();
    expect(redrawn.notes).toEqual(current.notes);
    expect(redrawn.notes[0]).not.toBe(current.notes[0]);
  });

  it("keeps a display name whatever the case of the id in the text", () => {
    const redrawn = drawingOf(
      "V1 in 0 DC 5\nr1 in out 1k\nC1 out 0 100n\nR2 out 0 10k\n",
      handDrawn(),
      RC,
    );
    expect(redrawn.parts.find((p) => p.id === "r1")?.name).toBe("R_in");
  });

  it("redraws when the previous text does not compile", () => {
    const current = handDrawn();
    const redrawn = drawingOf(RC, current, "R1 a\n");
    expect(redrawn.parts.find((p) => p.id === "R1")?.x).not.toBe(
      current.parts.find((p) => p.id === "R1")?.x,
    );
  });
});
