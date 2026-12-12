import { ElecMapError } from "../core/errors";

/** Solves one step equation: right-hand side, Newton guess, time. */
export type Solve = (b: number[], guess: readonly number[], t: number) => number[];

/** What the integrator needs from the circuit. */
export interface StepModel {
  /** Solver of `a·q(x) + alpha·G·x (+ f(x)) = rhs`. */
  solver(a: number, alpha: number): Solve;
  /** Stored charge `q(x)`. */
  charge(x: readonly number[]): number[];
  /** `G·x`. */
  mulG(x: readonly number[]): number[];
  /** Source vector `b(t)`. */
  rhsAt(t: number): number[];
  /**
   * Saves the device states (junction voltages, op-amp counters) that a solve updates in
   * place, and returns their restore: a failed solve leaves them at its divergent iterate.
   * Omitted by a model without such states.
   */
  checkpoint?(): () => void;
  /**
   * Regime of the switching devices at `x` (op-amp outputs on a rail or not), as a key; a
   * step whose ends have different keys contains a switching. Omitted without such devices.
   */
  regime?(x: readonly number[]): string;
}

/** Time points of a transient and the points after which the integration restarts. */
export interface TimeGrid {
  times: number[];
  /** `restart[k]`: the step leaving `times[k]` must not use the points before it. */
  restart: boolean[];
}

/** Integration method of {@link integrate}. */
export type StepMethod = "gear2" | "trap" | "euler";

/** Largest step ratio `hₙ₊₁/hₙ` for which variable-step BDF2 stays zero-stable (bound 1 + √2). */
const MAX_BDF2_RATIO = 2;
/** Halvings of a step that does not converge, down to `2⁻²⁰` of it. */
export const MAX_BISECTIONS = 20;

const noConvergence = (e: unknown) => e instanceof ElecMapError && e.code === "NO_CONVERGENCE";

/**
 * Fractions of the step reached by the sub-steps of a (re)start: a backward Euler sub-step
 * to `10⁻³`, then sub-steps of the method doubling up to `0.512`, then the rest.
 */
const START = Array.from({ length: 10 }, (_, i) => 1e-3 * 2 ** i);

/**
 * Integrates `dq(x)/dt + G·x (+ f(x)) = b(t)` from `x0` over the grid and returns `x` at
 * every time point. Each step uses its real length (`h` when it differs from it by
 * rounding only, so a regular grid reuses one factorisation).
 *
 * A start or restart (`"trap"`, `"gear2"`) takes the sub-steps of {@link START}, which are
 * not stored: the Euler sub-step makes the state consistent after a discontinuity, and the
 * short sub-steps of the method resolve fast transients, which a trapezoidal step much
 * longer than their time constant turns into ringing. A full Euler step would damp them
 * too, but its first-order error leaves an LC tank with only `1/(1 + (ω₀h)²)` of its
 * energy, and repeated at every breakpoint it dominates the error of `"gear2"`.
 * `"gear2"` uses the variable-step BDF2 formula, and falls back to backward Euler when the
 * step grows by more than {@link MAX_BDF2_RATIO}.
 *
 * A step whose Newton solve does not converge (a regenerative switching faster than the
 * step) is retried with backward Euler, halved up to {@link MAX_BISECTIONS} times, from
 * the device states restored by {@link StepModel.checkpoint}.
 *
 * With {@link StepModel.regime}, `"trap"` damps the switchings: the clamp of a rail is a
 * mode much faster than the step, which the trapezoidal rule (A-stable, not L-stable)
 * leaves ringing. A step that starts on a rail, or whose trapezoidal result lands in
 * another regime, takes the BDF2 formula (second order, L-stable) instead; the first step
 * back between the rails restarts with the sub-steps of {@link START}, which resolve the
 * fast closed-loop mode that leaving the rail excites.
 */
export function integrate(
  model: StepModel,
  method: StepMethod,
  grid: TimeGrid,
  x0: number[],
  q0: number[],
  h: number,
): number[][] {
  const { times, restart } = grid;
  const xs = [x0];
  const qs = [q0];
  let dtPrev = 0;
  let damped = false; // the previous step of "trap" was damped at a rail (see StepModel.regime)
  for (let k = 1; k < times.length; k++) {
    const t0 = times[k - 1] as number;
    const t = times[k] as number;
    const raw = t - t0;
    const dt = Math.abs(raw - h) <= 1e-9 * h ? h : raw;
    const x = xs[k - 1] as number[];
    const q = qs[k - 1] as number[];
    const start = k === 1 || (restart[k - 1] ?? false);
    const regime = method === "trap" ? model.regime : undefined;
    const before = regime?.(x);
    const onRail = before !== undefined && /[+-]/.test(before);
    let switched = false;
    const restore = model.checkpoint?.();
    const smooth = () =>
      !start && dt <= MAX_BDF2_RATIO * dtPrev
        ? bdf2(model, t, dt, dt / dtPrev, x, q, qs[k - 2] as number[])
        : euler(model, t, dt, x, q);
    const step = () => {
      if (method === "euler") return euler(model, t, dt, x, q);
      if (start || (damped && !onRail))
        return restartStep(model, onRail ? "gear2" : method, t0, t, dt, x, q);
      if (method === "gear2" || onRail) return smooth();
      const next = trap(model, t0, t, dt, x, q);
      if (regime?.(next) === before) return next;
      // Across a switching: redone from the restored device states.
      switched = true;
      restore?.();
      return smooth();
    };
    let next: number[];
    try {
      next = step();
    } catch (e) {
      // A switching (positive feedback) faster than the step: resolve it in sub-steps.
      if (!noConvergence(e)) throw e;
      restore?.();
      next = bisect(model, t0, t, x, q, 0);
      switched = true;
    }
    damped = regime !== undefined && (onRail || switched);
    xs.push(next);
    qs.push(model.charge(next));
    dtPrev = dt;
  }
  return xs;
}

