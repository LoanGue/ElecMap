import { describe, expect, it } from "vitest";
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
    const expected = { euler: 1, gear2: 2, trap: 12 }; // trap: 11 start sub-steps + the regular step
    for (const method of ["euler", "gear2", "trap"] as StepMethod[]) {
      const { model, keys } = decay();
      const grid = regular(0.1, 1000);
      const xs = integrate(model, method, grid, [1], [1], 0.1);
      expect(keys.size).toBe(expected[method]);
      const err = Math.abs((xs[10]?.[0] as number) - Math.exp(-1));
      expect(err).toBeLessThan(method === "euler" ? 2e-2 : 2e-3);
    }
  });

  it("falls back to Euler after a restart or a step growing more than twice", () => {
    const { model, keys } = decay();
    const grid: TimeGrid = { times: [0, 1, 2, 3, 3.5, 5], restart: [false, true, false, false] };
    integrate(model, "gear2", grid, [1], [1], 1);
    // Euler 0→1 and 1→2 (restart), BDF2 2→3 (ω = 1) and 3→3.5 (ω = 0.5), Euler 3.5→5 (ω = 3).
    expect([...keys]).toEqual(["1 1", "1.5 1", `${(1 + 1) / (1.5 * 0.5)} 1`, `${1 / 1.5} 1`]);
  });

  it("differentiates with variable steps, first order after a restart", () => {
    const grid: TimeGrid = { times: [0, 1, 3, 4, 6], restart: [false, false, false, true, false] };
    const xs = grid.times.map((t) => [t * t]);
    const dx = derivatives(xs, grid, [0]).map((d) => d[0] as number);
    [0, 1, 6, 8, 10].forEach((v, k) => expect(dx[k]).toBeCloseTo(v, 12));
  });
});
