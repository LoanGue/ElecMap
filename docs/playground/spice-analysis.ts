/**
 * The SPICE analysis line written into the `.cir` and `.asc` downloads, for
 * the open tab. An input left on auto gets the value the panel uses, so the
 * line always carries its numbers. Pure: everything comes from the circuit
 * and the state.
 */
import type { ElecMap } from "../../src";
import { frequencyRange } from "./bode";
import { attempt, parseNumber, spice } from "./format";
import { transferSpec } from "./panels/transfer";
import { defaultStop } from "./panels/transient";
import type { State } from "./state";

/** Range used when the tab cannot be analysed: 1 Hz to 1 MHz. */
const FALLBACK = { frequencyRange: (): [number, number] => [1, 1e6] };

/** The number in `text` when it is above zero. */
function positive(text: string): number | undefined {
  const v = parseNumber(text);
  return v !== undefined && v > 0 ? v : undefined;
}

/**
 * The analysis lines of the open tab: `.op`, `.tran` with the stop time and
 * step of the Transient panel (the step at most the stop time), or `.ac`
 * over the plotted frequency range of the Transfer or Impedance panel.
 * `port` is the node of the implicit input source, `ground` the ground node.
 */
export function spiceAnalysis(c: ElecMap, state: State, ground: string, port?: string): string[] {
  switch (state.tab) {
    case "transfer":
    case "impedance": {
      const b = state.zB === ground ? undefined : state.zB;
      const H = attempt(() =>
        state.tab === "transfer"
          ? c.transferFunction(transferSpec(state, port).full)
          : c.impedance(state.zA, b),
      );
      const [fStart, fStop] = frequencyRange(H ?? FALLBACK, state);
      return [`.ac dec 50 ${spice(fStart)} ${spice(fStop)}`];
    }
    case "transient": {
      const tStop = positive(state.tStop) ?? defaultStop(c, state);
      const typed = Math.min(positive(state.tStep) ?? tStop / 1000, tStop);
      const tStep = Math.max(typed, tStop / 20000);
      return [`.tran ${spice(tStep)} ${spice(tStop)}`];
    }
    default:
      return [".op"];
  }
}
