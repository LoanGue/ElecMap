---
title: Time domain
category: Guides
---

# Time domain

Two complementary tools:

| Tool                                | What it does                                 | Best for                                  |
| ----------------------------------- | -------------------------------------------- | ----------------------------------------- |
| `H.stepResponse()`, `H.response()`… | exact response computed from H(s)            | one input, one output, zero initial state |
| `circuit.transient()`               | step-by-step simulation of the whole circuit | every voltage and current, real waveforms |

## Step response

```ts
import { ElecMap } from "elecmap";

const rlc = new ElecMap(`
V1 in 0 AC 1
R1 in a 20
L1 a out 10m
C1 out 0 1u
`);
const H = rlc.transferFunction("out");

const step = H.stepResponse({ tStop: 2e-3 });
step.time; // s
step.value; // V(out) when V1 jumps from 0 to 1 V
```

The figures that characterise it:

```ts
H.stepInfo();
// {
//   finalValue: 1,
//   peak: 1.7286,          maximum value
//   peakTime: 0.00032,     s
//   overshoot: 72.86,      %
//   riseTime: 0.000111,    s, 10 % → 90 %
//   settlingTime: 0.00384  s, within 2 % of the final value
// }
```

## Impulse response

```ts
const rc = new ElecMap(`
V1 in 0 AC 1
R1 in out 1k
C1 out 0 100n
`).transferFunction("out");

rc.impulseResponse({ tStop: 2e-4, points: 3 }).value;
// [10000, 5134.2, 2636.0, 1353.4]    h(t) = (1/RC)·e^(−t/RC)
```

If H(s) has a direct feed-through (same degree at the numerator and denominator), its Dirac part is returned separately as `impulse`.

## Response to any input signal

```ts
const sine = (t: number) => Math.sin(2 * Math.PI * 1000 * t);
const out = rc.response(sine, { tStop: 3e-3, points: 300 });
// out.time, out.value: includes the start-up transient, unlike apply()
```

## Transient simulation

`transient` simulates the whole circuit. Sources keep the waveform written in the netlist (`SIN`, `PULSE`, `PWL`, `EXP`):

<figure class="em-figure">
{@include ./figures/rlc.svg}
</figure>

```ts
const circuit = new ElecMap(`
V1 in 0 PULSE(0 1 0 1n 1n 0.5m 1m)
R1 in a 20
L1 a out 10m
C1 out 0 1u
`);

const tr = circuit.transient({ tStop: 2e-3, tStep: 2e-6 });
tr.time; // s
tr.voltage("out"); // V, one value per time point
tr.current("L1"); // A
tr.power("R1"); // W
```

<figure class="em-figure">
{@include ./figures/rlc-transient.svg}
<figcaption>The simulation (orange) matches the exact step response computed from H(s) (dashed) until the input falls at 0.5 ms</figcaption>
</figure>

### Options

```ts
circuit.transient({
  tStop: 10e-3, // end time (s)
  tStep: 1e-6, // time step (s), default tStop / 1000
  method: "gear2", // "gear2" (default), "trap" or "euler"
  initial: "op", // start from the DC operating point ("op"), from IC= values ("ic"), or "auto"
  inputs: {
    // override a source: waveform object, constant, or any function of time
    V1: { kind: "pulse", v1: 0, v2: 5, width: 1e-3, period: 2e-3 },
  },
});
```

### Initial conditions

Capacitors and inductors accept an initial value with `IC=`:

```ts
const discharge = new ElecMap(`
R1 a 0 1k
C1 a 0 1u IC=5
`);
const d = discharge.transient({ tStop: 5e-3 });
d.voltage("a"); // starts at 5 V, decays with τ = 1 ms
```

With `initial: "auto"` (the default), a circuit that has no DC operating point, such as a current source charging a capacitor, starts from the `"ic"` state (0 V, or the given `IC=` values) instead of throwing. `initial: "op"` still throws `SINGULAR_MATRIX`, and so does `"auto"` when no capacitor or inductor sits in the faulty cut set (a circuit without any): the error is then the DC one, with the floating nodes in `details.nodes`.

```ts
const integrator = new ElecMap(`
I1 0 a 1m
C1 a 0 1u
`);
integrator.transient({ tStep: 1e-4, tStop: 1e-3 }).voltage("a").at(-1); // 1 V: ramps at 1 V/ms from 0
```

### Source breakpoints

The corners of `PULSE`, `PWL`, `STEP`, `SIN` and `EXP` sources are added to the time points, and the integration restarts after each one, so an edge between two grid points is neither skipped nor shifted. A pulse narrower than the step is still seen:

