# Circuit formats

ElecMap accepts two inputs, both turned into one **compiled circuit** by `compile()`:

1. a **SPICE netlist**, the industry-standard text format;
2. the **canonical JSON format**, a typed, machine-readable document that is also the form ElecMap stores internally.

```ts
import { compile } from "elecmap";

const circuit = compile(`
V1 in 0 AC 1
R1 in out 1k
C1 out 0 100n
`);

circuit.nodes; // ["in", "out"]
circuit.toJSON(); // canonical JSON
circuit.toSpice(); // netlist again
```

A string starting with `{` is parsed as JSON, any other string as SPICE. A JavaScript object is taken as a JSON document.

## SPICE netlist

### Values

Numbers accept SPICE scale suffixes (case-insensitive). Trailing unit letters are ignored.

| Suffix | Factor  | Suffix   | Factor |
| ------ | ------- | -------- | ------ |
| `T`    | 10¹²    | `m`      | 10⁻³   |
| `G`    | 10⁹     | `u`, `µ` | 10⁻⁶   |
| `MEG`  | 10⁶     | `n`      | 10⁻⁹   |
| `k`    | 10³     | `p`      | 10⁻¹²  |
| `mil`  | 25.4 µm | `f`      | 10⁻¹⁵  |

Examples: `1k`, `4.7u`, `100nF`, `1e-3`, `2MEG`. The European notation is supported too: `4k7` = 4.7 kΩ, `1R5` = 1.5 Ω, `2u2` = 2.2 µ.

> ⚠️ As in SPICE, `M` means **milli** (use `MEG` for mega) and `F` means **femto**: write `100nF`, not `100F`.

### Elements

