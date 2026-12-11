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

/** A source and `parts - 1` resistors in series: `parts` parts on as many lines. */
function chain(parts: number): string {
  const lines = ["V1 n0 0 1"];
  for (let i = 1; i < parts; i++)
    lines.push(`R${i} n${i - 1} ${i === parts - 1 ? "0" : `n${i}`} 1k`);
  return lines.join("\n");
}

/** A source and `blocks` instances in series of a 4-resistor block: 4 × `blocks` + 1 parts. */
function wide(blocks: number): string {
  let n = ".subckt Q a b\nR1 a m1 1k\nR2 m1 m2 1k\nR3 m2 m3 1k\nR4 m3 b 1k\n.ends\nV1 n0 0 1\n";
  for (let i = 1; i <= blocks; i++) n += `X${i} n${i - 1} ${i === blocks ? "0" : `n${i}`} Q\n`;
  return n;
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
    expect(new ElecMap(chain(10_000)).components()).toHaveLength(10_000);
    expect(new ElecMap(doubling(13)).components()).toHaveLength(8193);
    expect(new ElecMap(wide(2499)).components()).toHaveLength(9997);
  });

  it("rejects a netlist over 10 000 parts", () => {
    const e = err(chain(10_001));
    expect(e.code).toBe("PARSE_ERROR");
    expect(e.message).toBe("Line 10001: the expanded circuit exceeds 10000 parts");
    expect(e.details).toEqual({ line: 10001 });
    // The size is checked before the line is parsed: the limit wins over a syntax error.
    expect(err(`${chain(10_000)}\nR10001 n0`).message).toBe(
      "Line 10001: the expanded circuit exceeds 10000 parts",
    );
  });

  it("counts the parts produced inside subcircuits", () => {
    // 2500 blocks of 4 resistors and the source: R4 of the last block is part 10 001.
    const e = err(wide(2500));
    expect(e.code).toBe("PARSE_ERROR");
    expect(e.message).toBe("Line 5: the expanded circuit exceeds 10000 parts");
    expect(e.details).toEqual({ line: 5 });
  });

  it("stops an exponential expansion early", () => {
    const start = performance.now();
    const e = err(doubling(30));
    expect(performance.now() - start).toBeLessThan(5000);
    expect(e.code).toBe("PARSE_ERROR");
    // The line is the one inside the subcircuit body where the limit is crossed (R1 of S0).
    expect(e.message).toBe("Line 2: the expanded circuit exceeds 10000 parts");
    expect(e.details).toEqual({ line: 2 });
    // Instances holding no part are bounded too (X2 of S1).
    const empty = err(doubling(30, ""));
    expect(empty.code).toBe("PARSE_ERROR");
    expect(empty.message).toBe("Line 5: the expanded circuit exceeds 40000 subcircuit instances");
    expect(empty.details).toEqual({ line: 5 });
  });

  it("does not take an oversized first line for a title", () => {
    const netlist = `Xtop in 0 S30\n${doubling(30).replace("Xtop in 0 S30\n", "")}`;
    expect(err(netlist).message).toBe("Line 3: the expanded circuit exceeds 10000 parts");
  });
});
