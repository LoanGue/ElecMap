import { describe, expect, it } from "vitest";
import { ElecMapError } from "../../src/core/errors";
import { derivatives, integrate } from "../../src/analysis/stepping";
import type { StepMethod, StepModel, TimeGrid } from "../../src/analysis/stepping";

/** Scalar model `x' + x = 0`, recording the step matrices `(a, alpha)` it is asked for. */
function decay() {
  const keys = new Set<string>();
  const model: StepModel = {
    solver: (a, alpha) => {
      keys.add(`${a} ${alpha}`);
      return (b) => [(b[0] as number) / (a + alpha)];
    },
    charge: (x) => [...x],
    mulG: (x) => [...x],
    rhsAt: () => [0],
  };
  return { model, keys };
}

const regular = (h: number, n: number): TimeGrid => {
  const times = Array.from({ length: n + 1 }, (_, k) => k * h);
  return { times, restart: times.map(() => false) };
};

describe("step integration", () => {
  it("factorises one matrix per step length on a regular grid", () => {
    const expected = { euler: 1, gear2: 12, trap: 12 }; // 11 start sub-steps + the regular step
    for (const method of ["euler", "gear2", "trap"] as StepMethod[]) {
      const { model, keys } = decay();
      const grid = regular(0.1, 1000);
      const xs = integrate(model, method, grid, [1], [1], 0.1);
      expect(keys.size).toBe(expected[method]);
      const err = Math.abs((xs[10]?.[0] as number) - Math.exp(-1));
      expect(err).toBeLessThan(method === "euler" ? 2e-2 : 2e-3);
    }
  });

  it("restarts with sub-steps and falls back to Euler on a step growing more than twice", () => {
    const run = (restart: boolean[]) => {
      const { model, keys } = decay();
      integrate(model, "gear2", { times: [0, 1, 3, 4, 4.5, 6], restart }, [1], [1], 1);
      return keys;
    };
    const restarted = run([false, true, false, false, false]);
    const plain = run([false, false, false, false, false]);
    // The restart 1→3 opens with an Euler sub-step of 10⁻³·2; without it BDF2 takes ω = 2.
    expect(restarted.has("500 1")).toBe(true);
    expect(plain.has("500 1")).toBe(false);
    expect(plain.has(`${(1 + 4) / (3 * 2)} 1`)).toBe(true);
    // 4.5→6 has ω = 3: Euler, not BDF2.
    expect(plain.has(`${1 / 1.5} 1`)).toBe(true);
    expect(plain.has(`${(1 + 6) / (4 * 1.5)} 1`)).toBe(false);
  });

  it("differentiates with variable steps, first order after a restart", () => {
    const grid: TimeGrid = { times: [0, 1, 3, 4, 6], restart: [false, false, false, true, false] };
    const xs = grid.times.map((t) => [t * t]);
    const dx = derivatives(xs, grid, [0]).map((d) => d[0] as number);
    [0, 1, 6, 8, 10].forEach((v, k) => expect(dx[k]).toBeCloseTo(v, 12));
  });
});

describe("steps that do not converge", () => {
  /**
   * `x' + x = 0` whose solver throws `code` for steps longer than `maxDt`; with `at`, only
   * for the steps that contain that instant, so the halvings stay few.
   */
  const failing = (
    code: "NO_CONVERGENCE" | "SINGULAR_MATRIX",
    maxDt: number,
    at?: number,
  ): StepModel => ({
    solver: (a, alpha) => (b, _guess, t) => {
      const inside = at === undefined || (t - 1 / a < at && at < t);
      if (inside && 1 / a > maxDt) throw new ElecMapError(code, "no step");
      return [(b[0] as number) / (a + alpha)];
    },
    charge: (x) => [...x],
    mulG: (x) => [...x],
    rhsAt: () => [0],
  });
  const grid: TimeGrid = { times: [0, 0.1], restart: [false, false] };

  it("are solved again in halved backward-Euler sub-steps", () => {
    const xs = integrate(failing("NO_CONVERGENCE", 0.01), "trap", grid, [1], [1], 0.1);
    // Four halvings: 16 Euler sub-steps of 0.1/16.
    expect(xs[1]?.[0]).toBeCloseTo((1 + 0.1 / 16) ** -16, 12);
  });

  it("rethrow other errors and give up after 20 halvings", () => {
    const run = (model: StepModel) => () => integrate(model, "euler", grid, [1], [1], 0.1);
    expect(run(failing("SINGULAR_MATRIX", 0.01))).toThrow(
      expect.objectContaining({ code: "SINGULAR_MATRIX" }),
    );
    // The sub-step around t = 0.1/3 is 0.1·2⁻ⁿ after n halvings: it fits under 1.01·0.1·2⁻²⁰
    // at the 20th halving, the last one allowed, but not under 1.01·0.1·2⁻²¹.
    const model = (n: number) => failing("NO_CONVERGENCE", 0.1 * 2 ** -n * 1.01, 0.1 / 3);
    expect(run(model(21))).toThrow(expect.objectContaining({ code: "NO_CONVERGENCE" }));
    expect(integrate(model(20), "euler", grid, [1], [1], 0.1)[1]?.[0]).toBeCloseTo(
      Math.exp(-0.1),
      2,
    );
  });
});

