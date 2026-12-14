import { describe, expect, it } from "vitest";
import { ElecMap } from "../../../src";
import type { PlotOptions } from "../../../docs/site/plot";
import type { PanelContext } from "../../../docs/playground/panels/context";
import {
  outputSpec,
  transferControls,
  transferPanel,
  transferSpec,
} from "../../../docs/playground/panels/transfer";
import { EXAMPLES } from "../../../docs/playground/examples";
import { STRINGS } from "../../../docs/playground/i18n";
import { defaultState } from "../../../docs/playground/state";
import type { State } from "../../../docs/playground/state";

const t = STRINGS.en;
const RC = "V1 in 0 1\nR1 in out 1k\nC1 out 0 1u\n";
const SCHMITT = "V1 n1 0 1\nR3 in n1 1k\nX1 n2 in out OPAMP\nR2 n2 out 1k\nR1 n2 0 1k\n";
/** Two sources: no automatic input, so only a node-voltage input (`full`) works. */
const TWO_SOURCES = "V1 x 0 1\nV2 y 0 1\nR0 x in 1k\nR2 y in 1k\nR1 in out 1k\nC1 out 0 1u\n";
const DIODE = "V1 in 0 1\nR1 in out 1k\nD1 out 0 D\n.model D D\n";
const base: State = { ...defaultState(EXAMPLES[0] as (typeof EXAMPLES)[0]), output: "out" };

/** The Transfer tab of `netlist`, with the options given to the figure builder. */
function panel(
  over: Partial<State> = {},
  netlist = RC,
  ground = "0",
  names?: Record<string, string>,
) {
  const calls: PlotOptions[] = [];
  const ctx: PanelContext = {
    state: { ...base, ...over },
    t,
    selected: undefined,
    ground,
    ...(names ? { names } : {}),
    figure: (o) => {
      calls.push(o);
      return "FIG";
    },
  };
  return { html: transferPanel(new ElecMap(netlist), ctx), calls };
}

/** The LaTeX given to KaTeX. */
const tex = (html: string) => /data-tex="([^"]*)"/.exec(html)?.[1];

