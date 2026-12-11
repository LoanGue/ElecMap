import { ElecMapError } from "../core/errors";
import type { TimeGrid } from "./stepping";
import type { Signal, WaveformContext } from "./waveforms";

/** Most time points a transient may take, breakpoints included. */
const MAX_POINTS = 1e7;

/** Throws when a transient would take more than {@link MAX_POINTS} time points. */
export function checkPoints(count: number): void {
  if (count > MAX_POINTS)
    throw new ElecMapError("INVALID_ARGUMENT", `Too many time steps (${count})`);
}

/**
 * Times in `(0, tStop)` where a waveform has a corner or a jump: `pulse` edges (every
 * period), `pwl` points, `step` delay, `sine` delay and `exp` delays. A function of
 * time has none: its corners are only met when they fall on the grid.
 */
export function breakpoints(signal: Signal, ctx: WaveformContext): number[] {
  if (typeof signal !== "object") return [];
  const out: number[] = [];
  switch (signal.kind) {
    case "pulse": {
      const td = signal.delay ?? 0;
      const tr = signal.rise || ctx.tStep;
      const tf = signal.fall || ctx.tStep;
      const pw = signal.width ?? ctx.tStop;
      const per = signal.period ?? Infinity;
      const corners = [0, tr, tr + pw, tr + pw + tf];
      const periodic = Number.isFinite(per) && per > 0;
      for (let base = td; base < ctx.tStop; base += per) {
        for (const c of corners) out.push(base + c);
        if (!periodic) break;
        checkPoints(out.length);
      }
      break;
    }
    case "pwl":
      for (const [t] of signal.points) out.push(t);
      break;
    case "step":
      out.push(signal.delay ?? 0);
      break;
    case "sine":
      out.push(signal.delay ?? 0);
      break;
    case "exp": {
      const td1 = signal.td1 ?? 0;
      out.push(td1, signal.td2 ?? td1 + ctx.tStep);
      break;
    }
  }
  return out.filter((t) => t > 0 && t < ctx.tStop);
}

/**
 * Regular grid `k·h` ending on `tStop`, with the breakpoints inserted. A breakpoint within
 * `10⁻⁶·h` of a grid point is merged into it; the integration restarts after each one.
 */
export function timeGrid(h: number, tStop: number, steps: number, breaks: number[]): TimeGrid {
  const tol = 1e-6 * h;
  const sorted = breaks.filter((b) => b > tol && b < tStop - tol).sort((a, b) => a - b);
  const times: number[] = [];
  const restart: boolean[] = [];
  let j = 0;
  for (let k = 0; k <= steps; k++) {
    const t = k === steps ? tStop : k * h;
    let hit = false;
    for (; j < sorted.length && (sorted[j] as number) <= t + tol; j++) {
      const b = sorted[j] as number;
      if (b >= t - tol) hit = true;
      else if (b > (times[times.length - 1] as number) + tol) {
        times.push(b);
        restart.push(true);
      } else restart[restart.length - 1] = true;
    }
    times.push(t);
    restart.push(hit);
  }
  checkPoints(times.length);
  return { times, restart };
}
