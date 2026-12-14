/**
 * Transfer function panel: the input and output selects, H(s) (numeric or
 * literal), the transfer warnings, the metrics and the Bode plot (plain or
 * with its Monte-Carlo envelope). Pure: everything comes from the circuit and
 * the panel context, and the panel is returned as HTML.
 */
import type { CircuitSymbol, ElecMap, OutputSpec, TransferOptions } from "../../../src";
import { bodeControls, bodePlot, metrics } from "../bode";
import { esc, guarded, message, option, partOption } from "../format";
import { PORT, portNodes } from "../ports";
import { sourceIds, VOLTAGE } from "../state";
import type { Strings } from "../i18n";
import type { State } from "../state";
import type { PanelContext } from "./context";
import { monteCarloBode, monteCarloControls } from "./monte-carlo";

/** The state read to build the transfer specification. */
export type TransferInput = Pick<
  State,
  "input" | "outKind" | "output" | "outCurrent" | "reference"
>;

/** The output picked in the controls: a node (against a reference) or a branch current. */
export function outputSpec(state: TransferInput): OutputSpec {
  if (state.outKind === "current") return { current: state.outCurrent };
  return state.reference ? [state.output, state.reference] : state.output;
}

/**
 * The transfer specification: `spec` names the input source (for the literal
 * form), `full` also accepts a node voltage as input, and `node` is that node.
 * An input on the `port` node is its implicit source, so the literal form works.
 */
export function transferSpec(
  state: TransferInput,
  port?: string,
): {
  spec: { output: OutputSpec; input?: string };
  full: TransferOptions;
  node: string;
} {
  const picked = state.input.startsWith(VOLTAGE) ? state.input.slice(VOLTAGE.length) : "";
  const node = picked === port ? "" : picked;
  const source = picked && picked === port ? PORT : node ? "" : state.input;
  const spec = { output: outputSpec(state), ...(source ? { input: source } : {}) };
  const full: TransferOptions = node ? { ...spec, input: { voltage: node } } : spec;
  return { spec, full, node };
}

/**
 * Input, output and reference selects, and the numeric or literal switch.
 * Parts are labelled with their display name from `shown`; values stay ids.
 */
export function transferControls(c: ElecMap, ctx: PanelContext): string {
  const { state, t, ground } = ctx;
  const nodes = portNodes(c.nodes(), ctx.drawn ?? false);
  const ids = c.components().map((x) => x.id);
  return `
<div class="pg-controls">
  <label>${t.input}
    <select data-bind="input">${ctx.port ? "" : option("", `${t.auto}`, state.input)}${sourceIds(c)
      .filter((id) => id !== PORT)
      .map((id) => partOption(id, state.input, ctx.shown))
      .join("")}${nodes
      .filter((n) => n !== state.output)
      .map((n) => option(`${VOLTAGE}${n}`, `V(${n})`, state.input))
      .join("")}</select></label>
  <label>${t.output}
    <select data-bind="outKind">${option("voltage", t.outputVoltage, state.outKind)}${option(
      "current",
      t.outputCurrent,
      state.outKind,
    )}</select>
    ${
      state.outKind === "voltage"
        ? `<select data-bind="output">${nodes.map((n) => option(n, n, state.output)).join("")}</select>`
        : `<select data-bind="outCurrent">${ids.map((id) => partOption(id, state.outCurrent, ctx.shown)).join("")}</select>`
    }</label>
  ${
    state.outKind === "voltage"
      ? `<label>${t.reference}<select data-bind="reference">${option("", ground, state.reference)}${nodes
          .filter((n) => n !== state.output)
          .map((n) => option(n, n, state.reference))
          .join("")}</select></label>`
      : ""
  }
  <div class="pg-seg">
    <button data-literal="0" class="${state.literal ? "" : "on"}">${t.numeric}</button>
    <button data-literal="1" class="${state.literal ? "on" : ""}">${t.literal}</button>
  </div>
</div>`;
}

/**
 * Note listing the symbols merged from parts of one name whose values differ:
 * the literal form takes them equal, at the first part's value.
 */
export function sharedNote(c: ElecMap, symbols: readonly CircuitSymbol[], t: Strings): string {
  const value = (id: string) =>
    (c.toJSON().components.find((x) => x.id === id) as { value?: number })?.value;
  const differ = symbols.filter((s) => s.shared?.some((id) => value(id) !== value(s.id)));
  if (differ.length === 0) return "";
  const list = differ.map((s) => esc([s.id, ...(s.shared ?? [])].join(", "))).join(" ; ");
  return `<p class="pg-note">${t.sharedName}: ${list}</p>`;
}

/** The whole Transfer tab for `c`; an analysis error shows under the selects. */
export function transferPanel(c: ElecMap, ctx: PanelContext): string {
  return transferControls(c, ctx) + guarded(ctx.t.error, () => transferBody(c, ctx));
}

/** H(s), its notes and warnings, the metrics and the Bode plot. */
function transferBody(c: ElecMap, ctx: PanelContext): string {
  const { state, t, figure } = ctx;
  const { spec, full, node } = transferSpec(state, ctx.port);
  const H = c.transferFunction(full);
  const name = state.outKind === "current" ? "\\frac{I(s)}{V_{in}(s)}" : "H(s)";
  let latex = `${name} = ${H.toLatex()}`;
  let literalNote = "";
  if (state.literal && node) {
    literalNote = `<p class="pg-note">${t.literalUnavailable}: V(${esc(node)})</p>`;
  } else if (state.literal) {
    try {
      const sym = c.symbolicTransferFunction({ ...spec, names: ctx.names ?? {} });
      latex = `${name} = ${sym.toLatex()}`;
      literalNote = sharedNote(c, sym.symbols, t);
    } catch (err) {
      literalNote = `<p class="pg-note">${t.literalUnavailable}: ${esc(message(err))}</p>`;
    }
  }
  const warnings = c.transferWarnings(full).map((w) => `<li>${esc(w.message)}</li>`);
  const warnBox = warnings.length
    ? `<div class="pg-warn"><strong>${t.warnings}</strong><ul>${warnings.join("")}</ul></div>`
    : "";
  return `
<div class="pg-math" data-tex="${esc(latex)}"></div>${literalNote}${warnBox}
${metrics(H, t)}
${bodeControls(state, t, monteCarloControls(state, t))}
${state.mc ? monteCarloBode(c, full, H, state, t, figure) : bodePlot(H, state, t, figure)}`;
}
