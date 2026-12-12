import { describe, expect, it } from "vitest";
import { ElecMap } from "../../src";

const METHODS = ["gear2", "trap", "euler"] as const;

/** Value of a transient trace at the first time point at or after `t`. */
function at(
  r: { time: readonly number[]; voltage(n: string): readonly number[] },
  node: string,
  t: number,
) {
  const i = r.time.findIndex((x) => x >= t - 1e-15);
  return r.voltage(node)[i] as number;
}

/** Non-inverting ×10 stage, A = 1e5, GBW = 1 MHz: closed-loop pole at 100 kHz. */
const x10 = (step: number) => `V1 in 0 PULSE(0 ${step} 1u 1n 1n 100u 200u)
X1 in m out OPAMP GAIN=1e5 GBW=1e6 VSAT=15
R2 m out 9k
R1 m 0 1k`;

describe("op-amp with GBW and rails: step response", { timeout: 60_000 }, () => {
  it("follows the linear closed-loop response inside the rails", () => {
    // τ = (1 + 10/A)·10/(2π·GBW) ≈ 1.5917 µs, final value 5·(1 − 1e-4).
    const tau = 10 / (2 * Math.PI * 1e6);
    for (const method of METHODS) {
      const r = new ElecMap(x10(0.5)).transient({ tStop: 20e-6, tStep: 10e-9, method });
      for (const dt of [0.5e-6, 1.6e-6, 5e-6, 19e-6]) {
        const exact = 5 * (1 - Math.exp(-dt / tau));
        expect(Math.abs(at(r, "out", 1e-6 + dt) - exact), `${method} at ${dt}`).toBeLessThan(0.01);
      }
    }
  });

  it("converges for a follower and an inverting amplifier with every method", () => {
    const follower =
      "V1 in 0 PULSE(0 1 1u 1n 1n 100u 200u)\nX1 in out out OPAMP GAIN=1e5 GBW=1e6 VSAT=15";
    const inverting = `V1 in 0 PULSE(0 1 1u 1n 1n 100u 200u)
R1 in m 1k
R2 m out 2k
X1 0 m out OPAMP GAIN=1e5 GBW=1e6 VSAT=15`;
    for (const method of METHODS) {
      for (const tStep of [1e-9, 1e-8]) {
        const opts = { tStop: 10e-6, tStep, method };
        const f = new ElecMap(follower).transient(opts);
        // τ = 1/(2π·GBW): 63 % of the step one τ after it.
        expect(at(f, "out", 1e-6 + 1 / (2 * Math.PI * 1e6))).toBeCloseTo(0.632, 1);
        expect(at(f, "out", 10e-6)).toBeCloseTo(1, 3);
        expect(at(new ElecMap(inverting).transient(opts), "out", 10e-6)).toBeCloseTo(-2, 3);
      }
    }
  });

  it("clips at the rails without winding up", () => {
    // A 2 V step asks for 20 V: the output stops at 15 V, then leaves the rail at once.
    for (const method of METHODS) {
      const r = new ElecMap(x10(2)).transient({ tStop: 140e-6, tStep: 20e-9, method });
      const out = r.voltage("out");
      expect(Math.max(...out)).toBeLessThan(15.01);
      expect(at(r, "out", 100e-6)).toBeCloseTo(15, 3);
      // Pulse off at 101 µs: back to 1/e of 15 V within about τ = 1.6 µs.
      expect(at(r, "out", 101e-6 + 1.6e-6)).toBeLessThan(15 / Math.E + 0.5);
    }
  });

  it("converges on a rail at 0 V", () => {
    const amp = `V1 p 0 SIN(0 4 10k)
X1 p m out OPAMP GBW=1Meg VPOS=5 VNEG=0
R2 m out 1k
R1 m 0 1k`;
    for (const method of METHODS) {
      const out = new ElecMap(amp).transient({ tStop: 2e-4, tStep: 5e-7, method }).voltage("out");
      expect(Math.min(...out)).toBeCloseTo(0, 2);
      expect(Math.max(...out)).toBeCloseTo(5, 2);
    }
  });
});

describe("op-amp with GBW and rails: oscillators", { timeout: 60_000 }, () => {
  /** Astable of the issue: hysteresis ±6 V, period 2RC·ln 3 = 2.197 ms. */
  const astable = (x = "") => `X1 p m out OPAMP GAIN=2e5 GBW=1e6 VSAT=12 ${x}
R m out 10k
C m 0 100n IC=0.01
R1 p 0 10k
R2 p out 10k`;

  /** Mean period between rising zero crossings, and the output range. */
  function period(netlist: string, method: (typeof METHODS)[number], tStep: number) {
    const r = new ElecMap(netlist).transient({ tStop: 10e-3, tStep, method });
    const v = r.voltage("out");
    const rises: number[] = [];
    for (let i = 1; i < v.length; i++) {
      if ((v[i - 1] as number) < 0 && (v[i] as number) >= 0) rises.push(r.time[i] as number);
    }
    const t = ((rises[rises.length - 1] as number) - (rises[0] as number)) / (rises.length - 1);
    return { t, min: Math.min(...v), max: Math.max(...v) };
  }

  it("switches between the rails at the RC period with large steps", () => {
    for (const method of ["gear2", "euler"] as const) {
      const s = period(astable(), method, 1e-5);
      // Within a few steps of 10 µs per half period.
      expect(Math.abs(s.t / (2e-3 * Math.log(3)) - 1)).toBeLessThan(0.01);
      expect(s.min).toBeCloseTo(-12, 1);
      expect(s.max).toBeCloseTo(12, 1);
    }
  });

  it("starts the output at its IC", () => {
    const r = new ElecMap(astable("IC=12")).transient({ tStop: 20e-6, tStep: 2e-6 });
    for (const v of r.voltage("out")) expect(v).toBeCloseTo(12, 6);
  });
});

describe("op-amp with GBW and rails: trapezoidal switchings", { timeout: 60_000 }, () => {
  const opamp = "X1 p m out OPAMP GAIN=1e5 GBW=10Meg VSAT=15 IC=15";
  /** Sign changes of the output and its largest magnitude, 20 ms at 10 µs. */
  function trace(netlist: string, method: (typeof METHODS)[number]) {
    const v = new ElecMap(netlist).transient({ tStop: 20e-3, tStep: 1e-5, method }).voltage("out");
    let changes = 0;
    for (let i = 1; i < v.length; i++)
      if (Math.sign(v[i] as number) !== Math.sign(v[i - 1] as number)) changes++;
    return { changes, peak: Math.max(...v.map(Math.abs)) };
  }

  it("switches an astable as cleanly as gear2, with a pole 1000× faster than the step", () => {
    const astable = `R1 out p 10k\nR2 p 0 10k\nR3 out m 10k\nC1 m 0 100n\n${opamp}`;
    const trap = trace(astable, "trap");
    expect(trap).toEqual(trace(astable, "gear2"));
    expect(trap.changes).toBe(18); // 9 periods of 2RC·ln 3 = 2.2 ms
    expect(trap.peak).toBeLessThan(15.01);
  });

  it("does not overshoot the rails in a Wien oscillator", () => {
    const wien = `R1 out a 10k\nC1 a p 10n\nR2 p 0 10k\nC2 p 0 10n\nRf out m 22k\nRg m 0 10k\n${opamp}`;
    const trap = trace(wien, "trap");
    expect(trap.changes).toBe(trace(wien, "gear2").changes);
    expect(trap.peak).toBeLessThan(15.01);
  });
});
