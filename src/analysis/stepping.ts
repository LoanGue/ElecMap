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

/**
 * Integrates `dq(x)/dt + G·x (+ f(x)) = b(t)` from `x0` over the grid and returns `x` at
 * every time point. Each step uses its real length (`h` when it differs from it by
 * rounding only, so a regular grid reuses one factorisation).
 *
 * A start or restart takes a backward Euler step. `"gear2"` uses the variable-step BDF2 formula, and
 * falls back to backward Euler when the step grows by more than {@link MAX_BDF2_RATIO}.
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
  const euler = (t: number, dt: number, x: number[], q: number[]) =>
    model.solver(1 / dt, 1)(
      model.rhsAt(t).map((b, i) => b + (q[i] as number) / dt),
      x,
      t,
    );
  const trap = (t0: number, t: number, dt: number, x: number[], q: number[]) => {
    const b0 = model.rhsAt(t0);
    const gx = model.mulG(x);
    const rhs = model
      .rhsAt(t)
      .map((b, i) => 0.5 * (b + (b0[i] as number) - (gx[i] as number)) + (q[i] as number) / dt);
    return model.solver(1 / dt, 0.5)(rhs, x, t);
  };
  const bdf2 = (t: number, dt: number, w: number, x: number[], q: number[], qp: number[]) => {
    const rhs = model
      .rhsAt(t)
      .map(
        (b, i) => b + ((1 + w) * (q[i] as number) - ((w * w) / (1 + w)) * (qp[i] as number)) / dt,
      );
    return model.solver((1 + 2 * w) / ((1 + w) * dt), 1)(rhs, x, t);
  };

  const xs = [x0];
  const qs = [q0];
  let dtPrev = 0;
  for (let k = 1; k < times.length; k++) {
    const t0 = times[k - 1] as number;
    const t = times[k] as number;
    const raw = t - t0;
    const dt = Math.abs(raw - h) <= 1e-9 * h ? h : raw;
    const x = xs[k - 1] as number[];
    const q = qs[k - 1] as number[];
    const start = k === 1 || (restart[k - 1] ?? false);
    let next: number[];
    if (method === "trap" && !start) {
      next = trap(t0, t, dt, x, q);
    } else if (method === "gear2" && !start && dt <= MAX_BDF2_RATIO * dtPrev) {
      next = bdf2(t, dt, dt / dtPrev, x, q, qs[k - 2] as number[]);
    } else {
      next = euler(t, dt, x, q);
    }
    xs.push(next);
    qs.push(model.charge(next));
    dtPrev = dt;
  }
  return xs;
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
