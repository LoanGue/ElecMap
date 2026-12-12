import { ElecMapError } from "../core/errors";
import type { NodeName } from "../format/types";
import { RealLU } from "../math/linear";
import type { LinearForm } from "../mna/models";
import { poleTime } from "../mna/opamp";
import type { MnaSystem, SourceValues } from "../mna/system";
import { operatingPoint } from "./dc";
import { newtonSolve, saveStates } from "./newton";
import { MAX_BISECTIONS, derivatives, integrate } from "./stepping";
import type { Solve, StepModel } from "./stepping";
import { breakpoints, checkPoints, timeGrid } from "./breakpoints";
import { regimeKey } from "./switching";
import type { DeviceStates } from "./newton";
import type { Signal, WaveformContext } from "./waveforms";
import { signalValue, sourceSignal } from "./waveforms";

/** Options for {@link transient}. */
export interface TransientOptions {
  /** Stop time (s). */
  tStop: number;
  /** Time step (s). Default `tStop / 1000`. */
  tStep?: number;
  /** Start time of the recorded output (s, default 0). Earlier steps are simulated but not stored. */
  tStart?: number;
  /**
   * Integration method: `"gear2"` (default, BDF2: second order, no numerical ringing),
   * `"trap"` (trapezoidal: second order, energy preserving, may ring after discontinuities)
   * or `"euler"` (backward Euler: first order, strongly damped).
   */
  method?: "gear2" | "trap" | "euler";
  /**
   * Initial state:
   * - `"op"`: DC operating point with the sources at their `t = 0` value;
   * - `"ic"`: capacitors and inductors start at their `ic` value (0 when absent), like SPICE `UIC`;
   * - `"auto"` (default): `"ic"` if any capacitor or inductor has an `ic`, otherwise `"op"`;
   *   when the circuit has no DC solution (a current source charging a capacitor), `"ic"`.
   */
  initial?: "auto" | "op" | "ic";
  /**
   * Signals overriding independent sources, by id: a waveform description, a
   * constant or any function of time, e.g. `{ V1: (t) => Math.sin(2 * Math.PI * 50 * t) }`.
   */
  inputs?: Record<string, Signal>;
}

/** Result of a transient analysis. */
export class TransientResult {
  /** @internal */
  constructor(
    private readonly system: MnaSystem,
    /** Time points (s). */
    readonly time: readonly number[],
    /** MNA unknown vector at each time point. */
    readonly x: readonly (readonly number[])[],
    /** Time derivative of the unknowns at each time point. */
    private readonly dx: readonly (readonly number[])[],
    private readonly sourceAt: (index: number) => SourceValues,
  ) {}

  private evaluate(form: LinearForm): number[] {
    return this.time.map((_, n) => {
      const x = this.x[n] as readonly number[];
      const dx = this.dx[n] as readonly number[];
      let v = 0;
      for (const t of form.terms) v += t.g * (x[t.index] as number) + t.c * (dx[t.index] as number);
      if (form.sources.length > 0) {
        const values = this.sourceAt(n);
        for (const { id, factor } of form.sources) {
          v += factor * (values(this.system.circuit.component(id)) as number);
        }
      }
      return v;
    });
  }

  /** Voltage `V(a) − V(b)` at every time point (`b` defaults to ground). */
  voltage(a: NodeName, b?: NodeName): number[] {
    return this.evaluate(this.system.voltageForm(a, b));
  }

  /** Current through a component (first node → second node) at every time point. */
  current(id: string): number[] {
    return this.evaluate(this.system.currentForm(id));
  }

  /** Instantaneous power absorbed by a component at every time point (W). */
  power(id: string): number[] {
    const out = this.time.map(() => 0);
    for (const t of this.system.powerTerms(id)) {
      const v = this.evaluate(t.v);
      const i = this.evaluate(t.i);
      v.forEach((vk, k) => (out[k] = (out[k] as number) + vk * (i[k] as number)));
    }
    return out;
  }
}

/**
 * Transient (time-domain) analysis with fixed time step:
 * `C·x'(t) + G·x(t) + f(x(t)) = b(t)`, where `f` is the current of the
 * non-linear devices (none for a linear circuit).
 *
 * The first step uses backward Euler (short Euler then trapezoidal sub-steps for
 * `"trap"`), the following ones the chosen method; the last step ends exactly on
 * `tStop`. For a linear circuit each step matrix is factorised once; otherwise every
 * step is solved by Newton-Raphson, starting from the previous time point.
 *
 * @throws {@link ElecMapError} `NO_CONVERGENCE` if Newton-Raphson fails at a time step
 */