```ts
const narrow = new ElecMap(`
V1 in 0 PULSE(0 5 0.25u 1n 1n 0.5u 10u)
R1 in out 1k
C1 out 0 1n
`);
const n = narrow.transient({ tStop: 3e-6, tStep: 1e-6 });
n.time.length; // 8: the four pulse corners between 0, 1, 2 and 3 µs
Math.max(...n.voltage("out")).toFixed(2); // "1.98": close to 5·(1 − e^−0.5) = 1.97 at the end of the pulse
```

A source given as a function of time in `inputs` has no known corners: its jumps are only met where they fall on the grid.

## Op-amp saturation: a Schmitt trigger

`VSAT=v` (or `VPOS=v VNEG=v`) bounds an op-amp output: it saturates smoothly between the rails, a non-linear element solved by Newton-Raphson. In an inverting Schmitt trigger, the positive feedback `R1`, `R2` sets the thresholds at `±VSAT·R1/(R1 + R2) = ±7.5 V`:

```ts
const netlist = (v1: string) => `
V1 n1 0 ${v1}
R3 in n1 1k
X1 n2 in out OPAMP VSAT=15
R2 n2 out 1k
R1 n2 0 1k
`;
new ElecMap(netlist("DC 5")).operatingPoint().voltage("out"); // -15.000025
new ElecMap(netlist("DC -5")).operatingPoint().voltage("out"); // 15.000025

const r = new ElecMap(netlist("SIN(0 10 1)")).transient({ tStop: 2, tStep: 1e-3 });
const vin = r.voltage("n1");
const out = r.voltage("out");
r.time
  .map((t, i) => [t, vin[i], out[i]])
  .filter(([, , o], i) => i > 1 && Math.sign(o) !== Math.sign(out[i - 1]));
// [[0.635, -7.5, 15], [1.135, 7.5, -15], [1.635, -7.5, 15]]   (s, V, V; rounded)
```

