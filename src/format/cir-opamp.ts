/**
 * SPICE subcircuit of a finite op-amp, as {@link toCir} and the `.asc` export
 * write it: the same model as the engine (`src/mna/opamp.ts`).
 *
 * @module
 */
import { BLEND, RAIL_POWER } from "../mna/opamp-pole";
import type { ComponentJSON } from "./types";
import { formatSpice as f } from "./units";

type OpAmp = Extract<ComponentJSON, { type: "opamp" }>;

/**
 * Subcircuit of a finite op-amp:
 * - GBW without rails: a transconductance into `R1 = A` and `C1`, one pole at GBW/A;
 * - rails without GBW: `B1 y = mid + half·tanh(A·vd / half)`;
 * - GBW and rails: the pole first, then the rails, without windup ({@link poleThenRails}).
 *
 * An output `ic` (rails only) becomes `.ic V(x)=ic` inside the subcircuit: `x` is
 * the pole node, or with rails alone a node `R1 = 1 Ω` behind `y` that only the
 * initial operating point sees. A `.ic` on the output would do nothing: `E1` drives it.
 */
export function opampSubckt(sub: string, c: OpAmp, gain: number): string[] {
  const pole = c.gbw === undefined ? "" : `, gain-bandwidth ${f(c.gbw)} Hz: one pole at GBW/gain`;
  if (c.vpos === undefined || c.vneg === undefined) {
    return [
      `.subckt ${sub} inp inn out`,
      `* gain ${f(gain)}${pole}`,
      "G1 0 x inp inn 1",
      `R1 x 0 ${f(gain)}`,
      `C1 x 0 ${f(1 / (2 * Math.PI * (c.gbw as number)))}`,
      "E1 out 0 x 0 1",
      ".ends",
    ];
  }
  const rails = `output between ${f(c.vneg)} V and ${f(c.vpos)} V`;
  if (c.gbw === undefined) {
    const [mid, half] = [(c.vpos + c.vneg) / 2, (c.vpos - c.vneg) / 2];
    return [
      `.subckt ${sub} inp inn out`,
      `* gain ${f(gain)}, ${rails}`,
      `B1 y 0 V=${f(mid)}+${f(half)}*tanh(${f(gain / half)}*(V(inp)-V(inn)))`,
      ...(c.ic === undefined ? ["E1 out 0 y 0 1"] : ["R1 y x 1", "E1 out 0 x 0 1"]),
      ...initial(c),
      ".ends",
    ];
  }
  const slew = c.sr === undefined ? "" : `, slew rate ${f(c.sr)} V/s`;
  return [
    `.subckt ${sub} inp inn out`,
    `* gain ${f(gain)}${pole}, then the rails: ${rails}${slew}`,
    ...poleThenRails(c, gain),
    "E1 out 0 x 0 1",
    ...initial(c),
    ".ends",
  ];
}

/** `.ic` line holding the internal node `x` at the output's initial value. */
function initial(c: OpAmp): string[] {
  return c.ic === undefined ? [] : [`.ic V(x)=${f(c.ic)}`];
}

/**
 * Pole drive of `src/mna/opamp-pole.ts` in behavioural sources: the pole is
 * `τ·dV(x)/dt = y − V(x)` (`R1 = 1`, `C1 = τ`), with `y − V(x)` the drive
 * `D = mid + A·vd − V(x)`, first clamped to `±sr·τ` by `D / √(1 + (D/(sr·τ))²)`,
 * then split into rising and falling parts `(D ± √(D² + (BLEND·half)²)) / 2`, each
 * cut by `1 − ρ(±r)` as the output nears its rail (`r = (V(x) − mid) / half`,
 * `ρ(u) = min(u⁺, 1)^32 + 32·(u − 1)⁺`). Inside the rails this is the linear pole;
 * at a rail the drive towards it vanishes, so the output stops without winding up.
 */
function poleThenRails(c: OpAmp, gain: number): string[] {
  const [vpos, vneg] = [c.vpos as number, c.vneg as number];
  const [mid, half] = [(vpos + vneg) / 2, (vpos - vneg) / 2];
  const tau = gain / (2 * Math.PI * (c.gbw as number));
  const drive = `${f(mid)}+${f(gain)}*(V(inp)-V(inn))-V(x)`;
  const limit = c.sr === undefined ? undefined : f(c.sr * tau);
  const rho = (u: string) => `(min(uramp(${u}),1)**${RAIL_POWER}+${RAIL_POWER}*uramp(${u}-1))`;
  return [
    ...(limit === undefined
      ? [`B2 d 0 V=${drive}`]
      : [`B3 e 0 V=${drive}`, `B2 d 0 V=V(e)/sqrt(1+(V(e)/${limit})**2)`]),
    `B4 h 0 V=sqrt(V(d)**2+${f((BLEND * half) ** 2)})`,
    `B5 r 0 V=(V(x)-${f(mid)})/${f(half)}`,
    `B1 y 0 V=V(x)+(V(d)+V(h))/2*(1-${rho("V(r)")})+(V(d)-V(h))/2*(1-${rho("-V(r)")})`,
    "R1 y x 1",
    `C1 x 0 ${f(tau)}`,
  ];
}
