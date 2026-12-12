import type { LoadContext } from "./models";

/** Output rails of an op-amp: centre, half swing and open-loop gain. */
export interface Rails {
  mid: number;
  half: number;
  gain: number;
}

/**
 * Smooth clamp `D / √(1 + (D/S)²)` of the pole drive to `±S` (`S = sr·τ`, so that
 * `τ·dV/dt ≤ S` gives `|dV/dt| ≤ sr`), and its derivative; `D` itself without `S`.
 */
function slew(d: number, s: number | undefined): [number, number] {
  if (s === undefined) return [d, 1];
  const u = d / s;
  const k = 1 / Math.sqrt(1 + u * u);
  return [d * k, k * k * k];
}

/** Sharpness of the rail clamp after the pole: `ρ(u) = u^RAIL_POWER`. */
export const RAIL_POWER = 32;
/** Width of the blend between rising and falling drives, relative to the half swing. */
export const BLEND = 0.1;

/** `ρ(u) = max(u, 0)^n`, continued linearly past 1, and its derivative. */
function rail(u: number): [number, number] {
  if (u > 1) return [1 + RAIL_POWER * (u - 1), RAIL_POWER];
  if (u <= 0) return [0, 0];
  const p = u ** (RAIL_POWER - 1);
  return [p * u, RAIL_POWER * p];
}

/**
 * Input `y` of the dominant pole, `V·(1 + s/ωp) = y`. The linear drive
 * `D = mid + A·vd − V` is split smoothly into rising and falling parts
 * `D⁺ + D⁻ = D`, and `y = V + D⁺·(1 − ρ(r)) + D⁻·(1 − ρ(−r))`, `r = (V − mid) / half`.
 * Inside the rails `ρ ≈ 0` and `V·(1 + s/ωp) = mid + A·vd`, the linear model; at a
 * rail the drive towards it vanishes and the output stops there, without winding up.
 * With `limit = sr·τ`, `D` is first clamped by {@link slew}. Returns `y` and its
 * derivatives with respect to `V` and `vd`.
 */
export function poleDrive(
  v: number,
  vd: number,
  { mid, half, gain }: Rails,
  limit?: number,
): { y: number; dv: number; dvd: number } {
  const [d, dk] = slew(mid + gain * vd - v, limit);
  const root = Math.hypot(d, BLEND * half);
  const [up, down] = [(d + root) / 2, (d - root) / 2];
  const sigma = (1 + d / root) / 2;
  const r = (v - mid) / half;
  const [rhoUp, dUp] = rail(r);
  const [rhoDown, dDown] = rail(-r);
  const dd = (sigma * (1 - rhoUp) + (1 - sigma) * (1 - rhoDown)) * dk;
  const dr = -up * dUp + down * dDown;
  return { y: v + up * (1 - rhoUp) + down * (1 - rhoDown), dv: 1 - dd + dr / half, dvd: gain * dd };
}

/**
 * Stamps row `row` of an op-amp with GBW and rails: `w = y − mid`, with `y` from
 * {@link poleDrive}, linearised at the output `v` (the iterate, or a seed).
 * The unknown `w` is offset by `mid` so that it does not sit at 0 V on a rail at
 * 0 V, where the branch tolerance of Newton would be out of reach.
 */
export function loadPole(
  ctx: LoadContext,
  nodes: { ip: number; im: number; out: number },
  row: number,
  rails: Rails,
  v: number,
  limit?: number,
): void {
  const { ip, im, out } = nodes;
  const vd = (ip < 0 ? 0 : (ctx.x[ip] as number)) - (im < 0 ? 0 : (ctx.x[im] as number));
  const { y, dv, dvd } = poleDrive(v, vd, rails, limit);
  ctx.addJ(row, row, 1);
  ctx.addJ(row, out, -dv);
  ctx.addJ(row, ip, -dvd);
  ctx.addJ(row, im, dvd);
  ctx.addB(row, y - rails.mid - dv * v - dvd * vd);
}