export function transient(system: MnaSystem, options: TransientOptions): TransientResult {
  const { tStop } = options;
  if (!(tStop > 0) || !Number.isFinite(tStop)) {
    throw new ElecMapError("INVALID_ARGUMENT", `tStop must be a finite number > 0 (got ${tStop})`);
  }
  const h = options.tStep ?? tStop / 1000;
  if (!(h > 0) || h > tStop) {
    throw new ElecMapError("INVALID_ARGUMENT", `tStep must be in (0, tStop] (got ${h})`);
  }
  // A last step shorter than 10⁻⁶·h is merged into the previous one.
  const steps = Math.ceil(tStop / h - 1e-6);
  checkPoints(steps);
  const method = options.method ?? "gear2";
  const ctx: WaveformContext = { tStep: h, tStop };
  const n = system.size;

  // Source signals (overrides first).
  const signals = new Map<string, Signal>();
  for (const c of system.circuit.components) {
    if (c.type === "vsource" || c.type === "isource") signals.set(c.id, sourceSignal(c));
  }
  for (const [id, s] of Object.entries(options.inputs ?? {})) {
    const c = system.circuit.component(id);
    if (c.type !== "vsource" && c.type !== "isource") {
      throw new ElecMapError("INVALID_ARGUMENT", `Input "${id}" must be an independent source`, {
        componentId: id,
      });
    }
    signals.set(id, s);
  }
  const valuesAt =
    (t: number): SourceValues =>
    (c) => {
      const s = signals.get(c.id);
      return s === undefined ? 0 : signalValue(s, t, ctx);
    };
  const rhsAt = (t: number) => system.rhs(valuesAt(t)).map((v) => v.re);

  const G = system.G;
  const C = system.C;
  // Stored charge q(x) = C·x + junction charges of the devices.
  const mulC = (x: readonly number[]) => {
    const q = C.map((row) =>
      row.reduce((acc, c, j) => (c === 0 ? acc : acc + c * (x[j] as number)), 0),
    );
    if (system.hasCharges) system.charges(x).forEach((v, i) => (q[i] = (q[i] as number) + v));
    return q;
  };
  const mulG = (x: readonly number[]) =>
    G.map((row) => row.reduce((acc, g, j) => (g === 0 ? acc : acc + g * (x[j] as number)), 0));
  // Linear solver of a step matrix, or Newton-Raphson when the circuit has devices.
  const states: DeviceStates = new Map();
  // `a` is the coefficient of q(x) in the step equation (for the junction charges).
  const solver = (A: number[][], a: number, tolerance?: number): Solve => {
    if (system.linear) {
      const lu = new RealLU(A, tolerance);
      return (b) => lu.solve(b);
    }
    return (b, guess, t) => {
      const r = newtonSolve(system, A, b, guess, states, {}, false, a, t);
      if (!r) {
        throw new ElecMapError("NO_CONVERGENCE", noConvergenceMessage(system, t), { time: t });
      }
      return r.x;
    };
  };
  const combine = (a: number, alpha: number) =>
    G.map((row, i) =>
      row.map((g, j) => a * ((C[i] as readonly number[])[j] as number) + alpha * g),
    );

  // Initial state.
  const hasIc = system.circuit.components.some(
    (c) =>
      (c.type === "capacitor" || c.type === "inductor" || c.type === "opamp") && c.ic !== undefined,
  );
  const auto = options.initial === undefined || options.initial === "auto";
  const initial = auto ? (hasIc ? "ic" : "op") : options.initial;

  let x0: number[];
  let q0: number[]; // q(x) at t = 0
  const start = initial === "op" ? initialOperatingPoint(system, valuesAt(0), auto) : undefined;
  const op = start instanceof ElecMapError ? undefined : start;
  if (op) {
    x0 = [...op];
    q0 = mulC(op);
  } else {
    q0 = initialCharge(system);
    // Consistent x(0+): backward Euler with a vanishing step enforces C·x = q0 and the algebraic equations.
    const eps = h * 1e-6;
    const b0 = rhsAt(0);
    try {
      const solve0 = solver(combine(1 / eps, 1), 1 / eps, 0);
      x0 = solve0(
        b0.map((b, i) => b + (q0[i] as number) / eps),
        new Array<number>(n).fill(0),
        0,
      );
    } catch (e) {
      // Singular without the capacitors either (no C or L in the cut set): the DC diagnosis stands.
      if (
        start instanceof ElecMapError &&
        e instanceof ElecMapError &&
        e.code === "SINGULAR_MATRIX"
      ) {
        throw start;
      }
      throw e;
    }
    q0 = mulC(x0);
  }

  // Step matrices, cached by coefficients: a linear circuit factorises each one once.
  const solvers = new Map<string, Solve>();
  const model: StepModel = {
    solver: (a, alpha) => {
      const key = `${a} ${alpha}`;
      let s = solvers.get(key);
      if (!s) {
        // Bounded: breakpoints off the grid give many step lengths, each with its own matrix.
        if (solvers.size >= 64) solvers.clear();
        solvers.set(key, (s = solver(combine(a, alpha), a)));
      }
      return s;
    },
    charge: mulC,
    mulG,
    rhsAt,
    checkpoint: () => saveStates(states),
  };
  const regime = regimeKey(system);
  if (regime) model.regime = regime;
  // Regular grid ending on tStop, plus the corners of the source waveforms.
  const breaks = [...signals.values()].flatMap((s) => breakpoints(s, ctx));
  const grid = timeGrid(h, tStop, steps, breaks);
  const times = grid.times;
  const xs = integrate(model, method, grid, x0, q0, h);
  const dxs = derivatives(xs, grid, new Array<number>(n).fill(initial === "op" ? 0 : NaN));
  if (initial !== "op" && dxs.length > 1) dxs[0] = [...(dxs[1] as number[])];

  const tStart = options.tStart ?? 0;
  const keep = times.map((t, i) => (t >= tStart - 1e-15 ? i : -1)).filter((i) => i >= 0);
  return new TransientResult(
    system,
    keep.map((i) => times[i] as number),
    keep.map((i) => xs[i] as number[]),
    keep.map((i) => dxs[i] as number[]),
    (idx) => valuesAt(times[keep[idx] as number] as number),
  );
}

