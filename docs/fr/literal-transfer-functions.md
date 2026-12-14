---
title: Fonctions de transfert littérales
category: Guides
---

# Fonctions de transfert littérales

Au lieu de nombres, obtenez H(s) écrite avec les noms des composants, comme dans un manuel. Le résultat est exact, et des valeurs peuvent y être réinjectées à tout moment.

## Du circuit à la formule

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

Cela fonctionne pour tout circuit linéaire. Le filtre de Sallen-Key :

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

L'amplificateur inverseur donne le bien connu `−Rf/R1` :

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

## Texte brut

```ts
H.toString();
// "V(out)/V1 = (1) / (1 + s*R1*C2 + s*R2*C2 + s^2*R1*R2*C1*C2)"
```

## Réinjecter des valeurs

`substitute` transforme la formule en une {@link TransferFunction} numérique. Les composants non mentionnés conservent leur valeur de la netlist :

```ts
const tuned = H.substitute({ C1: 20e-9 });
tuned.qFactor(); // 0.7071   (Butterworth)
tuned.naturalFrequency(); // 1125.4  (Hz)
tuned.bode(); // et toutes les autres méthodes de TransferFunction
```

C'est la façon la plus rapide d'explorer une conception : la formule est calculée une seule fois, puis chaque `substitute` est instantané.

<figure class="em-figure">
{@include ./figures/sallen-key-bode.svg}
<figcaption>Trois valeurs de C1, trois appels à <code>substitute</code></figcaption>
</figure>

## Ne garder littéraux que certains composants

Les autres composants sont remplacés par leur valeur :

```ts
filter.symbolicTransferFunction({ output: "out", symbols: ["C1", "C2"] }).toLatex();
```

<div class="em-math">\frac{1}{1 + \left(2 \times 10^{4}\right) C_{2} s + 10^{8} C_{1} C_{2} s^{2}}</div>

Cela garde aussi les grands circuits rapides : le coût croît avec le nombre de symboles.

## Renommer les symboles

```ts
filter.symbolicTransferFunction({ output: "out", names: { R1: "R_a", R2: "R_b" } }).toLatex();
// utilise R_a et R_b au lieu de R_{1} et R_{2}
```

### Même nom, même grandeur

Des composants de même nom sont une seule grandeur : l'expression est simplifiée en les supposant égaux, comme le fait un cours pour un Sallen-Key à résistances et condensateurs égaux.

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
H.substitute().naturalFrequency(); // 1591.5   (la valeur de R1 et C1)
H.substitute({ R2: 20e3 }).naturalFrequency(); // 795.8   (R change pour R1 et R2)
```

<div class="em-math">\frac{A_{E1}}{1 + R C \left(3 - A_{E1}\right) s + R^{2} C^{2} s^{2}}</div>

Le symbole partagé vaut la valeur du premier composant et liste les autres dans `shared` (`H.symbols[0].shared` vaut `["R2"]`).

## Puissances décroissantes

```ts
H.toLatex({ order: "descending" });
```

<div class="em-math">\frac{1}{R_{1} R_{2} C_{1} C_{2} s^{2} + C_{2} \left(R_{1} + R_{2}\right) s + 1}</div>

## Impédance littérale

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

L'impédance est vue entre `a` et la masse, sources éteintes (V1 devient un fil, donc R1 se retrouve en parallèle avec R2 et C1).

## Noms des symboles

| Composant                    | Symbole                            |
| ---------------------------- | ---------------------------------- |
| `R1`, `L1`, `C1`, `Rf`       | `R_{1}`, `L_{1}`, `C_{1}`, `R_{f}` |
| couplage `K1`                | inductance mutuelle `M_{K1}`       |
| `E1` (VCVS), `H1` (CCVS)     | `A_{E1}`, `r_{H1}`                 |
| `G1` (VCCS), `F1` (CCCS)     | `g_{G1}`, `\beta_{F1}`             |
| ampli-op `X1 … GAIN=… GBW=…` | `A_{X1}`, `\omega_{X1} = 2π·GBW/A` |

Un amplificateur opérationnel réel fait apparaître la bande passante :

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

`ω_{X1}` est le pôle en boucle ouverte, `2π·GBW/A`. Dans `substitute`, `X1` fixe le gain à GBW constant, donc `ω_{X1}` suit, et `"X1.gbw"` fixe le GBW en Hz :

```ts
const H = amp.symbolicTransferFunction("out"); // le circuit ci-dessus
H.symbols.map((s) => [s.name, s.value]);
// [["R1", 1000], ["Rf", 10000], ["A_X1", 100000], ["omega_X1", 62.83]]
H.substitute().cutoffFrequency(); // 90919 Hz   ≈ GBW / (1 + Rf/R1)
H.substitute({ X1: 2e5 }).cutoffFrequency(); // 90914 Hz   gain doublé, GBW constant
H.substitute({ "X1.gbw": 2e6 }).cutoffFrequency(); // 181838 Hz  GBW doublé
```

L'entrée est l'id d'une source. Une entrée en tension (`{ voltage: "in" }`) n'est pas encore prise en charge et lève `UNSUPPORTED` ; la `transferFunction` numérique l'accepte.

## Limites

- Les facteurs communs constitués d'un seul terme (`R_{1}`, `2`, `s`…) sont simplifiés ; un facteur comme `(1 + R_{1} C_{1} s)` partagé par le numérateur et le dénominateur ne l'est pas.
- Jusqu'à environ 30 inconnues. Au-delà, ne gardez littéraux que les composants intéressants avec `symbols`.
