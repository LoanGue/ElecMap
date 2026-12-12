import type { MnaSystem } from "../mna/system";
import { opampRails } from "../mna/opamp";

/**
 * Fraction of the half swing past which the output of an op-amp with GBW counts as on a
 * rail: the clamp `ρ(r) = r³²` of the pole drive reaches `1/2` there, so the output
 * switches from its pole `A/(2π·GBW)` to the much faster mode of the clamp.
 */
export const RAIL_EDGE = 2 ** (-1 / 32);

/**
 * Regime of the switching devices at `x`, as a key: for each op-amp with GBW and rails,
 * `-`, `0` or `+` for its output on the low rail, between the rails or on the high rail.
 * Two points with different keys enclose a switching. Returns `undefined` when the
 * circuit has no such device.
 */
export function regimeKey(system: MnaSystem): ((x: readonly number[]) => string) | undefined {
  const outputs = system.nonlinear.flatMap((c) => {
    if (c.type !== "opamp" || c.gbw === undefined) return [];
    const rails = opampRails(c);
    if (!rails) return [];
    return [{ out: system.node(c.nodes[2]), ...rails }];
  });
  if (outputs.length === 0) return undefined;
  return (x) =>
    outputs
      .map(({ out, mid, half }) => {
        const r = ((out < 0 ? 0 : (x[out] as number)) - mid) / half;
        return r > RAIL_EDGE ? "+" : r < -RAIL_EDGE ? "-" : "0";
      })
      .join("");
}
