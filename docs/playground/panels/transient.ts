/**
 * Transient panel: the stop time, step and method inputs, the voltage and
 * current checkboxes, and the plot of the checked traces over time, built
 * from the circuit and the panel context and returned as HTML. Not pure:
 * `transientPanel` writes the default stop time into `ctx.state.tStop` when
 * the input is empty, so the input shows it.
 */
import type { ElecMap } from "../../../src";
import type { Panel } from "../../site/plot";
import { esc, guarded, option, parseNumber, partName, si, spice } from "../format";
import type { State } from "../state";
import { supplied } from "../supply";
import type { PanelContext } from "./context";

/**
 * The stop time used while the input is empty: five time constants of the
 * slowest pole seen from the first trace (else the output), to one digit; else
 * 10 ms.
 */
export function defaultStop(c: ElecMap, state: State): number {
  try {
    const H = c.transferFunction({ output: state.traces[0] ?? state.output });
    const taus = H.timeConstants().filter((x) => Number.isFinite(x) && x > 0);
    if (taus.length > 0) return Number((5 * Math.max(...taus)).toPrecision(1));
  } catch {
    /* no transfer function */
  }
  return 10e-3;
}

/**
 * The stop time, step and method inputs, then a checkbox per node voltage and
 * per component current (couplings carry none), labelled with the display
 * name from `shown`. `tStop` is the parsed stop time, which gives the step
 * placeholder.
 */
export function transientControls(
  c: ElecMap,
  { state, t, shown }: PanelContext,
  tStop: number,
): string {
  const nodes = c.nodes();
  const ids = c
    .components()
    .filter((x) => x.type !== "coupling")
    .map((x) => x.id);
  const check = (list: string[], key: string, value: string, label: string) =>
    `<label class="pg-check"><input type="checkbox" data-list="${key}" value="${esc(value)}"${
      list.includes(value) ? " checked" : ""
    }>${label}</label>`;
  return `
<div class="pg-controls">
  <label>${t.tStop}<input data-bind="tStop" value="${esc(state.tStop)}" size="7"> s</label>
  <label>${t.tStep}<input data-bind="tStep" placeholder="${spice(tStop / 1000)}" value="${esc(state.tStep)}" size="7"> s</label>
  <label>${t.method}<select data-bind="method">${(["gear2", "trap", "euler"] as const)
    .map((m) => option(m, m, state.method))
    .join("")}</select></label>
</div>
<div class="pg-traces">
  <div><span>${t.voltages}</span>${nodes.map((n) => check(state.traces, "traces", n, `<code>${esc(n)}</code>`)).join("")}</div>
  <div><span>${t.currents}</span>${ids.map((id) => check(state.currents, "currents", id, partName(id, shown))).join("")}</div>
</div>`;
}

/**
 * The Transient tab of `c`. An empty stop time is filled with `defaultStop`
 * (written back to the state, so the input shows it); a step is floored at
 * tStop / 20000. Op-amps run on their supply (`supplied`), noted above the plot.
 * An analysis error shows under the inputs.
 */
export function transientPanel(c: ElecMap, ctx: PanelContext): string {
  const { state, t } = ctx;
  // The linear circuit's time constants; an oscillator has none and gets 10 ms.
  if (state.tStop === "") state.tStop = spice(defaultStop(c, state));
  const tStop = parseNumber(state.tStop) ?? 1e-3;
  const step = parseNumber(state.tStep);
  const controls = transientControls(c, ctx, tStop);
  if (state.traces.length === 0 && state.currents.length === 0) {
    return `${controls}<p class="pg-note">${t.pickTrace}</p>`;
  }
  return controls + guarded(t.error, () => transientPlot(c, ctx, tStop, step));
}

/** The plot of the checked traces from 0 to `tStop`, under the supply note. */
function transientPlot(
  c: ElecMap,
  ctx: PanelContext,
  tStop: number,
  step: number | undefined,
): string {
  const { state, t, figure } = ctx;
  const sim = supplied(c);
  const note = sim === c ? "" : `<p class="pg-note">${t.supplyNote}</p>`;
  const result = sim.transient({
    tStop,
    method: state.method,
    ...(step !== undefined && step > 0 ? { tStep: Math.max(step, tStop / 20000) } : {}),
  });
  const x = result.time;
  const panels: Panel[] = [];
  const units: [string, number][] = [];
  if (state.traces.length > 0) {
    panels.push({
      series: state.traces.map((n) => ({ x, y: result.voltage(n), label: `V(${n})` })),
      yLabel: t.voltageAxis,
    });
    units.push(["V", 4]);
  }
  if (state.currents.length > 0) {
    panels.push({
      series: state.currents.map((id) => ({
        x,
        y: result.current(id),
        label: `I(${esc(ctx.shown?.[id] ?? id)})`,
      })),
      yLabel: t.currentAxis,
    });
    units.push(["A", 4]);
  }
  return `${note}${figure({ xLabel: t.time, xFormat: (v) => si(v, "s", 3), panels }, units)}`;
}