describe("playground transfer panel", () => {
  it("reads the output as a node, a node pair or a branch current", () => {
    const pick = { input: "", output: "out", outCurrent: "R1", reference: "" };
    expect(outputSpec({ ...pick, outKind: "voltage" })).toBe("out");
    expect(outputSpec({ ...pick, outKind: "voltage", reference: "in" })).toEqual(["out", "in"]);
    expect(outputSpec({ ...pick, outKind: "current", reference: "in" })).toEqual({
      current: "R1",
    });
  });

  it("takes a source or a node voltage as input, the literal form only a source", () => {
    const pick = { outKind: "voltage", output: "out", outCurrent: "", reference: "" } as const;
    expect(transferSpec({ ...pick, input: "V1" })).toEqual({
      spec: { output: "out", input: "V1" },
      full: { output: "out", input: "V1" },
      node: "",
    });
    expect(transferSpec({ ...pick, input: "v:in" })).toEqual({
      spec: { output: "out" },
      full: { output: "out", input: { voltage: "in" } },
      node: "in",
    });
    expect(transferSpec({ ...pick, input: "" }).spec).toEqual({ output: "out" });
  });

  it("renders H(s), the input select and a Bode plot for an RC", () => {
    const { html, calls } = panel({ literal: false });
    expect(tex(html)).toBe("H(s) = \\frac{1}{1 + 0.001\\,s}");
    expect(html).toContain('<select data-bind="input">');
    expect(html).toContain('<option value="V1">V1</option>');
    expect(html).toContain('<option value="v:in">V(in)</option>');
    expect(html).not.toContain('value="v:out"');
    expect(html).toContain('<option value="out" selected>out</option>');
    expect(html).toContain('class="pg-metrics"');
    expect(html).toContain('data-bind="fStart"');
    expect(html).toContain("FIG");
    expect(calls).toHaveLength(1);
    expect(html).not.toContain("pg-warn");
  });

  it("names the reference select after the circuit ground", () => {
    const { html } = panel({}, RC, "gnd");
    expect(html).toMatch(/data-bind="reference"><option value="" selected>gnd<\/option>/);
  });

  it("offers every node but the output as reference", () => {
    const { html } = panel({ output: "out" });
    const reference = /data-bind="reference">(.*?)<\/select>/s.exec(html)?.[1] ?? "";
    expect(reference).toContain('<option value="in">in</option>');
    expect(reference).not.toContain('value="out"');
  });

  it("switches to a branch current, without a reference", () => {
    const { html } = panel({ outKind: "current", outCurrent: "R1" });
    expect(tex(html)).toMatch(/^\\frac\{I\(s\)\}\{V_\{in\}\(s\)\} = /);
    expect(html).toContain('<select data-bind="outCurrent">');
    expect(html).not.toContain('data-bind="reference"');
  });

  it("opens on the literal form, the numeric one a click away", () => {
    const html = panel({ input: "V1" }).html;
    expect(tex(html)).toBe("H(s) = \\frac{1}{1 + R_{1} C_{1} s}");
    expect(html).toContain('data-literal="1" class="on"');
    expect(html).toContain('data-literal="0" class=""');
    const numeric = panel({ literal: false }).html;
    expect(numeric).toContain('data-literal="0" class="on"');
    expect(numeric).toContain('data-literal="1" class=""');
  });

  it("writes the display names, merging equal ones, and flags merged parts of different values", () => {
    const sk = "V1 in 0 AC 1\nR1 in a 10k\nR2 a b 10k\nC1 a out 10n\nC2 b 0 10n\nE1 out 0 b 0 1\n";
    const names = { R1: "R", R2: "R", C1: "C", C2: "C" };
    const html = panel({ input: "V1" }, sk, "0", names).html;
    expect(tex(html)).toBe(
      "H(s) = \\frac{A_{E1}}{1 + R C \\left(3 - A_{E1}\\right) s + R^{2} C^{2} s^{2}}",
    );
    expect(html).not.toContain(t.sharedName);
    const uneven = panel({ input: "V1" }, sk.replace("R2 a b 10k", "R2 a b 22k"), "0", names);
    expect(uneven.html).toContain(`${t.sharedName}: R1, R2</p>`);
  });

  it("shows the literal form, or why it is unavailable", () => {
    const literal = panel({ literal: true, input: "V1" }).html;
    expect(tex(literal)).toMatch(/^H\(s\) = .*R_\{1\}/);
    expect(literal).toContain('data-literal="1" class="on"');
    const node = panel({ literal: true, input: "v:in" }).html;
    expect(node).toContain(`${t.literalUnavailable}: V(in)`);
    expect(tex(node)).toBe(tex(panel({ input: "v:in" }).html));
    const nonLinear = panel({ literal: true, input: "V1" }, DIODE).html;
    expect(nonLinear).toContain(
      `${t.literalUnavailable}: Symbolic analysis of a non-linear circuit (D1)`,
    );
    expect(tex(nonLinear)).toBe(tex(panel({ literal: false, input: "V1" }, DIODE).html));
  });

  it("lists the transfer warnings", () => {
    const { html } = panel({}, SCHMITT);
    expect(html).toContain(`<div class="pg-warn"><strong>${t.warnings}</strong><ul><li>`);
  });

  it("checks the warnings against a node-voltage input", () => {
    expect(panel({ input: "v:in" }, TWO_SOURCES).html).not.toContain("pg-warn");
  });

  it("draws the Monte-Carlo envelope of a node-voltage input", () => {
    const { html, calls } = panel({ mc: true, runs: "5", input: "v:in" }, TWO_SOURCES);
    expect(html).not.toContain("pg-error");
    expect(calls[0]?.panels[0]?.bands).toHaveLength(1);
  });

  it("draws the Monte-Carlo envelope when it is on", () => {
    const { html, calls } = panel({ mc: true, runs: "5" });
    expect(html).toContain('data-bind="tolR"');
    expect(html).toContain("pg-mc-stats");
    expect(calls[0]?.panels[0]?.bands).toHaveLength(1);
  });

  it("labels the source and current options with the display names, values kept as ids", () => {
    const ctx = (over: Partial<State>, shown?: Record<string, string>): PanelContext => ({
      state: { ...base, ...over },
      t,
      selected: undefined,
      ground: "0",
      figure: () => "",
      ...(shown ? { shown } : {}),
    });
    const shown = { V1: "Vin", R1: "Rload", C1: "C₁" };
    const input = transferControls(new ElecMap(RC), ctx({ input: "V1" }, shown));
    expect(input).toContain('<option value="V1" selected title="V1">Vin</option>');
    const current = transferControls(
      new ElecMap(RC),
      ctx({ outKind: "current", outCurrent: "R1" }, shown),
    );
    expect(current).toContain('<option value="R1" selected title="R1">Rload</option>');
    expect(current).toContain('<option value="C1" title="C1">C₁</option>');
    const plain = transferControls(new ElecMap(RC), ctx({ outKind: "current", outCurrent: "R1" }));
    expect(plain).toContain('<option value="R1" selected>R1</option>');
  });

  it("keeps its selects above an analysis error (#168)", () => {
    const { html } = panel({ output: "nowhere" });
    expect(html).toContain('<select data-bind="output"');
    expect(html).toContain('class="pg-error"');
  });
});
