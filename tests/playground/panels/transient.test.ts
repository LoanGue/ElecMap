import { describe, expect, it } from "vitest";
import { ElecMap } from "../../../src";
import type { PlotOptions } from "../../../docs/site/plot";
import type { PanelContext } from "../../../docs/playground/panels/context";
import {
  defaultStop,
  transientControls,
  transientPanel,
} from "../../../docs/playground/panels/transient";
import { EXAMPLES } from "../../../docs/playground/examples";
import { STRINGS } from "../../../docs/playground/i18n";
import type { Lang } from "../../../docs/playground/i18n";
import { defaultState } from "../../../docs/playground/state";
import type { State } from "../../../docs/playground/state";

/** A 1 V step into R = 1k, C = 1u: tau = 1 ms. */
const RC = "V1 in 0 PULSE(0 1 0 1n 1n 1 2)\nR1 in out 1k\nC1 out 0 1u\n";
/** Two RC sections (1k/1u then 10k/1u): time constants 11.1 ms and 0.9 ms. */
const LADDER = "V1 in 0 1\nR1 in a 1k\nC1 a 0 1u\nR2 a out 10k\nC2 out 0 1u\n";
/** Two coupled inductors: the coupling carries no current. */
const COUPLED = "V1 in 0 1\nR1 in a 1k\nL1 a 0 1m\nL2 b 0 1m\nR2 b 0 1k\nK1 L1 L2 0.9\n";
const base = defaultState(EXAMPLES[0] as (typeof EXAMPLES)[0]);

/** The Transient tab of `netlist`, with the arguments given to the figure builder. */
function panel(
  netlist: string,
  over: Partial<State>,
  lang: Lang = "en",
  shown?: Record<string, string>,
) {
  const calls: { options: PlotOptions; units: [string, number][] }[] = [];
  const ctx: PanelContext = {
    state: { ...base, output: "out", tStop: "", tStep: "", currents: [], ...over },
    t: STRINGS[lang],
    selected: undefined,
    ground: "0",
    ...(shown ? { shown } : {}),
    figure: (options, units) => {
      calls.push({ options, units });
      return "FIG";
    },
  };
  return { html: transientPanel(new ElecMap(netlist), ctx), calls, ctx };
}

/** The attribute `attr` of the input bound to `name`. */
const input = (html: string, name: string, attr: string) =>
  new RegExp(`<input data-bind="${name}"[^>]*?${attr}="([^"]*)"`).exec(html)?.[1];

/** The checkboxes of list `key`, the checked ones marked with `*`. */
const checks = (html: string, key: string) =>
  [...html.matchAll(new RegExp(`data-list="${key}" value="([^"]*)"( checked)?>`, "g"))].map((m) =>
    m[2] ? `${m[1]}*` : m[1],
  );

/** The last element of `xs` (the lib is ES2020: no `Array.prototype.at`). */
const lastOf = (xs: readonly number[] | undefined) => xs?.[xs.length - 1];

/** The value of series `k` of plot panel `p` nearest to time `at`. */
function sample(options: PlotOptions | undefined, p: number, k: number, at: number) {
  const series = options?.panels[p]?.series[k];
  const x = [...(series?.x ?? [])];
  let j = 0;
  x.forEach((v, i) => {
    if (Math.abs(v - at) < Math.abs((x[j] ?? 0) - at)) j = i;
  });
  return { t: x[j], y: series?.y[j] };
}

