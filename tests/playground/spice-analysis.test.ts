import { describe, expect, it } from "vitest";
import { ElecMap } from "../../src";
import { EXAMPLES } from "../../docs/playground/examples";
import { spiceAnalysis } from "../../docs/playground/spice-analysis";
import { defaultState } from "../../docs/playground/state";
import type { State } from "../../docs/playground/state";

/** R = 1k, C = 1u: tau = 1 ms, corner at 159 Hz. */
const RC = new ElecMap("V1 in 0 1\nR1 in out 1k\nC1 out 0 1u\n");
const base: State = {
  ...defaultState(EXAMPLES[0] as (typeof EXAMPLES)[0]),
  output: "out",
  traces: [],
};
const line = (over: Partial<State>, c = RC) => spiceAnalysis(c, { ...base, ...over }, "0");

describe("playground SPICE analysis line", () => {
  it("writes .op for the DC tab", () => {
    expect(line({ tab: "dc" })).toEqual([".op"]);
  });

  it("writes the typed transient times as they are", () => {
    expect(line({ tab: "transient", tStop: "2m", tStep: "1u" })).toEqual([".tran 1u 2m"]);
  });

  it("fills an empty step and stop time as the panel does (#168)", () => {
    expect(line({ tab: "transient", tStop: "2m", tStep: "" })).toEqual([".tran 2u 2m"]);
    expect(line({ tab: "transient", tStop: "", tStep: "" })).toEqual([".tran 5u 5m"]);
    expect(line({ tab: "transient", tStop: "0", tStep: "-1" })).toEqual([".tran 5u 5m"]);
  });

  it("caps the step at the stop time", () => {
    expect(line({ tab: "transient", tStop: "2m", tStep: "5m" })).toEqual([".tran 2m 2m"]);
  });

  it("writes the plotted frequency range when it is on auto (#168)", () => {
    expect(line({ tab: "transfer", fStart: "", fStop: "" })).toEqual([".ac dec 50 1 100k"]);
    expect(line({ tab: "transfer", fStart: "10", fStop: "1Meg" })).toEqual([".ac dec 50 10 1meg"]);
    expect(line({ tab: "impedance", zA: "out", zB: "0", fStart: "", fStop: "" })).toEqual([
      ".ac dec 50 1 100k",
    ]);
  });

  it("falls back to 1 Hz – 1 MHz when the tab cannot be analysed", () => {
    expect(line({ tab: "transfer", output: "nowhere", fStart: "", fStop: "" })).toEqual([
      ".ac dec 50 1 1meg",
    ]);
  });
});
