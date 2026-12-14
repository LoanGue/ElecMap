---
title: Literal transfer functions
category: Guides
---

# Literal transfer functions

Instead of numbers, get H(s) written with the component names, as in a textbook. The result is exact, and values can be plugged back in at any time.

## From a circuit to a formula

```ts
import { ElecMap } from "elecmap";

const rc = new ElecMap(`
V1 in 0 AC 1
R1 in out 1k
C1 out 0 100n
`);

rc.symbolicTransferFunction("out").toLatex(); // "\frac{1}{1 + R_{1} C_{1} s}"
```

<div class="em-math">H(s) = \frac{1}{1 + R_{1} C_{1} s}</div>

It works for any linear circuit. The Sallen-Key filter:

<figure class="em-figure">
{@include ./figures/sallen-key.svg}
</figure>

```ts
const filter = new ElecMap(`
V1 in 0 AC 1
R1 in a 10k
R2 a b 10k
C1 a out 22n
C2 b 0 10n
X1 b out out OPAMP
`);

const H = filter.symbolicTransferFunction("out");
H.toLatex({ name: "H(s)" });
```

<div class="em-math">H(s) = \frac{1}{1 + C_{2} \left(R_{1} + R_{2}\right) s + R_{1} R_{2} C_{1} C_{2} s^{2}}</div>

The inverting amplifier gives the well-known `−Rf/R1`:

```ts
new ElecMap(`
V1 in 0 AC 1
R1 in n 1k
Rf n out 10k
X1 0 n out OPAMP
`)
  .symbolicTransferFunction("out")
  .toLatex(); // "-\frac{R_{f}}{R_{1}}"
```

<div class="em-math">-\frac{R_{f}}{R_{1}}</div>

## Plain text

```ts
H.toString();
// "V(out)/V1 = (1) / (1 + s*R1*C2 + s*R2*C2 + s^2*R1*R2*C1*C2)"
```

## Plug values back in

`substitute` turns the formula into a numeric {@link TransferFunction}. Components not mentioned keep their value from the netlist:

```ts
const tuned = H.substitute({ C1: 20e-9 });
tuned.qFactor(); // 0.7071   (Butterworth)
tuned.naturalFrequency(); // 1125.4  (Hz)
tuned.bode(); // and every other TransferFunction method
```

This is the fastest way to explore a design: the formula is computed once, then each `substitute` is instantaneous.

<figure class="em-figure">
{@include ./figures/sallen-key-bode.svg}
<figcaption>Three values of C1, three calls to <code>substitute</code></figcaption>
</figure>

## Keep only some components literal

The other components are replaced by their value:

```ts
filter.symbolicTransferFunction({ output: "out", symbols: ["C1", "C2"] }).toLatex();
```

<div class="em-math">\frac{1}{1 + \left(2 \times 10^{4}\right) C_{2} s + 10^{8} C_{1} C_{2} s^{2}}</div>

This also keeps large circuits fast: the cost grows with the number of symbols.

## Rename symbols

```ts
filter.symbolicTransferFunction({ output: "out", names: { R1: "R_a", R2: "R_b" } }).toLatex();
// uses R_a and R_b instead of R_{1} and R_{2}
```

### Same name, same quantity

Components given the same name are one quantity: the expression is simplified with them equal, as a textbook does for a Sallen-Key with equal resistors and capacitors.

```ts
const sallenKey = new ElecMap(`
V1 in 0 AC 1
R1 in a 10k
R2 a b 10k
C1 a out 10n
C2 b 0 10n
E1 out 0 b 0 1
`);
const H = sallenKey.symbolicTransferFunction({
  output: "out",
  names: { R1: "R", R2: "R", C1: "C", C2: "C" },
});
H.toLatex();
H.substitute().naturalFrequency(); // 1591.5   (the value of R1 and C1)
H.substitute({ R2: 20e3 }).naturalFrequency(); // 795.8   (R changes for R1 and R2)
```

<div class="em-math">\frac{A_{E1}}{1 + R C \left(3 - A_{E1}\right) s + R^{2} C^{2} s^{2}}</div>

The shared symbol is worth the value of the first component and lists the others in `shared` (`H.symbols[0].shared` is `["R2"]`).

## Descending powers

```ts
H.toLatex({ order: "descending" });
```

<div class="em-math">\frac{1}{R_{1} R_{2} C_{1} C_{2} s^{2} + C_{2} \left(R_{1} + R_{2}\right) s + 1}</div>

## Literal impedance

```ts
new ElecMap(`
V1 in 0 AC 1
R1 in a 1k
R2 a 0 2k
C1 a 0 1u
`)
  .symbolicImpedance("a")
  .toLatex();
```

<div class="em-math">Z(s) = \frac{R_{1} R_{2}}{R_{1} + R_{2} + R_{1} R_{2} C_{1} s}</div>

The impedance is seen between `a` and the ground, with the sources turned off (V1 becomes a wire, so R1 ends up in parallel with R2 and C1).

## Symbol names

| Component                  | Symbol                             |
| -------------------------- | ---------------------------------- |
| `R1`, `L1`, `C1`, `Rf`     | `R_{1}`, `L_{1}`, `C_{1}`, `R_{f}` |
| coupling `K1`              | mutual inductance `M_{K1}`         |
| `E1` (VCVS), `H1` (CCVS)   | `A_{E1}`, `r_{H1}`                 |
| `G1` (VCCS), `F1` (CCCS)   | `g_{G1}`, `\beta_{F1}`             |
| op-amp `X1 … GAIN=… GBW=…` | `A_{X1}`, `\omega_{X1} = 2π·GBW/A` |

A real op-amp makes the bandwidth appear:

```ts
const amp = new ElecMap(`
V1 in 0 AC 1
R1 in n 1k
Rf n out 10k
X1 0 n out OPAMP GAIN=1e5 GBW=1e6
`);
amp.symbolicTransferFunction("out").toLatex();
```

<div class="em-math">-\frac{R_{f} A_{X1} \omega_{X1}}{\omega_{X1} \left(R_{1} + R_{f} + R_{1} A_{X1}\right) + \left(R_{1} + R_{f}\right) s}</div>

`ω_{X1}` is the open-loop pole, `2π·GBW/A`. In `substitute`, `X1` sets the gain with the GBW kept, so `ω_{X1}` follows, and `"X1.gbw"` sets the GBW in Hz:

```ts
const H = amp.symbolicTransferFunction("out"); // the circuit above
H.symbols.map((s) => [s.name, s.value]);
// [["R1", 1000], ["Rf", 10000], ["A_X1", 100000], ["omega_X1", 62.83]]
H.substitute().cutoffFrequency(); // 90919 Hz   ≈ GBW / (1 + Rf/R1)
H.substitute({ X1: 2e5 }).cutoffFrequency(); // 90914 Hz   gain doubled, GBW kept
H.substitute({ "X1.gbw": 2e6 }).cutoffFrequency(); // 181838 Hz  GBW doubled
```

The input is the id of a source. A voltage input (`{ voltage: "in" }`) is not supported yet and throws `UNSUPPORTED`; the numeric `transferFunction` accepts it.

## Limits

- Common factors made of a single term (`R_{1}`, `2`, `s`…) are simplified; a factor like `(1 + R_{1} C_{1} s)` shared by the numerator and the denominator is not.
- Up to about 30 unknowns. Beyond that, keep only the interesting components literal with `symbols`.