/** Backward Euler step to `t`. */
function euler(model: StepModel, t: number, dt: number, x: number[], q: number[]): number[] {
  return model.solver(1 / dt, 1)(
    model.rhsAt(t).map((b, i) => b + (q[i] as number) / dt),
    x,
    t,
  );
}

/** Trapezoidal step from `t0` to `t`. */
function trap(model: StepModel, t0: number, t: number, dt: number, x: number[], q: number[]) {
  const b0 = model.rhsAt(t0);
  const gx = model.mulG(x);
  const rhs = model
    .rhsAt(t)
    .map((b, i) => 0.5 * (b + (b0[i] as number) - (gx[i] as number)) + (q[i] as number) / dt);
  return model.solver(1 / dt, 0.5)(rhs, x, t);
}

/** Variable-step BDF2 step to `t`, `w` the ratio of this step to the previous one. */
function bdf2(
  model: StepModel,
  t: number,
  dt: number,
  w: number,
  x: number[],
  q: number[],
  qp: number[],
): number[] {
  const rhs = model
    .rhsAt(t)
    .map((b, i) => b + ((1 + w) * (q[i] as number) - ((w * w) / (1 + w)) * (qp[i] as number)) / dt);
  return model.solver((1 + 2 * w) / ((1 + w) * dt), 1)(rhs, x, t);
}

/** A (re)start step: the unstored sub-steps of {@link START}, then the rest of the step. */
function restartStep(
  model: StepModel,
  method: "trap" | "gear2",
  t0: number,
  t: number,
  dt: number,
  x: number[],
  q: number[],
): number[] {
  let f = START[0] as number;
  let hPrev = f * dt;
  let qPrev = q;
  let next = euler(model, t0 + hPrev, hPrev, x, q);
  for (const g of [...START.slice(1), 1]) {
    const tg = g === 1 ? t : t0 + g * dt;
    const qg = model.charge(next);
    const hg = (g - f) * dt;
    next =
      method === "trap"
        ? trap(model, t0 + f * dt, tg, hg, next, qg)
        : bdf2(model, tg, hg, hg / hPrev, next, qg, qPrev);
    [hPrev, qPrev, f] = [hg, qg, g];
  }
  return next;
}

/**
 * Backward Euler over `[t0, t]`, halving the steps that do not converge. Each half starts
 * from the device states saved before the failed attempt.
 */
function bisect(
  model: StepModel,
  t0: number,
  t: number,
  x: number[],
  q: number[],
  depth: number,
): number[] {
  const restore = model.checkpoint?.();
  try {
    return euler(model, t, t - t0, x, q);
  } catch (e) {
    if (!noConvergence(e) || depth >= MAX_BISECTIONS) throw e;
    restore?.();
    const tm = (t0 + t) / 2;
    const xm = bisect(model, t0, tm, x, q, depth + 1);
    return bisect(model, tm, t, xm, model.charge(xm), depth + 1);
  }
}

/**
 * Time derivative of the unknowns at every point, by backward differences: second order
 * (variable-step) from the third point on, first order on the step after a (re)start.
 */
export function derivatives(xs: number[][], grid: TimeGrid, first: number[]): number[][] {
  const { times, restart } = grid;
  return xs.map((x, k) => {
    if (k === 0) return first;
    const t = times[k] as number;
    const t1 = times[k - 1] as number;
    const prev = xs[k - 1] as number[];
    const h1 = t - t1;
    if (k === 1 || restart[k - 1]) return x.map((v, i) => (v - (prev[i] as number)) / h1);
    const h0 = t1 - (times[k - 2] as number);
    const prev2 = xs[k - 2] as number[];
    const c2 = (2 * h1 + h0) / (h1 * (h0 + h1));
    const c1 = (h0 + h1) / (h0 * h1);
    const c0 = h1 / (h0 * (h0 + h1));
    return x.map((v, i) => c2 * v - c1 * (prev[i] as number) + c0 * (prev2[i] as number));
  });
}
