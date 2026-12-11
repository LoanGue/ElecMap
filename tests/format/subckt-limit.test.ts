import { describe, expect, it } from "vitest";
import { ElecMap } from "../../src/ElecMap";
import type { ElecMapError } from "../../src/core/errors";

/** `levels` subcircuits, each instantiating the previous one twice: 2^levels × `leaf`. */
function doubling(levels: number, leaf = "R1 a b 1k"): string {
  let n = `.subckt S0 a b\n${leaf}\n.ends\n`;
  for (let i = 1; i <= levels; i++) {
    n += `.subckt S${i} a b\nX1 a m S${i - 1}\nX2 m b S${i - 1}\n.ends\n`;
  }
  return `${n}V1 in 0 1\nXtop in 0 S${levels}\n`;
}

const err = (netlist: string) => {
  try {
    new ElecMap(netlist);
  } catch (e) {
    return e as ElecMapError;
  }
  throw new Error("expected an error");
};

describe("subcircuit expansion size", () => {
  it("builds a long series chain without overflowing the stack", () => {
    // The node union-find used to recurse once per node of the chain.
    const lines = ["V1 n0 0 1"];
    for (let i = 1; i < 10_000; i++)
      lines.push(`R${i} n${i - 1} ${i === 9_999 ? "0" : `n${i}`} 1k`);
    expect(new ElecMap(lines.join("\n")).components()).toHaveLength(10_000);
    expect(new ElecMap(doubling(13)).components()).toHaveLength(8193);
  });
});