describe("playground transient panel", () => {
  it("plots an RC step reaching 63 % at t = RC", () => {
    const { html, calls } = panel(RC, { traces: ["in", "out"], tStop: "2m" });
    expect(html.endsWith("FIG")).toBe(true);
    expect(calls).toHaveLength(1);
    const options = calls[0]?.options;
    expect(calls[0]?.units).toEqual([["V", 4]]);
    expect(options?.xLabel).toBe("Time (s)");
    expect(options?.xFormat?.(1.2345e-3)).toBe("1.23 ms");
    expect(options?.panels).toHaveLength(1);
    expect(options?.panels[0]?.yLabel).toBe("Voltage (V)");
    expect(options?.panels[0]?.series.map((s) => s.label)).toEqual(["V(in)", "V(out)"]);
    const out = sample(options, 0, 1, 1e-3);
    expect(out.t).toBeCloseTo(1e-3, 9);
    expect(out.y).toBeCloseTo(1 - Math.exp(-1), 3);
    expect(sample(options, 0, 0, 1e-3).y).toBeCloseTo(1, 6);
    expect(lastOf(options?.panels[0]?.series[0]?.x)).toBeCloseTo(2e-3, 9);
  });

  it("powers the op-amps of a circuit with no source and notes it, never for a linear one", () => {
    const astable = "R1 out p 10k\nR2 p 0 10k\nR3 out m 10k\nC1 m 0 100n\nX1 p m out OPAMP\n";
    const { html, calls } = panel(astable, { traces: ["out"], tStop: "5m", tStep: "2u" });
    expect(html).toContain(STRINGS.en.supplyNote);
    const y = Array.from(calls[0]?.options.panels[0]?.series[0]?.y ?? []);
    expect([Math.min(...y), Math.max(...y)]).toEqual([
      expect.closeTo(-15, 2),
      expect.closeTo(15, 2),
    ]);
    expect(panel(RC, { traces: ["out"], tStop: "2m" }).html).not.toContain(STRINGS.en.supplyNote);
  });

  it("adds a current panel in amperes below the voltages", () => {
    const { calls } = panel(RC, { traces: ["out"], currents: ["R1"], tStop: "1m" });
    const options = calls[0]?.options;
    expect(calls[0]?.units).toEqual([
      ["V", 4],
      ["A", 4],
    ]);
    expect(options?.panels[1]?.yLabel).toBe("Current (A)");
    expect(options?.panels[1]?.series.map((s) => s.label)).toEqual(["I(R1)"]);
    expect(sample(options, 1, 0, 1e-3).y).toBeCloseTo(Math.exp(-1) * 1e-3, 6);
  });

  it("plots currents alone in a single panel", () => {
    const { calls } = panel(RC, { traces: [], currents: ["C1", "R1"], tStop: "1m" }, "fr");
    expect(calls[0]?.units).toEqual([["A", 4]]);
    expect(calls[0]?.options.xLabel).toBe("Temps (s)");
    expect(calls[0]?.options.panels.map((p) => p.yLabel)).toEqual(["Courant (A)"]);
    expect(calls[0]?.options.panels[0]?.series.map((s) => s.label)).toEqual(["I(C1)", "I(R1)"]);
  });

  it("asks for a trace and runs nothing when none is ticked", () => {
    const { html, calls } = panel(RC, { traces: [], currents: [] });
    expect(calls).toHaveLength(0);
    expect(html).toContain(`<p class="pg-note">${STRINGS.en.pickTrace}</p>`);
    expect(html).toContain('data-bind="tStop"');
  });

  it("fills an empty stop time with five time constants, written back to the state", () => {
    const { html, ctx, calls } = panel(LADDER, { traces: ["out"] });
    expect(ctx.state.tStop).toBe("60m");
    expect(input(html, "tStop", "value")).toBe("60m");
    expect(input(html, "tStep", "placeholder")).toBe("60u");
    expect(lastOf(calls[0]?.options.panels[0]?.series[0]?.x)).toBeCloseTo(0.06, 9);
  });

  it("keeps an edited stop time and falls back to 1 ms on an unreadable one", () => {
    const edited = panel(RC, { traces: ["out"], tStop: "3m" });
    expect(edited.ctx.state.tStop).toBe("3m");
    expect(input(edited.html, "tStep", "placeholder")).toBe("3u");
    const bad = panel(RC, { traces: ["out"], tStop: "soon" });
    expect(bad.ctx.state.tStop).toBe("soon");
    expect(input(bad.html, "tStop", "value")).toBe("soon");
    expect(input(bad.html, "tStep", "placeholder")).toBe("1u");
    expect(lastOf(bad.calls[0]?.options.panels[0]?.series[0]?.x)).toBeCloseTo(1e-3, 9);
  });

  it("uses the step when positive, floored at tStop / 20000", () => {
    // LADDER has DC sources only: no source breakpoint adds a point to the grid.
    const points = (tStep: string) =>
      panel(LADDER, { traces: ["out"], tStop: "1m", tStep }).calls[0]?.options.panels[0]?.series[0]
        ?.x.length;
    expect(points("")).toBe(1001);
    expect(points("0")).toBe(1001);
    expect(points("100u")).toBe(11);
    expect(points("20n")).toBe(20001);
  });

  it("passes the integration method to the solver", () => {
    const last = (method: State["method"]) =>
      lastOf(
        panel(RC, {
          traces: ["out"],
          tStop: "1m",
          tStep: "100u",
          method,
        }).calls[0]?.options.panels[0]?.series[0]?.y,
      );
    // Exact: 1 − 1/e = 0.6321; gear2 restarts with graded sub-steps after the 1 ns edge.
    expect(last("gear2")).toBeCloseTo(0.6333, 3);
    expect(last("euler")).toBeCloseTo(0.6145, 3);
  });

  it("labels the current boxes and traces with the display names, values kept as ids", () => {
    const shown = { R1: "Rload", C1: "C₁" };
    const { html, calls } = panel(RC, { traces: [], currents: ["R1"], tStop: "1m" }, "en", shown);
    expect(checks(html, "currents")).toEqual(["V1", "R1*", "C1"]);
    expect(html).toContain('value="R1" checked><code title="R1">Rload</code></label>');
    expect(html).toContain('value="V1"><code>V1</code></label>');
    expect(calls[0]?.options.panels[0]?.series[0]?.label).toBe("I(Rload)");
    const plain = panel(RC, { traces: [], currents: ["R1"], tStop: "1m" });
    expect(plain.calls[0]?.options.panels[0]?.series[0]?.label).toBe("I(R1)");
  });

  it("escapes a display name in the boxes and the legend", () => {
    const shown = { R1: "<b>R&1</b>" };
    const { html, calls } = panel(RC, { traces: [], currents: ["R1"], tStop: "1m" }, "en", shown);
    expect(html).toContain('<code title="R1">&lt;b&gt;R&amp;1&lt;/b&gt;</code>');
    expect(html).not.toContain("<b>");
    const label = calls[0]?.options.panels[0]?.series[0]?.label;
    expect(label).toBe("I(&lt;b&gt;R&amp;1&lt;/b&gt;)");
  });
});

