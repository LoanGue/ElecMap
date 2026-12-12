---
title: Domaine temporel
category: Guides
---

# Domaine temporel

Deux outils complémentaires :

| Outil                               | Ce qu'il fait                            | Idéal pour                                                      |
| ----------------------------------- | ---------------------------------------- | --------------------------------------------------------------- |
| `H.stepResponse()`, `H.response()`… | réponse exacte calculée à partir de H(s) | une entrée, une sortie, état initial nul                        |
| `circuit.transient()`               | simulation pas à pas du circuit complet  | toutes les tensions et tous les courants, formes d'onde réelles |

## Réponse indicielle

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
step.value; // V(out) quand V1 passe de 0 à 1 V
```

Les grandeurs qui la caractérisent :

```ts
H.stepInfo();
// {
//   finalValue: 1,
//   peak: 1.7286,          valeur maximale
//   peakTime: 0.00032,     s
//   overshoot: 72.86,      %
//   riseTime: 0.000111,    s, 10 % → 90 %
//   settlingTime: 0.00384  s, à 2 % de la valeur finale
// }
```

## Réponse impulsionnelle

```ts
const rc = new ElecMap(`
V1 in 0 AC 1
R1 in out 1k
C1 out 0 100n
`).transferFunction("out");

rc.impulseResponse({ tStop: 2e-4, points: 3 }).value;
// [10000, 5134.2, 2636.0, 1353.4]    h(t) = (1/RC)·e^(−t/RC)
```

Si H(s) a une transmission directe (même degré au numérateur et au dénominateur), sa partie de Dirac est renvoyée séparément dans `impulse`.

## Réponse à un signal d'entrée quelconque

```ts
const sine = (t: number) => Math.sin(2 * Math.PI * 1000 * t);
const out = rc.response(sine, { tStop: 3e-3, points: 300 });
// out.time, out.value : inclut le régime transitoire de démarrage, contrairement à apply()
```

## Simulation transitoire

`transient` simule le circuit complet. Les sources conservent la forme d'onde écrite dans la netlist (`SIN`, `PULSE`, `PWL`, `EXP`) :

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
tr.voltage("out"); // V, une valeur par instant
tr.current("L1"); // A
tr.power("R1"); // W
```

<figure class="em-figure">
{@include ./figures/rlc-transient.svg}
<figcaption>La simulation (orange) coïncide avec la réponse indicielle exacte calculée à partir de H(s) (pointillés) jusqu'à la retombée de l'entrée à 0,5 ms</figcaption>
</figure>

### Options

```ts
circuit.transient({
  tStop: 10e-3, // instant final (s)
  tStep: 1e-6, // pas de temps (s), par défaut tStop / 1000
  method: "gear2", // "gear2" (par défaut), "trap" ou "euler"
  initial: "op", // partir du point de fonctionnement continu ("op"), des valeurs IC= ("ic"), ou "auto"
  inputs: {
    // remplacer une source : objet forme d'onde, constante, ou toute fonction du temps
    V1: { kind: "pulse", v1: 0, v2: 5, width: 1e-3, period: 2e-3 },
  },
});
```

### Conditions initiales

Les condensateurs et les bobines acceptent une valeur initiale avec `IC=` :

```ts
const discharge = new ElecMap(`
R1 a 0 1k
C1 a 0 1u IC=5
`);
const d = discharge.transient({ tStop: 5e-3 });
d.voltage("a"); // part de 5 V, décroît avec τ = 1 ms
```

Avec `initial: "auto"` (par défaut), un circuit sans point de fonctionnement continu, comme une source de courant qui charge un condensateur, part de l'état `"ic"` (0 V, ou les valeurs `IC=` données) au lieu de lever une erreur. `initial: "op"` lève toujours `SINGULAR_MATRIX`, comme `"auto"` quand aucun condensateur ni inductance ne se trouve dans la coupe fautive (un circuit qui n'en a aucun) : l'erreur est alors celle du continu, avec les nœuds flottants dans `details.nodes`.

