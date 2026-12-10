/**
 * What every analysis panel reads from the page: the state, the strings, the
 * selected component, the ground name and the figure builder. The page builds
 * it on each render; panels never read the DOM.
 */
import type { Figure } from "../bode";
import type { Strings } from "../i18n";
import type { State } from "../state";

export interface PanelContext {
  state: State;
  t: Strings;
  /** Id of the component selected on the schematic, if any. */
  selected: string | undefined;
  /** Name of the ground node of the current circuit. */
  ground: string;
  /** Builds a plot and registers it for the cursor. */
  figure: Figure;
  /** Node driven by the implicit input source, when the circuit has no source of its own. */
  port?: string | undefined;
  /** LaTeX symbol of the renamed parts, by id, for the literal forms (`symbolNames`). */
  names?: Readonly<Record<string, string>>;
  /**
   * Display name of each drawn part, by SPICE id (`displayNames`): the panels
   * show it, with the id as a tooltip. Without it they show the ids.
   */
  shown?: Readonly<Record<string, string>>;
  /** Whether the circuit comes from the drawing (selects then offer its tags only). */
  drawn?: boolean;
}