| Line                                                                               | Component                                                      |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `Rname n1 n2 value`                                                                | resistor (Ω)                                                   |
| `Cname n1 n2 value [IC=v]`                                                         | capacitor (F), initial voltage                                 |
| `Lname n1 n2 value [IC=i]`                                                         | inductor (H), initial current                                  |
| `Vname n+ n- [DC v] [AC mag [phase]] [wave]`                                       | independent voltage source                                     |
| `Iname n+ n- [DC i] [AC mag [phase]] [wave]`                                       | independent current source                                     |
| `Ename n+ n- nc+ nc- gain`                                                         | voltage-controlled voltage source                              |
| `Gname n+ n- nc+ nc- gm`                                                           | voltage-controlled current source                              |
| `Fname n+ n- Vctrl gain`                                                           | current-controlled current source                              |
| `Hname n+ n- Vctrl r`                                                              | current-controlled voltage source                              |
| `Bname n+ n- V=expr` / `I=expr`                                                    | behavioural source (see [guide](./behavioral-sources.md))      |
| `Kname L1 L2 k`                                                                    | coupled inductors, `0 < k ≤ 1`                                 |
| `Xname in+ in- out OPAMP [GAIN=a] [GBW=f] [VSAT=v \| VPOS=v VNEG=v] [SR=v] [IC=v]` | op-amp _(ElecMap extension)_                                   |
| `Xname node… NAME [K=v…]`                                                          | subcircuit instance (see [below](#subcircuits-and-parameters)) |
| `Sname n1 n2 ON\|OFF [RON=r] [ROFF=r]`                                             | fixed-state switch _(ElecMap extension)_                       |
| `Dname anode cathode [model] [area] [K=v…]`                                        | diode, Zener (see [diodes](./diodes.md))                       |
| `.model name D(IS=… N=… RS=… BV=…)`                                                | diode model card                                               |
| `Qname c b e [sub] [model] [area] [K=v…]`                                          | bipolar transistor (see [transistors](./transistors.md))       |
| `Mname d g s [b] model [W=w] [L=l] [K=v…]`                                         | MOSFET, bulk tied to the source if omitted                     |
| `.model name NPN                                                                   | PNP(IS=… BF=… VAF=…)`                                          | bipolar model card          |
| `.model name NMOS                                                                  | PMOS(VTO=… KP=… LAMBDA=…)`                                     | MOSFET model card (level 1) |

A bare number after the nodes of a source is its DC value (`V1 a 0 5`). Phases are in degrees.

**Waveforms** (transient analysis): `SIN(offset amplitude freq [delay [damping [phase]]])`, `PULSE(v1 v2 [delay rise fall width period])`, `PWL(t1 v1 t2 v2 …)`, `EXP(v1 v2 [td1 tau1 td2 tau2])`, `STEP(v1 v2 [delay])` _(extension)_. Commas and a space before `(` are allowed.

### Syntax

- `*` at the start of a line begins a comment; `;` and `$` begin inline comments. `$` counts only at the start of a word, with or without a following space: in `R1 a 0 1k $note` it starts a comment, in the node name `N$1` it does not. A title keeps its `$`: `.title Price $5 filter`, or the same text on the title line.
- A line starting with `+` continues the previous line.
- **Title line:** in classic SPICE the first line is always a title. ElecMap detects it automatically: the first line is a title only if it does not parse as an element. A first line that starts like an element (`V1 a 0 SIN(0 1 1k`, with its `)` missing) but fails to parse is still taken as the title, with a warning that gives the parse error; so is a numbered three-word line with its value missing (`R1 a 0`). The other way round, a title that happens to parse as an element is read as one, and a warning flags it when the element name is not numbered (`R1`, `XU1` raise none). Force a title with `compile(src, { spice: { titleLine: true } })`, or use `.title My circuit`.

  ```ts
  import { parseSpice } from "elecmap";

  const { circuit, warnings } = parseSpice(`Low pass filter 1kHz
  V1 in 0 1
  R1 in out 1k
  C1 out 0 159n`);
  circuit.components.map((c) => c.id); // ["Low", "V1", "R1", "C1"]: "Low" is an inductor
  warnings;
  // ['Line 1: read as element "Low"; if it is a title, start it with .title or pass titleLine: true']
  ```

- Nothing on an element line is silently dropped: an extra word (`R1 a 0 1k junk`, `E1 o 0 a b 10 junk`, on every element), a parameter the element does not take (`M=` on a resistor, a misspelt `GWB=` on an op-amp, anything but `RON`/`ROFF` on a switch), a waveform with too many arguments, a second waveform, or a second `DC` or `AC` value on one source raises a `PARSE_ERROR` that names it. The LTspice parameters ElecMap does not model are ignored with a warning instead (`R1: parameter Rser ignored (not modelled)`), so LTspice netlists still import: `TC`, `TC1`, `TC2` on resistors, `Rser`, `Rpar`, `Cpar`, `Lser` on capacitors, `Rser`, `Rpar`, `Cpar` on inductors.

  ```ts
  import { parseSpice } from "elecmap";

  parseSpice("V1 in 0 1\nE1 out 0 in 0 10 junk"); // throws PARSE_ERROR: Line 2: E1: unexpected "junk"
  parseSpice("R1 in 0 1k\nV1 in 0 DC 1 DC 2"); // throws PARSE_ERROR: Line 2: V1: more than one DC value
  ```

- `.end` stops parsing: the lines after it are ignored, with one warning in `circuit.parserWarnings`. Other directives (`.ac`, `.tran`, `.op`…) are ignored and reported in `circuit.parserWarnings`.
- The ground node is `0`; `gnd` in any case (`gnd`, `GND`, `Gnd`…) is an alias, in SPICE netlists and JSON documents alike. Use `compile(src, { ground: "ref" })` to pick another name.
- **Case:** element letters, keywords, `.model` and `.param` names are case-insensitive. Node names and element names are case-sensitive, ground aside: `A` and `a` are two nodes, `R1` and `r1` two parts. Since most SPICE simulators fold case, two names that differ only by case raise a warning in `circuit.parserWarnings`: `nodes "A" and "a" differ only by case; names are case-sensitive`.

### Subcircuits and parameters

A `.subckt` block defines a reusable circuit; each `X` line places a copy of it. Parameters are written `{expression}` in element values:

```ts
const c = new ElecMap(`
* Two Sallen-Key stages: a 4th-order Butterworth low-pass
.param FC=1k R=10k
.subckt SK in out PARAMS: Q=0.7071
R1 in a {R}
R2 a b {R}
C1 a out {2*Q/(2*pi*FC*R)}
C2 b 0 {1/(2*Q*2*pi*FC*R)}
XU b out out OPAMP
.ends SK
V1 in 0 AC 1
X1 in mid SK Q=0.5412
X2 mid out SK Q=1.3066
`);

c.components().map((x) => x.id);
// ["V1", "X1.R1", "X1.R2", "X1.C1", "X1.C2", "X1.XU",
//        "X2.R1", "X2.R2", "X2.C1", "X2.C2", "X2.XU"]
c.nodes(); // ["in", "X1.a", "X1.b", "mid", "X2.a", "X2.b", "out"]
c.components().find((x) => x.id === "X1.C1")?.value; // 1.7227e-8 F = 2·0.5412 / (2π · 1 kHz · 10 kΩ)

const H = c.transferFunction({ input: "V1", output: "out" });
H.order; // 4
H.cutoffFrequency(); // 1000.0 Hz
20 * Math.log10(H.evaluate(2000).abs()); // -24.1 dB  (4th order: -24 dB per octave)
```

- **Definition:** `.subckt NAME port… [PARAMS:] [K=default…]` … `.ends [NAME]`. Blocks can appear anywhere, before or after their use. A `.subckt` inside another `.subckt` is not allowed, but a subcircuit can instantiate other subcircuits (`X` lines inside the body).
- **Instance:** `Xname node… NAME [K=value…]`, with one node per port. Instance values override the defaults; they are evaluated in the scope of the caller, so `R={2*RBASE}` can use a global parameter.
- **Flattening:** the circuit is expanded when it is read. Inside `X1`, element `R1` becomes `X1.R1` and internal node `a` becomes `X1.a`; ports are replaced by the instance nodes, and the ground (`0`, `gnd`) stays global. References to other elements of the block (`F`/`H` controlling sources, `K` inductors) are renamed the same way. Every element can then be probed: `c.voltage("X1.a")`, `c.current("X2.R1")`.
- **Size:** the flattened circuit is limited to 10 000 parts and 40 000 subcircuit instances, far above what the dense solver handles in reasonable time (an operating point of 10 000 parts already takes seconds). Reading stops at the first part or instance over the limit, before the rest is expanded. The reported line is the line inside the `.subckt` body where the limit is crossed, not the top-level `X` line. A block that doubles at each level (`S0` holding `R1 a b 1k` on line 2, then `S1` to `S30` each instantiating the previous one twice, and `Xtop in 0 S30`) fails at once with `PARSE_ERROR` "Line 2: the expanded circuit exceeds 10000 parts": line 2 is `R1` inside `S0`, where the 10 001st part is produced.
- **Parameters:** `.param K=value…` defines global parameters. Expressions accept numbers with SPICE suffixes (`1k`, `4k7`), `+ - * /`, `^` or `**`, parentheses, `pi`, `e` and the functions `sqrt exp log ln log10 abs sin cos tan atan min max pow`. Names are case-insensitive.
- `.model` cards are global, even when written inside a block. `X… OPAMP` remains the built-in op-amp.
- **Export:** `toSpice()` and `export("netlist")` write the flattened circuit (`X1.R1 in X1.a 10k`), which reads back as is: an element type is given by the first letter after the last `.`.

```json
{
  "version": 1,
  "title": "RC low-pass",
  "ground": "0",
  "components": [
    { "id": "V1", "type": "vsource", "nodes": ["in", "0"], "ac": { "mag": 1 } },
    { "id": "R1", "type": "resistor", "nodes": ["in", "out"], "value": 1000 },
    { "id": "C1", "type": "capacitor", "nodes": ["out", "0"], "value": 1e-7 }
  ]
}
```

- All values are plain SI numbers, phases are in degrees.
- `nodes` follow the port order of each type (see [components.md](./components.md)).
- The TypeScript types (`CircuitJSON`, `ComponentJSON`, …) and a JSON Schema (`CIRCUIT_SCHEMA`, draft 2020-12) are exported for editors and external validators.

## Exporting and sharing

`export(format)` writes the circuit in one of three exchange formats, and the constructor reads any of them back:

| Format      | `export` returns       | Use                                                                 |
| ----------- | ---------------------- | ------------------------------------------------------------------- |
| `"json"`    | a `CircuitJSON` object | the canonical document, used internally                             |
| `"netlist"` | SPICE text             | read by humans and by other simulators                              |
| `"base64"`  | a URL-safe token       | a single string without spaces, ready to send in a URL or a message |

```ts
const c = new ElecMap("V1 in 0 AC 1\nR1 in out 1k\nC1 out 0 100n");

const token = c.export("base64");
// "eyJ2ZXJzaW9uIjoxLCJjb21wb25lbnRzIjpbeyJpZCI6IlYxIiwidHlwZSI6InZzb3VyY2Ui…"
token.length; // 310    characters [A-Za-z0-9_-], safe in a URL as is

const copy = new ElecMap(token); // the format is detected
copy.transferFunction({ input: "V1", output: "out" }).cutoffFrequency(); // 1591.5 Hz

c.export("netlist");
// * ElecMap circuit
// V1 in 0 AC 1
// R1 in out 1k
// C1 out 0 100n
// .end

c.export("json");
// { version: 1, components: [
//   { id: "V1", type: "vsource", nodes: ["in", "0"], ac: { mag: 1 } }, … ], ground: "0" }
```

The format of a text input is detected: text starting with `{` is JSON, a single token without whitespace is base64, anything else is a netlist. Set it explicitly with `format`:

```ts
new ElecMap(text, { format: "netlist" }); // a netlist, even if it looks like something else
new ElecMap(token, { format: "base64" });
```

The base64 token is the compact JSON document in UTF-8, so it carries everything the JSON does. Every conversion goes through the JSON document: reading a netlist means netlist → JSON, exporting it means JSON → base64, so each format only needs a reader and a writer.

## Other simulators: SPICE and LTspice

`export("netlist")` keeps ElecMap's extensions (`OPAMP`, `STEP`, switches `ON`/`OFF`, inline device parameters). Two writers translate them for other tools:

| Method        | File   | Opens in                                                     |
| ------------- | ------ | ------------------------------------------------------------ |
| `toCir(opts)` | `.cir` | LTspice, ngspice, KiCad (simulation through ngspice), PSpice |
| `toAsc(opts)` | `.asc` | LTspice, as a schematic ready to simulate and edit           |

`opts.analysis` is the analysis written at the end, a line or a list of lines (default `".op"`), and `opts.idealGain` the open-loop gain given to ideal op-amps (default 10⁶).

```ts
const amp = new ElecMap(`.title Non-inverting amplifier
V1 in 0 STEP(0 100m 1m) AC 1
R1 m 0 1k
R2 m out 9k
X1 in m out OPAMP
D1 out lim IS=1e-14
R3 lim 0 10k`);

amp.toCir({ analysis: [".ac dec 50 10 10meg", ".tran 3m"] });
// * Non-inverting amplifier
// V1 in 0 PWL(0 0 1m 0 1.000001m 100m) AC 1
// R1 m 0 1k
// R2 m out 9k
// EX1 out 0 in m 1meg
// D1 out lim DMOD
// R3 lim 0 10k
// .model DMOD D(IS=10f)
// .ac dec 50 10 10meg
// .tran 3m
// .end
```

What `toCir` translates:

- **Names:** an element starts with the letter of what it becomes (`X1` above is an `E` source, `EX1`), flattened subcircuit names lose their dots (`X1.R1` → `RX1_R1`), nodes keep letters, digits and `_`, and the ground is `0` (`gnd` included). Names stay unique, case aside.
- **Op-amps:** ideal → a voltage-controlled source of gain 10⁶; with `GBW` → a subcircuit with one pole (`OPAMP_X1`), same response as in ElecMap; with rails only → a subcircuit whose gain stage is `B1 y 0 V=mid+half*tanh(…)`; with `GBW` and rails → the engine's model in behavioural sources: the pole first, then the rails, without windup, and `SR` as a clamp of the drive into the pole capacitor. Read back in ElecMap, that subcircuit gives the same transient as the op-amp itself. An output `IC=v` becomes `.ic V(x)=v` inside the subcircuit, on its internal node `x` (the pole node; with rails alone, a node behind a 1 Ω resistor that only the initial operating point holds): a `.ic` on the output node itself would do nothing, since the subcircuit's `E1` drives it. ElecMap reads that `.ic` back with a warning and ignores it.

  ```ts
  const astable = new ElecMap(`.title Astable
  X1 p m out OPAMP VSAT=15 IC=15
  R1 out m 10k
  C1 m 0 100n
  R2 out p 10k
  R3 p 0 10k`);

  astable.toCir({ analysis: ".tran 5m" });
  // …
  // .subckt OPAMP_X1 inp inn out
  // * gain 1meg, output between -15 V and 15 V
  // B1 y 0 V=0+15*tanh(66.6666666667k*(V(inp)-V(inn)))
  // R1 y x 1
  // E1 out 0 x 0 1
  // .ic V(x)=15
  // .ends
  // .tran 5m
  // .end
  ```

- **Switches:** closed → a 0 V source (or a resistor `RON`), open → a resistor `ROFF`, or nothing when `ROFF` is infinite.
- **Sources:** `STEP` → `PWL` with a 1 ns rise; the waveform comes before `AC` (the order LTspice writes).
- **Devices:** inline parameters → one `.model` card per distinct set (`DMOD`, `NPNMOD`…); named models keep their name, `W`/`L` stay on the MOSFET line.
- **Behavioural sources:** `^` → `**` (in LTspice `^` is XOR). Write `if(c, a, b)` rather than `c ? a : b`, and `&&`/`||` rather than `&`/`|`: ngspice and LTspice differ on these. ngspice only reads `I()` of a voltage source.

The `.cir` reads back in ElecMap with the same results: `new ElecMap(amp.toCir())` gives the same operating point (within 10⁻⁴ for ideal op-amps).

An op-amp with `GBW`, rails and `SR` reads back with the same transient: here the output ramps at `SR` towards a 12 V rail.

```ts
const slew = new ElecMap(`
V1 in 0 PULSE(0 5 1u 1n 1n 50u 100u)
X1 in m out OPAMP GAIN=1e5 GBW=1meg VPOS=12 VNEG=-12 SR=0.5meg
R1 out m 20k
R2 m 0 10k
`);
const out = (c: ElecMap, t: number) => {
  const r = c.transient({ tStop: 30e-6, tStep: 0.05e-6 });
  return r.voltage("out")[r.time.findIndex((x) => x >= t - 1e-15)]!.toFixed(3);
};
const readBack = new ElecMap(slew.toCir());
[out(slew, 5e-6), out(readBack, 5e-6)]; // ["2.000", "2.000"]   (0.5 V/µs from 1 µs)
[out(slew, 28e-6), out(readBack, 28e-6)]; // ["11.993", "11.993"]   (at the 12 V rail)
```

`toAsc` draws the schematic of [`layout()`](./schematics.md) with LTspice's symbols, the same elements and values as `toCir`, and the `.model` cards and analysis in a directive:

```ts
const asc = amp.toAsc({ analysis: ".tran 3m" });
asc.split("\n").filter((l) => l.startsWith("SYMBOL"));
// ["SYMBOL voltage 0 464 R0", "SYMBOL res -16 80 R0", "SYMBOL res 144 -112 R270",
//  "SYMBOL Opamps\\opamp 192 -32 R0", "SYMBOL diode 512 16 R270", "SYMBOL res 688 80 R0"]
asc
  .split("\n")
  .filter((l) => l.startsWith("FLAG"))
  .map((l) => l.split(" ")[3]);
// ["in", "0", "m", "0", "out", "lim", "0"]    every net is named: plot V(out) in LTspice
asc.split("\n").at(-2);
// "TEXT -64 704 Left 2 !.model DMOD D(IS=10f)\\n.lib opamp.sub\\n.tran 3m"
```

- Op-amps use LTspice's `opamp` symbol and model (`.lib opamp.sub`, `Aol` and `GBW`; an ideal op-amp gets `Aol=1meg GBW=1t`). That model has no rails: an op-amp with rails keeps its `OPAMP_X1` subcircuit.
- Wires only touch at their ends. The drawing is checked against the netlist before it is written, and a net that LTspice would read differently is joined by labels instead of wires.
- `K` couplings and open switches have no symbol: they are written as a directive and a comment.

In the [playground](https://loangue.github.io/ElecMap/playground/), the **SPICE** and **LTspice** entries of the **Download** menu above the schematic editor download these files with the analysis of the open tab.

## Validation

`compile()` runs `validateCircuit()` and throws an `ElecMapError` with code `INVALID_CIRCUIT` if any error is found. Every issue is listed in `error.details.issues`, so a UI can highlight the faulty component or node. Warnings are kept in `circuit.warnings`.

| Code                  | Severity | Meaning                                                      |
| --------------------- | -------- | ------------------------------------------------------------ |
| `MALFORMED`           | error    | Document or component has the wrong shape                    |
| `UNKNOWN_TYPE`        | error    | Unsupported component type                                   |
| `INVALID_NODES`       | error    | Wrong number of nodes                                        |
| `INVALID_VALUE`       | error    | Missing, non-finite or out-of-range value                    |
| `DUPLICATE_ID`        | error    | Two components share an id                                   |
| `UNKNOWN_REFERENCE`   | error    | Controlling source, coupled inductor or control node missing |
| `EMPTY_CIRCUIT`       | error    | No component                                                 |
| `NO_GROUND`           | error    | Nothing is connected to the ground                           |
| `FLOATING_NODE`       | error    | Node without any path to ground                              |
| `VOLTAGE_SOURCE_LOOP` | error    | Loop made only of voltage sources / ideal shorts             |
| `NO_DC_PATH`          | warning  | Node only reachable through capacitors / current sources     |
| `INDUCTOR_LOOP`       | warning  | Loop of inductors and voltage sources (singular in DC)       |
| `SHORTED_COMPONENT`   | warning  | Both terminals on the same node                              |
| `DANGLING_NODE`       | warning  | Node connected to a single terminal                          |

`ElecMap.transferWarnings` returns two more warning codes, described in [Transfer functions](transfer-functions.md): `POSITIVE_FEEDBACK` (right-half-plane poles) and `FEEDBACK_CHECK_FAILED` (the positive-feedback check could not run).

## Compiled circuit

`CompiledCircuit` is immutable (its document is deeply frozen):

| Member                                            | Description                               |
| ------------------------------------------------- | ----------------------------------------- |
| `nodes`                                           | non-ground node names, in MNA index order |
| `nodeIndex(name)`                                 | index of a node, `-1` for ground          |
| `hasNode(name)`, `isGround(name)`                 | node lookups (aliases included)           |
| `components`, `component(id)`, `hasComponent(id)` | component lookups                         |
| `warnings`, `parserWarnings`                      | non-fatal remarks                         |
| `toJSON()`, `toSpice()`                           | export (mutable copy / netlist)           |