describe("playground transient controls", () => {
  const ctx = (over: Partial<State>, lang: Lang = "en"): PanelContext => ({
    state: { ...base, ...over },
    t: STRINGS[lang],
    selected: undefined,
    ground: "0",
    figure: () => "",
  });

  it("ticks the traced nodes and currents, one box per node and component", () => {
    const html = transientControls(
      new ElecMap(RC),
      ctx({ traces: ["out"], currents: ["C1"], tStop: "2m", tStep: "5u", method: "trap" }),
      2e-3,
    );
    expect(checks(html, "traces")).toEqual(["in", "out*"]);
    expect(checks(html, "currents")).toEqual(["V1", "R1", "C1*"]);
    expect(input(html, "tStop", "value")).toBe("2m");
    expect(input(html, "tStep", "value")).toBe("5u");
    expect(input(html, "tStep", "placeholder")).toBe("2u");
    expect(html).toContain(
      '<select data-bind="method"><option value="gear2">gear2</option><option value="trap" selected>trap</option><option value="euler">euler</option></select>',
    );
    expect(html).toContain("<span>Voltages</span>");
    expect(html).toContain("<span>Currents</span>");
  });

  it("offers no current box for a coupling and translates the labels", () => {
    const html = transientControls(
      new ElecMap(COUPLED),
      ctx({ traces: [], currents: [] }, "fr"),
      1e-3,
    );
    expect(checks(html, "currents")).toEqual(["V1", "R1", "L1", "L2", "R2"]);
    expect(html).toContain(`<label>Durée<input data-bind="tStop"`);
    expect(html).toContain("<span>Tensions</span>");
  });

  it("escapes the stop time typed in the input", () => {
    const html = transientControls(new ElecMap(RC), ctx({ tStop: '1m"><b>' }), 1e-3);
    expect(input(html, "tStop", "value")).toBe("1m&quot;&gt;&lt;b&gt;");
  });
});

describe("playground transient default stop time", () => {
  const stop = (netlist: string, traces: string[]) =>
    defaultStop(new ElecMap(netlist), { ...base, output: "out", traces });

  it("takes five times the slowest time constant, to one digit", () => {
    expect(stop(RC.replace("1k", "1.44k"), ["out"])).toBe(0.007);
    expect(stop(LADDER, ["out"])).toBe(0.06);
    expect(stop(LADDER, ["a"])).toBe(0.06);
  });

  it("reads the first trace, else the output", () => {
    expect(stop(RC, [])).toBe(0.005);
    expect(stop(RC, ["in", "out"])).toBe(0.01);
  });

  it("falls back to 10 ms without a transfer function", () => {
    expect(stop("R1 a 0 1k\nC1 a 0 1u\n", ["a"])).toBe(0.01);
  });

  it("shows an analysis error under its inputs, so it can be fixed (#168)", () => {
    const { html } = panel(RC, { traces: ["out"], tStop: "0" });
    expect(input(html, "tStop", "value")).toBe("0");
    expect(html).toContain('class="pg-error"');
    expect(html).toContain("tStop");
  });
});