describe("device states around a failed step", () => {
  /**
   * `x' + x = 0` whose solver, like Newton, leaves its state at a divergent iterate (NaN)
   * when a step longer than `maxDt` fails; the state each successful solve starts from is
   * recorded.
   */
  function stateful(maxDt: number, checkpoint: boolean) {
    const state = { v: 0 };
    const seen: number[] = [];
    const model: StepModel = {
      solver: (a, alpha) => (b) => {
        if (1 / a > maxDt) {
          state.v = NaN;
          throw new ElecMapError("NO_CONVERGENCE", "no step");
        }
        seen.push(state.v);
        const x = (b[0] as number) / (a + alpha);
        state.v = x;
        return [x];
      },
      charge: (x) => [...x],
      mulG: (x) => [...x],
      rhsAt: () => [0],
    };
    if (checkpoint) {
      model.checkpoint = () => {
        const saved = state.v;
        return () => (state.v = saved);
      };
    }
    return { model, seen };
  }
  const grid: TimeGrid = { times: [0, 0.1], restart: [false, false] };

  it.each(["euler", "trap"] as StepMethod[])(
    "are restored before every sub-step retry (%s)",
    (method) => {
      const { model, seen } = stateful(0.01, true);
      const xs = integrate(model, method, grid, [1], [1], 0.1);
      expect(xs[1]?.[0]).toBeCloseTo((1 + 0.1 / 16) ** -16, 12);
      expect(seen.every(Number.isFinite)).toBe(true);
    },
  );

  it("are left alone by a model without checkpoint", () => {
    const { model, seen } = stateful(0.01, false);
    integrate(model, "euler", grid, [1], [1], 0.1);
    expect(seen[0]).toBeNaN();
  });
});

describe("trapezoidal steps at a switching", () => {
  /**
   * `x' + x = 0` with a regime: `+` (on a rail) where `rail(x)`. Records the `(a, alpha)`
   * of the solves that end on a grid point: alpha 0.5 is trapezoidal, 1 is BDF2 or Euler.
   */
  function railed(rail: (x: number) => boolean) {
    const ends: string[] = [];
    const model: StepModel = {
      solver: (a, alpha) => (b, _guess, t) => {
        if (Math.abs(t * 10 - Math.round(t * 10)) < 1e-9) ends.push(`${t.toFixed(1)} ${alpha}`);
        return [(b[0] as number) / (a + alpha)];
      },
      charge: (x) => [...x],
      mulG: (x) => [...x],
      rhsAt: () => [0],
      regime: (x) => (rail(x[0] as number) ? "+" : "0"),
    };
    return { model, ends };
  }
  const grid = regular(0.1, 8);

  it("redo a step that reaches a rail with BDF2, and stay on BDF2 there", () => {
    // e^(−t) falls under 0.75 between t = 0.2 and 0.3.
    const { model, ends } = railed((x) => x < 0.75);
    const xs = integrate(model, "trap", grid, [1], [1], 0.1);
    expect(ends.slice(0, 5)).toEqual(["0.1 0.5", "0.2 0.5", "0.3 0.5", "0.3 1", "0.4 1"]);
    expect(ends.slice(5).every((e) => e.endsWith(" 1"))).toBe(true);
    expect(xs[8]?.[0]).toBeCloseTo(Math.exp(-0.8), 2);
  });

  it("restart with trapezoidal sub-steps on the first step back between the rails", () => {
    // On the rail from the start (restart sub-steps of BDF2) until e^(−t) < 0.75.
    const { model, ends } = railed((x) => x > 0.75);
    integrate(model, "trap", grid, [1], [1], 0.1);
    // t = 0.3 is the first point off the rail: the step leaving it restarts, the next ones are trapezoidal.
    expect(ends).toEqual([
      "0.1 1",
      "0.2 1",
      "0.3 1",
      "0.4 0.5",
      "0.5 0.5",
      "0.6 0.5",
      "0.7 0.5",
      "0.8 0.5",
    ]);
  });

  it.each(["gear2", "euler"] as const)("leave %s alone", (method) => {
    // Reaching a rail, and leaving one (where "trap" would restart): same steps as without regime.
    for (const rail of [(x: number) => x < 0.75, (x: number) => x > 0.75]) {
      const { model } = railed(rail);
      const plain: StepModel = { ...model };
      delete plain.regime;
      const xs = integrate(model, method, grid, [1], [1], 0.1);
      expect(xs).toEqual(integrate(plain, method, grid, [1], [1], 0.1));
    }
  });
});
