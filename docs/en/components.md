# Component catalogue

Every component of the canonical JSON format, with its SPICE letter, port order and fields. The same information is available at runtime through `COMPONENT_CATALOG`.

Sign conventions follow SPICE: a two-terminal component's current is counted **from its first node to its second node through the component**.

## Passive components

| Type        | SPICE | `nodes`  | Fields                                      |
| ----------- | ----- | -------- | ------------------------------------------- |
| `resistor`  | `R`   | `[a, b]` | `value` (Ω, > 0)                            |
| `capacitor` | `C`   | `[a, b]` | `value` (F, > 0), `ic?` initial voltage (V) |
| `inductor`  | `L`   | `[a, b]` | `value` (H, > 0), `ic?` initial current (A) |
| `coupling`  | `K`   | —        | `inductors: [L1, L2]`, `k` in (0, 1]        |

Coupled inductors have a mutual inductance `M = k·√(L1·L2)`. With `k = 1` and the right turns ratio they model an ideal transformer.

## Independent sources

| Type      | SPICE | `nodes`  | Fields                                     |
| --------- | ----- | -------- | ------------------------------------------ |
| `vsource` | `V`   | `[p, n]` | `dc?`, `ac?: { mag, phase? }`, `waveform?` |
| `isource` | `I`   | `[p, n]` | `dc?`, `ac?: { mag, phase? }`, `waveform?` |

- Voltage source: `V(p) − V(n) = value`.
- Current source: the current flows from `p` to `n` **through the source**, i.e. it is injected into node `n`.
- `waveform` is one of `sine`, `pulse`, `pwl`, `step`, `exp` (see [format.md](./format.md#elements)).

## Controlled sources

| Type   | SPICE | `nodes`  | Control               | Relation                       |
| ------ | ----- | -------- | --------------------- | ------------------------------ |
| `vcvs` | `E`   | `[p, n]` | `control: [cp, cn]`   | `V(p,n) = gain · V(cp,cn)`     |
| `vccs` | `G`   | `[p, n]` | `control: [cp, cn]`   | `I(p→n) = gain · V(cp,cn)` (S) |
| `cccs` | `F`   | `[p, n]` | `controlSource: "Vx"` | `I(p→n) = gain · I(Vx)`        |
| `ccvs` | `H`   | `[p, n]` | `controlSource: "Vx"` | `V(p,n) = gain · I(Vx)` (Ω)    |

The controlling current of `cccs` / `ccvs` is the current through an independent voltage source (use a 0 V source as an ammeter, as in SPICE).

## Active and switching components

| Type     | SPICE        | `nodes`           | Fields                                                                                         |
| -------- | ------------ | ----------------- | ---------------------------------------------------------------------------------------------- |
| `opamp`  | `X… OPAMP`   | `[in+, in-, out]` | `gain?` open-loop gain, `gbw?` gain-bandwidth product (Hz), `vpos?` / `vneg?` output rails (V) |
| `switch` | `S… ON\|OFF` | `[a, b]`          | `closed`, `ron?` (default 0), `roff?` (default ∞)                                              |

- **Op-amp:** ideal (virtual short between the inputs, infinite input impedance, zero output impedance) when `gain` is omitted. With `gain`, the output is `A·(V+ − V−)`; adding `gbw` gives a single-pole model `A / (1 + s·A/(2π·GBW))`. The output is referenced to ground. With `vpos` and `vneg` (SPICE `VSAT=v` or `VPOS=v VNEG=v`), the output saturates smoothly between the rails, after the pole when `gbw` is set: see [a Schmitt trigger](./time-domain.md). With `gbw` and the rails, `sr` (SPICE `SR=v`, V/s) limits the slew rate of the output. `ic` (SPICE `IC=v`) holds the output at the start of a transient, to start an oscillator.
- **Switch:** a fixed-state switch, useful to compare configurations. It is not voltage-controlled.

## Non-linear components

| Type     | SPICE        | `nodes`            | Fields                                                                                                  |
| -------- | ------------ | ------------------ | ------------------------------------------------------------------------------------------------------- |
| `diode`  | `D… [model]` | `[anode, cathode]` | `model?`, `is?`, `n?`, `rs?`, `bv?`, `ibv?`, `nbv?`, `cjo?`, `vj?`, `m?`, `tt?`, `fc?` (SPICE defaults) |
| `bjt`    | `Q… [model]` | `[c, b, e]`        | `polarity` (`"npn"`                                                                                     | `"pnp"`), `model?`, `is?`, `bf?`, `br?`, `nf?`, `nr?`, `vaf?`, `var?`, `cje?`, `vje?`, `mje?`, `cjc?`, `vjc?`, `mjc?`, `tf?`, `tr?`, `fc?` |
| `mosfet` | `M… model`   | `[d, g, s, b]`     | `polarity` (`"nmos"`                                                                                    | `"pmos"`), `model?`, `vto?`, `kp?`, `lambda?`, `gamma?`, `phi?`, `cgso?`, `cgdo?`, `w?`, `l?`                                              |

- **Diode:** Shockley law with series resistance `rs`; with `bv` it breaks down in reverse (Zener). `cjo`, `vj`, `m` and `tt` set its bias-dependent junction capacitance and its transit time. Parameters usually come from a `.model NAME D(...)` card. The current is counted from anode to cathode. See the [diodes guide](./diodes.md).
- Circuits with a diode are solved by Newton-Raphson; small-signal analyses use the circuit linearised at the DC operating point.

- **Bipolar transistor:** Ebers-Moll transport model with Early effect and constant junction capacitances. `current("Q1")` is the collector current; `"Q1:b"` and `"Q1:e"` give the base and emitter currents, all counted into the device.
- **MOSFET:** SPICE level 1 (Shichman-Hodges) with channel-length modulation and body effect, symmetric in drain and source. `current("M1")` is the drain current; the gate and bulk draw none.

See the [transistors guide](./transistors.md).

## Behavioural sources

| Type      | SPICE                  | `nodes`  | Fields                                            |
| --------- | ---------------------- | -------- | ------------------------------------------------- |
| `bsource` | `B… V=expr` / `I=expr` | `[p, n]` | `kind` (`"voltage"` or `"current"`), `expression` |

- **Behavioural source:** a voltage `V(p) − V(n)` or a current (from `p` to `n` through the source) given by an expression of `V(a)`, `V(a,b)`, `I(id)` and `time`. The circuit is non-linear; small-signal analyses use the expression linearised at the operating point. See the [behavioural sources guide](./behavioral-sources.md).