```ts
const integrator = new ElecMap(`
I1 0 a 1m
C1 a 0 1u
`);
integrator.transient({ tStep: 1e-4, tStop: 1e-3 }).voltage("a").at(-1); // 1 V : rampe de 1 V/ms depuis 0
```

### Points de rupture des sources

Les coins des sources `PULSE`, `PWL`, `STEP`, `SIN` et `EXP` sont ajoutés aux instants calculés, et l'intégration redémarre après chacun d'eux : un front situé entre deux points de la grille n'est ni sauté ni décalé. Une impulsion plus étroite que le pas reste visible :

```ts
const narrow = new ElecMap(`
V1 in 0 PULSE(0 5 0.25u 1n 1n 0.5u 10u)
R1 in out 1k
C1 out 0 1n
`);
const n = narrow.transient({ tStop: 3e-6, tStep: 1e-6 });
n.time.length; // 8 : les quatre coins de l'impulsion entre 0, 1, 2 et 3 µs
Math.max(...n.voltage("out")).toFixed(2); // "1.98" : proche de 5·(1 − e^−0,5) = 1,97 à la fin de l'impulsion
```

Une source donnée comme fonction du temps dans `inputs` n'a pas de coins connus : ses sauts ne sont vus que lorsqu'ils tombent sur la grille.

## Saturation d'un AOP : un trigger de Schmitt

`VSAT=v` (ou `VPOS=v VNEG=v`) borne la sortie d'un AOP : elle sature progressivement entre les rails, un élément non linéaire résolu par Newton-Raphson. Dans un trigger de Schmitt inverseur, la réaction positive `R1`, `R2` place les seuils à `±VSAT·R1/(R1 + R2) = ±7,5 V` :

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

