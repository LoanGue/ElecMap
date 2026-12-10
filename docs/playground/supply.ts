/**
 * Op-amp supply of the transient: an op-amp drawn or written without rails is
 * taken as wired to ±15 V, and a circuit with no source starts its op-amp
 * outputs at +Vsat, as an exercise does, so that an oscillator leaves its
 * unstable equilibrium. Other analyses keep the ideal, linear op-amp.
 */
import { ElecMap } from "../../src";
import { sourceIds } from "./state";

/** Supply rails of an op-amp given none (V). */
export const SUPPLY = 15;

/**
 * `c` with rails on every op-amp that has none, and with the outputs started at
 * their positive rail when it has no source; `c` itself when nothing changes.
 */
export function supplied(c: ElecMap): ElecMap {
  const json = c.toJSON();
  const start = sourceIds(c).length === 0;
  let changed = false;
  const components = json.components.map((x) => {
    if (x.type !== "opamp" || (x.vpos !== undefined && (x.ic !== undefined || !start))) return x;
    changed = true;
    const rails = x.vpos === undefined ? { vpos: SUPPLY, vneg: -SUPPLY } : {};
    const vpos = x.vpos ?? SUPPLY;
    return { ...x, ...rails, ...(start && x.ic === undefined ? { ic: vpos } : {}) };
  });
  return changed ? new ElecMap({ ...json, components }) : c;
}
