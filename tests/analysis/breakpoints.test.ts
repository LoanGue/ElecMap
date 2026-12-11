import { describe, expect, it } from "vitest";
import { ElecMap } from "../../src";
import { breakpoints, timeGrid } from "../../src/analysis/breakpoints";

const ctx = { tStep: 1e-6, tStop: 10e-6 };
const near = (a: number[], b: number[]) => {
  expect(a.length).toBe(b.length);
  a.forEach((v, i) => expect(v).toBeCloseTo(b[i] as number, 15));
};

describe("waveform breakpoints", () => {
  it("lists the corners of every waveform inside (0, tStop)", () => {
    near(
      breakpoints(
        {
          kind: "pulse",
          v1: 0,
          v2: 1,
          delay: 1e-6,
          rise: 1e-7,
          fall: 2e-7,
          width: 1e-6,
          period: 4e-6,
        },
        ctx,
      ),
      [1e-6, 1.1e-6, 2.1e-6, 2.3e-6, 5e-6, 5.1e-6, 6.1e-6, 6.3e-6, 9e-6, 9.1e-6],
    );
    // Rise and fall default to tStep, a single pulse has no period.
    near(breakpoints({ kind: "pulse", v1: 0, v2: 1, width: 2e-6 }, ctx), [1e-6, 3e-6, 4e-6]);
    near(
      breakpoints(
        {
          kind: "pwl",
          points: [
            [0, 0],
            [3e-6, 1],
            [3e-6, 2],
            [20e-6, 0],
          ],
        },
        ctx,
      ),
      [3e-6, 3e-6],
    );
    near(breakpoints({ kind: "step", v2: 1, delay: 2e-6 }, ctx), [2e-6]);
    near(
      breakpoints({ kind: "sine", offset: 0, amplitude: 1, freq: 1e3, delay: 4e-6 }, ctx),
      [4e-6],
    );
    near(breakpoints({ kind: "exp", v1: 0, v2: 1, td1: 1e-6, td2: 5e-6 }, ctx), [1e-6, 5e-6]);
    expect(breakpoints((t) => t, ctx)).toEqual([]);
    expect(breakpoints(5, ctx)).toEqual([]);
  });

  it("inserts breakpoints into the grid and flags the restarts", () => {
    const g = timeGrid(1, 3, 3, [1.5, 2 + 1e-9, 1.5, 0, 3]);
    expect(g.times).toEqual([0, 1, 1.5, 2, 3]);
    expect(g.restart).toEqual([false, false, true, true, false]);
  });
});

describe("transient breakpoints", () => {
  it("does not skip a pulse narrower than the step", () => {
    const c = new ElecMap("V1 in 0 PULSE(0 5 0.25u 1n 1n 0.5u 10u)\nR1 in out 1k\nC1 out 0 1n");
    for (const method of ["gear2", "trap", "euler"] as const) {
      const tr = c.transient({ tStop: 5e-6, tStep: 1e-6, method });
      const k = tr.time.findIndex((t) => Math.abs(t - 0.751e-6) < 1e-15);
      expect(k).toBeGreaterThan(0);
      expect(tr.voltage("in")[k]).toBeCloseTo(5, 12);
      // Exact end-of-pulse value 5·(1 − e^{−0.5}) = 1.97 V; Euler steps of 0.5 µs give 1.67 V.
      expect(tr.voltage("out")[k]).toBeGreaterThan(1.6);
      expect(tr.voltage("out")[k]).toBeLessThan(2.1);
    }
  });

  it("follows an off-grid jump without trapezoidal ringing", () => {
    // Stiff RC (τ = 10 µs, h = 100 µs) driven by a jump at 0.55 ms, between grid points.
    const c = new ElecMap("V1 in 0 PWL(0 0 0.55m 0 0.55m 1)\nR1 in out 1k\nC1 out 0 10n");
    const tr = c.transient({ tStop: 2e-3, tStep: 1e-4, method: "trap" });
    expect(tr.time).toContain(0.55e-3);
    const v = tr.voltage("out");
    tr.time.forEach((t, k) => {
      const exact = t <= 0.55e-3 ? 0 : 1 - Math.exp(-(t - 0.55e-3) / 1e-5);
      expect(Math.abs((v[k] as number) - exact)).toBeLessThan(0.1);
    });
  });
});