- Dans la bande d'hystérésis, les deux sorties sont solutions. Le calcul DC part de 0 V : la sortie va au rail opposé à l'entrée.
- Un AOP idéal avec rails utilise un gain en boucle ouverte de 10⁶. Aucune dynamique supplémentaire n'est nécessaire : chaque résolution de Newton part de la réponse en boucle ouverte aux entrées, donc la sortie bascule en un pas de temps au franchissement d'un seuil.
- Avec `GBW`, les rails agissent après le pôle : voir [bande passante et rails](#bande-passante-et-rails).
- Les analyses petit signal sont linéarisées au point de fonctionnement : un AOP saturé a un gain d'environ 0.

```ts
const amp = new ElecMap("V1 p 0 10\nX1 p m out OPAMP GAIN=1e5 VSAT=15\nR2 m out 1k\nR1 m 0 1k");
amp.operatingPoint().voltage("out"); // 15.0000005
amp.transferFunction("out").dcGain(); // 2e-7
```

### Bande passante et rails

Avec `GBW`, la sortie suit la réponse à un pôle `A/(1 + s·A/(2π·GBW))` jusqu'à atteindre un rail, s'y arrête (un basculement régénératif peut le dépasser d'une fraction de pour cent avec un pas long), et le quitte dès que les entrées le demandent : les rails ne chargent pas le pôle au-delà de la saturation. Un échelon de 0,5 V dans un étage non inverseur ×10 monte avec la constante de temps en boucle fermée `10/(2π·GBW) ≈ 1,59 µs` ; un échelon de 2 V écrête à 15 V et redescend avec la même constante de temps quand l'entrée retombe à 101 µs :

```ts
const x10 = (step: number) => `V1 in 0 PULSE(0 ${step} 1u 1n 1n 100u 200u)
X1 in m out OPAMP GAIN=1e5 GBW=1e6 VSAT=15
R2 m out 9k
R1 m 0 1k`;
const at = (r: TransientResult, t: number) => r.voltage("out")[r.time.findIndex((x) => x >= t)];

const small = new ElecMap(x10(0.5)).transient({ tStop: 20e-6, tStep: 10e-9 });
[at(small, 2.6e-6), at(small, 20e-6)]; // [3.1697, 4.9995]   5·(1 − e^(−1,6/1,59)) = 3,170
const big = new ElecMap(x10(2)).transient({ tStop: 110e-6, tStep: 10e-9 });
[Math.max(...big.voltage("out")), at(big, 102.6e-6)]; // [15, 5.4939]   15·e^(−1,6/1,59) = 5,49
```

Avec `SR=v` (JSON `sr`, en V/s, avec `GBW` et les rails uniquement), la sortie ne varie pas plus vite que `v`, comme le permet la vitesse de balayage d'un AOP réel. Le même échelon de 2 V, qui atteint 15 V en moins d'une microseconde ci-dessus, monte alors en rampe à environ 1 V/µs. La pente est atteinte progressivement, elle reste donc un peu sous `v` (0,99 V/µs ici), et les petits signaux ne changent pas :

```ts
const limited = x10(2).replace("VSAT=15", "VSAT=15 SR=1meg");
const ramp = new ElecMap(limited).transient({ tStop: 30e-6, tStep: 10e-9 });
[at(ramp, 6e-6), at(ramp, 11e-6), at(ramp, 20e-6)]; // [4.9789, 9.9376, 14.9998]
```

- Un pas de temps dont la résolution de Newton ne converge pas, comme un basculement régénératif plus rapide que le pas, est résolu à nouveau en sous-pas d'Euler implicite, divisés par deux autant que nécessaire.

La butée d'un rail est un mode bien plus rapide que le pas, que la règle des trapèzes laisse osciller. Avec `trap`, un pas qui part d'un rail, ou dont le résultat trapézoïdal atteint ou quitte un rail, prend donc la formule BDF2 de `gear2`, et le premier pas revenu entre les rails redémarre avec de courts sous-pas. Un astable dont le pôle `A/(2π·GBW)` = 1,6 µs est bien plus court que le pas de 10 µs bascule aussi proprement qu'avec `gear2`, sans dépassement (960 changements de signe et une période fausse auparavant) :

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
[Math.max(...out.map(Math.abs)).toFixed(3), swings]; // ["15.001", 18]   9 périodes de 2RC·ln 3 = 2,2 ms
```

Le choix vaut pour tout le circuit : tant qu'un AOP avec `GBW` est sur un rail, chaque pas prend BDF2, qui amortit. Un circuit LC ailleurs dans le montage perd alors l'énergie que `trap` conserve sinon. Ci-dessous, le circuit LC garde son amplitude seul et en perd 97 % en 20 ms à côté d'un AOP maintenu à 15 V. Un pas plus court amortit moins ; une simulation à part garde le circuit LC sans pertes.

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

### Démarrer un oscillateur

Un oscillateur sans source reste sur son équilibre (`V+ = V− = 0`, sortie à 0 V). Cet équilibre est instable, mais rien dans une simulation n'en écarte le circuit : un vrai montage démarre sur le bruit et les tensions de décalage. `IC=v` sur un AOP à rails maintient sa sortie à `v` pour l'état initial et le premier pas de temps, comme un exercice suppose `Vs = +Vsat` à `t = 0`. Avec `GBW`, le pôle part lui aussi chargé à `v`. Les condensateurs se chargent alors et le circuit oscille. `IC` ne change ni le point de fonctionnement ni les analyses petits signaux, et il est ignoré avec `initial: "op"`.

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

## Formes d'onde

| SPICE                                       | `kind` JSON | Forme                                         |
| ------------------------------------------- | ----------- | --------------------------------------------- |
| `SIN(offset amplitude freq …)`              | `sine`      | sinusoïde, retard et amortissement optionnels |
| `PULSE(v1 v2 delay rise fall width period)` | `pulse`     | train d'impulsions trapézoïdales              |
| `PWL(t1 v1 t2 v2 …)`                        | `pwl`       | linéaire par morceaux                         |
| `EXP(v1 v2 td1 tau1 td2 tau2)`              | `exp`       | montée et descente exponentielles             |
| JSON uniquement                             | `step`      | échelon de `v1` à `v2` à l'instant `delay`    |