- Inside the hysteresis band both outputs are solutions. The DC solve starts from 0 V: the output goes to the rail opposite to the input.
- An ideal op-amp with rails uses an open-loop gain of 10⁶. It needs no extra dynamics: each Newton solve starts from the open-loop response to the inputs, so the output switches within one time step when a threshold is crossed.
- With `GBW`, the rails act after the pole: see [bandwidth and rails](#bandwidth-and-rails).
- Small-signal analyses are linearised at the operating point: a saturated op-amp has a gain of about 0.

```ts
const amp = new ElecMap("V1 p 0 10\nX1 p m out OPAMP GAIN=1e5 VSAT=15\nR2 m out 1k\nR1 m 0 1k");
amp.operatingPoint().voltage("out"); // 15.0000005
amp.transferFunction("out").dcGain(); // 2e-7
```

### Bandwidth and rails

With `GBW`, the output follows the single-pole response `A/(1 + s·A/(2π·GBW))` until it reaches a rail, stops there (a regenerative switching may pass it by a fraction of a percent with a long step), and leaves it as soon as the inputs call for it: the rails do not wind up the pole. A 0.5 V step into a non-inverting ×10 stage rises with the closed-loop time constant `10/(2π·GBW) ≈ 1.59 µs`; a 2 V step clips at 15 V and comes back down with the same time constant once the input falls at 101 µs:

```ts
const x10 = (step: number) => `V1 in 0 PULSE(0 ${step} 1u 1n 1n 100u 200u)
X1 in m out OPAMP GAIN=1e5 GBW=1e6 VSAT=15
R2 m out 9k
R1 m 0 1k`;
const at = (r: TransientResult, t: number) => r.voltage("out")[r.time.findIndex((x) => x >= t)];

const small = new ElecMap(x10(0.5)).transient({ tStop: 20e-6, tStep: 10e-9 });
[at(small, 2.6e-6), at(small, 20e-6)]; // [3.1697, 4.9995]   5·(1 − e^(−1.6/1.59)) = 3.170
const big = new ElecMap(x10(2)).transient({ tStop: 110e-6, tStep: 10e-9 });
[Math.max(...big.voltage("out")), at(big, 102.6e-6)]; // [15, 5.4939]   15·e^(−1.6/1.59) = 5.49
```

With `SR=v` (JSON `sr`, in V/s, with `GBW` and the rails only), the output moves no faster than `v`, as a real op-amp's slew rate allows. The same 2 V step, which reaches 15 V within a microsecond above, then ramps at about 1 V/µs. The slope is reached smoothly, so it is a little under `v` (0.99 V/µs here), and small signals are unchanged:

```ts
const limited = x10(2).replace("VSAT=15", "VSAT=15 SR=1meg");
const ramp = new ElecMap(limited).transient({ tStop: 30e-6, tStep: 10e-9 });
[at(ramp, 6e-6), at(ramp, 11e-6), at(ramp, 20e-6)]; // [4.9789, 9.9376, 14.9998]
```

- A time step whose Newton solve does not converge, such as a regenerative switching faster than the step, is solved again in backward-Euler sub-steps, halved as needed.

The clamp of a rail is a mode much faster than the step, which the trapezoidal rule leaves ringing. With `trap`, a step that starts on a rail, or whose trapezoidal result reaches or leaves one, therefore takes the BDF2 formula of `gear2`, and the first step back between the rails restarts with short sub-steps. An astable whose pole `A/(2π·GBW)` = 1.6 µs is far shorter than the 10 µs step switches as cleanly as with `gear2`, without overshoot (960 sign changes and a wrong period before):

```ts
const astable = `R1 out p 10k
R2 p 0 10k
R3 out m 10k
C1 m 0 100n
X1 p m out OPAMP GAIN=1e5 GBW=10Meg VSAT=15 IC=15`;
const out = new ElecMap(astable)
  .transient({ tStop: 20e-3, tStep: 1e-5, method: "trap" })
  .voltage("out");
const swings = out.filter((v, i) => i > 0 && Math.sign(v) !== Math.sign(out[i - 1])).length;
[Math.max(...out.map(Math.abs)).toFixed(3), swings]; // ["15.001", 18]   9 periods of 2RC·ln 3 = 2.2 ms
```

The choice holds for the whole circuit: while any op-amp with `GBW` sits on a rail, every step takes BDF2, which damps. An LC tank elsewhere in the circuit then loses the energy that `trap` otherwise conserves. Below, the tank keeps its amplitude alone and loses 97 % of it after 20 ms next to an op-amp held at 15 V. A shorter step damps less; a separate simulation keeps the tank lossless.

```ts
const tank = `C1 a 0 1u IC=1
L1 a 0 1m`;
const railed = `${tank}
V1 p 0 1
X1 p 0 out OPAMP GAIN=1e5 GBW=10Meg VSAT=15
RL out 0 10k`;
const amplitude = (netlist: string) => {
  const v = new ElecMap(netlist)
    .transient({ tStop: 20e-3, tStep: 1e-5, method: "trap", initial: "ic" })
    .voltage("a");
  return Math.max(...v.slice(-200).map(Math.abs)).toFixed(3);
};
[amplitude(tank), amplitude(railed)]; // ["1.000", "0.027"]
```

### Starting an oscillator

An oscillator with no source sits on its equilibrium (`V+ = V− = 0`, output 0 V). That equilibrium is unstable, but nothing in a simulation moves the circuit off it: a real circuit starts from noise and offsets. `IC=v` on an op-amp with rails holds its output at `v` for the initial state and the first time step, as an exercise assumes `Vs = +Vsat` at `t = 0`. With `GBW`, the pole starts charged to `v` as well. The capacitors then charge from it and the circuit oscillates. `IC` changes neither the operating point nor small-signal analyses, and is ignored with `initial: "op"`.

```ts
const astable = (ic: string) =>
  `R1 out p 10k
R2 p 0 10k
R3 out m 10k
C1 m 0 100n
X1 p m out OPAMP VSAT=15${ic}`;
const run = (ic: string) =>
  new ElecMap(astable(ic)).transient({ tStop: 5e-3, tStep: 1e-6 }).voltage("out");
Math.max(...run("")); // 0: the equilibrium holds
const v = run(" IC=15");
[v[0], Math.min(...v), Math.max(...v)]; // [15, -15.00003, 15.00003]
```

## Waveforms

| SPICE                                       | JSON `kind` | Shape                             |
| ------------------------------------------- | ----------- | --------------------------------- |
| `SIN(offset amplitude freq …)`              | `sine`      | sine, optional delay and damping  |
| `PULSE(v1 v2 delay rise fall width period)` | `pulse`     | trapezoidal pulse train           |
| `PWL(t1 v1 t2 v2 …)`                        | `pwl`       | piecewise linear                  |
| `EXP(v1 v2 td1 tau1 td2 tau2)`              | `exp`       | exponential rise and fall         |
| JSON only                                   | `step`      | step from `v1` to `v2` at `delay` |
