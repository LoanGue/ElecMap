/**
 * Ports: the named nodes (tags such as `Ve`, `Vs`) offered as transfer input
 * and output, and the implicit source that drives an open input. A textbook
 * schematic marks its input with a tag on a wire instead of a generator; the
 * playground then drives that tag with an ideal source to ground, so the
 * analyses run on the circuit as drawn. Pure functions.
 */
import type { ElecMap } from "../../src";
import { sourceIds, VOLTAGE } from "./state";
import type { State } from "./state";

/** Id of the implicit input source added to the netlist. */
export const PORT = "VPORT";

/** Names given by the drawing to unnamed nodes (`n1`, `n2`…). */
const UNNAMED = /^n\d+$/;

/** Usual names of an input tag and of an output tag. */
const INPUT = /^(ve|vin|v_?in|in|e|input)$/i;
const OUTPUT = /^(vs|vout|v_?out|out|s|output)$/i;

/** The nodes named by hand: all of a netlist's, the tagged ones of a drawing. */
export function taggedNodes(nodes: readonly string[], drawn: boolean): string[] {
  return drawn ? nodes.filter((n) => !UNNAMED.test(n)) : [...nodes];
}

/** Output to pick by default among `nodes`: a usual output name (`Vs`, `out`), else the last. */
export function outputGuess(nodes: readonly string[]): string | undefined {
  return nodes.find((n) => OUTPUT.test(n)) ?? nodes[nodes.length - 1];
}

/**
 * Nodes worth offering in the selects: the tagged ones, or every node while
 * nothing is tagged yet.
 */
export function portNodes(nodes: readonly string[], drawn: boolean): string[] {
  const tagged = taggedNodes(nodes, drawn);
  return tagged.length > 0 ? tagged : [...nodes];
}

/**
 * Node to drive when `circuit` has no independent source: the node picked as
 * input, else a tagged node other than the output: one with a usual input
 * name (`Ve`, `in`) first, any other tag of a drawing next (a tag is drawn on
 * purpose, while every node of a text circuit counts as one). `undefined` when
 * the circuit has its own source or no input: an untagged autonomous circuit
 * (an oscillator) stays undriven.
 */
export function openInput(
  circuit: ElecMap,
  state: Pick<State, "input" | "output" | "mode">,
  ground: string,
): string | undefined {
  if (sourceIds(circuit).length > 0) return undefined;
  const nodes = circuit.nodes();
  const picked = state.input.startsWith(VOLTAGE) ? state.input.slice(VOLTAGE.length) : "";
  if (picked && picked !== ground && nodes.includes(picked)) return picked;
  const free = taggedNodes(nodes, state.mode === "draw").filter(
    (n) => n !== ground && n !== state.output,
  );
  const named = free.find((n) => INPUT.test(n));
  return named ?? (state.mode === "draw" ? free.find((n) => !OUTPUT.test(n)) : undefined);
}

/** Whether the `tab` analysis needs a source: an impedance and a transient run without one. */
export function needsSource(tab: string): boolean {
  return tab !== "impedance" && tab !== "transient";
}

/**
 * Whether changing the `key` select may move the implicit source (it drives
 * the input, chosen apart from the output), so the circuit must be recompiled.
 */
export function movesPort(key: string, port: string | undefined): boolean {
  return port !== undefined && (key === "input" || key === "output");
}

/**
 * `netlist` with the implicit source on `node`: 1 V in AC, a unit step at
 * t = 0 in the transient, 0 V at the operating point.
 */
export function withPort(netlist: string, node: string): string {
  const line = `${PORT} ${node} 0 DC 0 AC 1 PULSE(0 1 0 1n 1n 1e9 2e9)`;
  const added = `* Implicit source driving the input tag\n${line}\n`;
  const end = /^[ \t]*\.end[ \t]*$/im.exec(netlist);
  if (end) return `${netlist.slice(0, end.index)}${added}${netlist.slice(end.index)}`;
  return `${netlist.replace(/\s*$/, "")}\n${added}`;
}
