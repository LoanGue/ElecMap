import { describe, expect, it } from "vitest";
import { fromCircuit } from "../../docs/playground/circuit-import";
import { EXAMPLES } from "../../docs/playground/examples";
import { unfaithfulParts } from "../../docs/playground/import-guard";
import { toNetlist } from "../../docs/playground/netlist";
import { ElecMap } from "../../src";

/** Parts lost when the text goes through the drawing and back. */
const lost = (text: string): string[] => {
  const source = new ElecMap(text);
  return unfaithfulParts(source, new ElecMap(toNetlist(fromCircuit(source))));
};

const guard = (a: string, b: string): string[] => unfaithfulParts(new ElecMap(a), new ElecMap(b));

const DIVIDER = "V1 a 0 1\nR1 a b 1k\nR2 b 0 1k\n";

describe("unfaithfulParts", () => {
  it.each(EXAMPLES.map((e) => [e.id, e.netlist] as const))("passes the %s example", (_id, text) => {
    expect(lost(text)).toEqual([]);
  });

  it.each([
    ["renamed numbered nodes", "V1 1 0 DC 5\nR1 1 2 1k\nR2 2 0 1k\n"],
    ["a coupling", "V1 in 0 AC 1\nL1 in 0 1m\nL2 out 0 1m\nK1 L1 L2 0.9\nR1 out 0 1k\n"],
    ["a controlled source", "V1 in 0 1\nE1 out 0 in 0 2\nR1 out 0 1k\n"],
    [
      "a current-controlled source",
      "V1 in 0 1\nVs in a 0\nR1 a 0 1k\nF1 0 out Vs 2\nR2 out 0 1k\n",
    ],
    ["a flattened subcircuit", ".subckt div a b\nR1 a b 1k\n.ends\nV1 in 0 1\nX1 in 0 div\n"],
  ])("passes %s", (_what, text) => {
    expect(lost(text)).toEqual([]);
  });

  it("reports a separate MOSFET bulk, wherever the part stands", () => {
    const model = ".model NMOD NMOS(VTO=1)\n";
    expect(lost(`V1 d 0 5\nV2 g 0 2\nVb b 0 -1\nM1 d g 0 b NMOD\n${model}`)).toEqual(["M1"]);
    expect(lost(`M1 d g 0 b NMOD\nV1 d 0 5\nV2 g 0 2\nVb b 0 -1\n${model}`)).toEqual(["M1"]);
  });

  it("accepts any node names under one correspondence", () => {
    expect(guard(DIVIDER, "V1 x 0 1\nR1 x y 1k\nR2 y 0 1k\n")).toEqual([]);
  });

  it("reports a part on another node", () => {
    expect(guard(DIVIDER, "V1 a 0 1\nR1 a b 1k\nR2 a 0 1k\n")).toEqual(["R2"]);
  });

  it("reports a node merged with ground", () => {
    expect(guard(DIVIDER, "V1 a 0 1\nR1 a 0 1k\nR2 0 0 1k\n")).toEqual(["R1", "R2"]);
  });

  it("reports missing parts, then extra ones", () => {
    expect(guard(DIVIDER, "V1 a 0 1\nR1 a b 1k\nR3 b 0 1k\n")).toEqual(["R2", "R3"]);
  });

  it("reports a changed controlling source", () => {
    const cccs = (control: string) =>
      `V1 in 0 1\nVs in a 0\nVt a b 0\nR1 b 0 1k\nF1 0 out ${control} 2\nR2 out 0 1k\n`;
    expect(guard(cccs("Vs"), cccs("Vt"))).toEqual(["F1"]);
  });

  it("matches part ids whatever their case", () => {
    expect(guard(DIVIDER, "v1 a 0 1\nr1 a b 1k\nR2 b 0 1k\n")).toEqual([]);
  });

  it("reports a coupling moved to other inductors", () => {
    const coupled = (pair: string) =>
      `V1 in 0 AC 1\nL1 in 0 1m\nL2 out 0 1m\nL3 out 0 1m\nK1 ${pair} 0.9\nR1 out 0 1k\n`;
    expect(guard(coupled("L1 L2"), coupled("L1 L2"))).toEqual([]);
    expect(guard(coupled("L1 L2"), coupled("L1 L3"))).toEqual(["K1"]);
  });
});