/**
 * Message of a step that did not converge even in sub-steps: a smaller `tStep` would only
 * repeat them, so it points at the model instead.
 */
function noConvergenceMessage(system: MnaSystem, t: number): string {
  return (
    `Transient analysis did not converge at t = ${t} s, even in backward-Euler sub-steps ` +
    `down to 2^-${MAX_BISECTIONS} of the time step: a smaller tStep would not help. Check the model: ` +
    `positive feedback without dynamics (an op-amp without GBW), or a missing IC. ` +
    `Non-linear devices: ${system.nonlinear.map((c) => c.id).join(", ")}`
  );
}

/**
 * DC operating point used as initial state. In `"auto"` mode, a circuit with no DC
 * solution (a current source charging a capacitor, the textbook integrator) starts
 * from the `"ic"` state instead: the DC error is returned, to be thrown if that start
 * is singular too.
 */
function initialOperatingPoint(
  system: MnaSystem,
  values: SourceValues,
  auto: boolean,
): number[] | ElecMapError {
  try {
    return [...operatingPoint(system, { values }).x];
  } catch (e) {
    const inconsistent =
      e instanceof ElecMapError && e.code === "SINGULAR_MATRIX" && e.details?.nodes !== undefined;
    if (auto && inconsistent) return e;
    throw e;
  }
}

/** `C·x(0)` built from the capacitor voltages and inductor currents given by their `ic`. */
function initialCharge(system: MnaSystem): number[] {
  const q = new Array<number>(system.size).fill(0);
  const add = (i: number, v: number) => {
    if (i >= 0) q[i] = (q[i] as number) + v;
  };
  for (const c of system.circuit.components) {
    if (c.type === "capacitor" && c.ic) {
      add(system.node(c.nodes[0]), c.value * c.ic);
      add(system.node(c.nodes[1]), -c.value * c.ic);
    } else if (c.type === "inductor" && c.ic) {
      add(system.branch(c.id), -c.value * c.ic);
    } else if (c.type === "opamp" && c.ic !== undefined && c.gbw !== undefined) {
      // Charge of the dominant pole, `Vout/ωp`: the output starts at its IC.
      add(system.branch(c.id), poleTime(c) * c.ic);
    } else if (c.type === "coupling") {
      const [l1, l2] = c.inductors.map((id) => system.circuit.component(id));
      if (l1?.type !== "inductor" || l2?.type !== "inductor") continue;
      const m = c.k * Math.sqrt(l1.value * l2.value);
      if (l2.ic) add(system.branch(l1.id), -m * l2.ic);
      if (l1.ic) add(system.branch(l2.id), -m * l1.ic);
    }
  }
  return q;
}
