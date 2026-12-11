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
