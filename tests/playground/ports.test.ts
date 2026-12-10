import { describe, expect, it } from "vitest";
import { ElecMap } from "../../src";
import {
  movesPort,
  needsSource,
  openInput,
  outputGuess,
  portNodes,
  withPort,
} from "../../docs/playground/ports";
import { defaultState, fixSelections } from "../../docs/playground/state";
import { transferSpec } from "../../docs/playground/panels/transfer";

const open = "R1 Ve n1 1k\nR2 n1 Vs 1k\nC1 Vs 0 100n\n";
const state = { input: "", output: "Vs", mode: "draw" as const };

describe("ports", () => {
  it("offers the tags of a drawing, every node while none is tagged", () => {
    expect(portNodes(["n1", "Ve", "Vs"], true)).toEqual(["Ve", "Vs"]);
    expect(portNodes(["n1", "n2"], true)).toEqual(["n1", "n2"]);
    expect(portNodes(["n1", "in"], false)).toEqual(["n1", "in"]);
  });

  it("guesses a usual output name, else the last node", () => {
    expect(outputGuess(["Vs", "Ve", "a"])).toBe("Vs");
    expect(outputGuess(["a", "b"])).toBe("b");
  });

  it("drives the input tag of an open circuit, never one with its own source", () => {
    expect(openInput(new ElecMap(open), state, "0")).toBe("Ve");
    expect(openInput(new ElecMap(open), { ...state, output: "Ve", input: "v:Vs" }, "0")).toBe("Vs");
    expect(openInput(new ElecMap(`V1 Ve 0 AC 1\n${open}`), state, "0")).toBeUndefined();
    expect(openInput(new ElecMap("R1 n1 n2 1k\nC1 n2 0 1n\n"), state, "0")).toBeUndefined();
    const astable = "R1 out p 10k\nR2 p 0 10k\nR3 out m 10k\nC1 m 0 100n\nX1 p m out OPAMP\n";
    expect(openInput(new ElecMap(astable), { ...state, mode: "text" }, "0")).toBeUndefined();
    const tagged = "R1 A n1 1k\nR2 n1 Vs 1k\nC1 Vs 0 1n\n";
    expect(openInput(new ElecMap(tagged), state, "0")).toBe("A");
    expect(openInput(new ElecMap(tagged), { ...state, mode: "text" }, "0")).toBeUndefined();
    expect([needsSource("dc"), needsSource("transfer")]).toEqual([true, true]);
    expect([needsSource("impedance"), needsSource("transient")]).toEqual([false, false]);
  });

  it("recompiles when the input or output of a driven circuit changes, and drives the new input", () => {
    expect([movesPort("input", "in"), movesPort("output", "in")]).toEqual([true, true]);
    expect([movesPort("reference", "in"), movesPort("input", undefined)]).toEqual([false, false]);
    const net = "R1 in mid 1k\nR2 mid out 1k\nC1 out 0 100n\n";
    const picked = { input: "v:mid", output: "out", mode: "text" as const };
    expect(openInput(new ElecMap(net), picked, "0")).toBe("mid");
  });

  it("guesses the output of a drawing among its tags, never the input", () => {
    const s = { ...defaultState({ netlist: "", tab: "transfer" } as never), input: "v:Ve" };
    const c = new ElecMap(withPort("R1 Ve n1 1k\nR2 n1 Vs 1k\nC1 Vs 0 1n\n", "Ve"));
    fixSelections(s, c, "0", undefined, true);
    expect(s.output).toBe("Vs");
  });

  it("adds the source before .end, and the open circuit then has a transfer function", () => {
    expect(withPort(`${open}.end\n`, "Ve")).toMatch(/VPORT Ve 0 [^\n]*\n\.end\n$/);
    const c = new ElecMap(withPort(open, "Ve"));
    const { spec } = transferSpec(
      { ...state, input: "v:Ve", outKind: "voltage", outCurrent: "", reference: "" },
      "Ve",
    );
    expect(spec).toEqual({ output: "Vs", input: "VPORT" });
    expect(c.symbolicTransferFunction(spec).toLatex()).toBe(
      String.raw`\frac{1}{1 + C_{1} \left(R_{1} + R_{2}\right) s}`,
    );
  });
});
