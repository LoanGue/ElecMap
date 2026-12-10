import { describe, expect, it, vi } from "vitest";
import { emptyDrawing } from "../../docs/playground/model";
import { importNetlist } from "../../docs/playground/netlist-import";

vi.mock("../../docs/playground/netlist", () => ({
  toNetlist: () => "R1 a\n",
}));

describe("importNetlist, drawing netlist that does not compile", () => {
  it("reports every part of the text as unfaithful", () => {
    expect(importNetlist("V1 in 0 1\nR1 in 0 1k\n", emptyDrawing())).toEqual({
      ok: false,
      unfaithful: ["V1", "R1"],
    });
  });
});
