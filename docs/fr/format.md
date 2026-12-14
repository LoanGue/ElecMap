# Formats de circuit

ElecMap accepte deux entrées, toutes deux transformées en un **circuit compilé** unique par `compile()` :

1. une **netlist SPICE**, le format texte standard de l'industrie ;
2. le **format JSON canonique**, un document typé et lisible par machine, qui est aussi la forme sous laquelle ElecMap stocke les circuits en interne.

```ts
import { compile } from "elecmap";

const circuit = compile(`
V1 in 0 AC 1
R1 in out 1k
C1 out 0 100n
`);

circuit.nodes; // ["in", "out"]
circuit.toJSON(); // JSON canonique
circuit.toSpice(); // de nouveau une netlist
```

Une chaîne commençant par `{` est analysée comme du JSON, toute autre chaîne comme du SPICE. Un objet JavaScript est traité comme un document JSON.

## Netlist SPICE

### Valeurs

Les nombres acceptent les suffixes d'échelle SPICE (insensibles à la casse). Les lettres d'unité finales sont ignorées.

| Suffixe | Facteur | Suffixe  | Facteur |
| ------- | ------- | -------- | ------- |
| `T`     | 10¹²    | `m`      | 10⁻³    |
| `G`     | 10⁹     | `u`, `µ` | 10⁻⁶    |
| `MEG`   | 10⁶     | `n`      | 10⁻⁹    |
| `k`     | 10³     | `p`      | 10⁻¹²   |
| `mil`   | 25,4 µm | `f`      | 10⁻¹⁵   |

Exemples : `1k`, `4.7u`, `100nF`, `1e-3`, `2MEG`. La notation européenne est également prise en charge : `4k7` = 4,7 kΩ, `1R5` = 1,5 Ω, `2u2` = 2,2 µ.

> ⚠️ Comme dans SPICE, `M` signifie **milli** (utilisez `MEG` pour méga) et `F` signifie **femto** : écrivez `100nF`, pas `100F`.

### Éléments

| Ligne                                                                              | Composant                                                                |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `Rname n1 n2 value`                                                                | résistance (Ω)                                                           |
| `Cname n1 n2 value [IC=v]`                                                         | condensateur (F), tension initiale                                       |
| `Lname n1 n2 value [IC=i]`                                                         | bobine (H), courant initial                                              |
| `Vname n+ n- [DC v] [AC mag [phase]] [wave]`                                       | source de tension indépendante                                           |
| `Iname n+ n- [DC i] [AC mag [phase]] [wave]`                                       | source de courant indépendante                                           |
| `Ename n+ n- nc+ nc- gain`                                                         | source de tension commandée en tension                                   |
| `Gname n+ n- nc+ nc- gm`                                                           | source de courant commandée en tension                                   |
| `Fname n+ n- Vctrl gain`                                                           | source de courant commandée en courant                                   |
| `Hname n+ n- Vctrl r`                                                              | source de tension commandée en courant                                   |
| `Bname n+ n- V=expr` / `I=expr`                                                    | source comportementale (voir [guide](./behavioral-sources.md))           |
| `Kname L1 L2 k`                                                                    | bobines couplées, `0 < k ≤ 1`                                            |
| `Xname in+ in- out OPAMP [GAIN=a] [GBW=f] [VSAT=v \| VPOS=v VNEG=v] [SR=v] [IC=v]` | amplificateur opérationnel _(extension ElecMap)_                         |
| `Xname node… NAME [K=v…]`                                                          | instance de sous-circuit (voir [plus bas](#sous-circuits-et-paramètres)) |
| `Sname n1 n2 ON\|OFF [RON=r] [ROFF=r]`                                             | interrupteur à état fixe _(extension ElecMap)_                           |
| `Dname anode cathode [model] [area] [K=v…]`                                        | diode, Zener (voir [diodes](./diodes.md))                                |
| `.model name D(IS=… N=… RS=… BV=…)`                                                | carte de modèle de diode                                                 |
| `Qname c b e [sub] [model] [area] [K=v…]`                                          | transistor bipolaire (voir [transistors](./transistors.md))              |
| `Mname d g s [b] model [W=w] [L=l] [K=v…]`                                         | MOSFET, substrat relié à la source s'il est omis                         |
| `.model name NPN                                                                   | PNP(IS=… BF=… VAF=…)`                                                    | carte de modèle bipolaire         |
| `.model name NMOS                                                                  | PMOS(VTO=… KP=… LAMBDA=…)`                                               | carte de modèle MOSFET (niveau 1) |

Un nombre seul après les nœuds d'une source est sa valeur continue (`V1 a 0 5`). Les phases sont en degrés.

**Formes d'onde** (analyse transitoire) : `SIN(offset amplitude freq [delay [damping [phase]]])`, `PULSE(v1 v2 [delay rise fall width period])`, `PWL(t1 v1 t2 v2 …)`, `EXP(v1 v2 [td1 tau1 td2 tau2])`, `STEP(v1 v2 [delay])` _(extension)_. Les virgules et un espace avant `(` sont autorisés.

### Syntaxe

- `*` en début de ligne commence un commentaire ; `;` et `$` commencent des commentaires en fin de ligne. `$` ne compte qu'en début de mot, suivi ou non d'une espace : dans `R1 a 0 1k $note` il ouvre un commentaire, dans le nom de nœud `N$1` non. Un titre garde son `$` : `.title Price $5 filter`, ou le même texte sur la ligne de titre.
- Une ligne commençant par `+` prolonge la ligne précédente.
- **Ligne de titre :** en SPICE classique, la première ligne est toujours un titre. ElecMap la détecte automatiquement : la première ligne n'est un titre que si elle ne s'analyse pas comme un élément. Une première ligne qui commence comme un élément (`V1 a 0 SIN(0 1 1k`, sans sa `)`) mais ne s'analyse pas reste le titre, avec un avertissement qui donne l'erreur d'analyse ; de même pour une ligne numérotée de trois mots à laquelle manque la valeur (`R1 a 0`). À l'inverse, un titre qui s'analyse par hasard comme un élément est lu comme tel, et un avertissement le signale quand le nom de l'élément n'est pas numéroté (`R1`, `XU1` n'en lèvent aucun). Forcez la ligne de titre avec `compile(src, { spice: { titleLine: true } })`, ou utilisez `.title My circuit`.

  ```ts
  import { parseSpice } from "elecmap";

  const { circuit, warnings } = parseSpice(`Low pass filter 1kHz
  V1 in 0 1
  R1 in out 1k
  C1 out 0 159n`);
  circuit.components.map((c) => c.id); // ["Low", "V1", "R1", "C1"] : "Low" est une inductance
  warnings;
  // ['Line 1: read as element "Low"; if it is a title, start it with .title or pass titleLine: true']
  ```

- Rien n'est ignoré en silence sur une ligne d'élément : un mot en trop (`R1 a 0 1k junk`, `E1 o 0 a b 10 junk`, sur tout élément), un paramètre que l'élément ne prend pas (`M=` sur une résistance, un `GWB=` mal orthographié sur un ampli-op, autre chose que `RON`/`ROFF` sur un interrupteur), une forme d'onde avec trop d'arguments, une seconde forme d'onde, ou une seconde valeur `DC` ou `AC` sur une même source lève une `PARSE_ERROR` qui le nomme. Les paramètres LTspice qu'ElecMap ne modélise pas sont ignorés avec un avertissement (`R1: parameter Rser ignored (not modelled)`), pour que les netlists LTspice restent importables : `TC`, `TC1`, `TC2` sur les résistances, `Rser`, `Rpar`, `Cpar`, `Lser` sur les condensateurs, `Rser`, `Rpar`, `Cpar` sur les inductances.

  ```ts
  import { parseSpice } from "elecmap";

  parseSpice("V1 in 0 1\nE1 out 0 in 0 10 junk"); // lève PARSE_ERROR : Line 2: E1: unexpected "junk"
  parseSpice("R1 in 0 1k\nV1 in 0 DC 1 DC 2"); // lève PARSE_ERROR : Line 2: V1: more than one DC value
  ```

- `.end` arrête l'analyse : les lignes qui le suivent sont ignorées, avec un avertissement dans `circuit.parserWarnings`. Les autres directives (`.ac`, `.tran`, `.op`…) sont ignorées et signalées dans `circuit.parserWarnings`.
- Le nœud de masse est `0` ; `gnd` quelle que soit sa casse (`gnd`, `GND`, `Gnd`…) en est un alias, dans les netlists SPICE comme dans les documents JSON. Utilisez `compile(src, { ground: "ref" })` pour choisir un autre nom.
- **Casse :** les lettres d'éléments, les mots-clés et les noms de `.model` et de `.param` ignorent la casse. Les noms de nœuds et d'éléments la respectent, masse exceptée : `A` et `a` sont deux nœuds, `R1` et `r1` deux composants. Comme la plupart des simulateurs SPICE ignorent la casse, deux noms qui ne diffèrent que par elle lèvent un avertissement dans `circuit.parserWarnings` : `nodes "A" and "a" differ only by case; names are case-sensitive`.

### Sous-circuits et paramètres

Un bloc `.subckt` définit un circuit réutilisable ; chaque ligne `X` en place une copie. Les paramètres s'écrivent `{expression}` dans les valeurs des éléments :

```ts
const c = new ElecMap(`
* Deux étages Sallen-Key : un passe-bas de Butterworth d'ordre 4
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
c.components().find((x) => x.id === "X1.C1")?.value; // 1,7227e-8 F = 2·0,5412 / (2π · 1 kHz · 10 kΩ)

const H = c.transferFunction({ input: "V1", output: "out" });
H.order; // 4
H.cutoffFrequency(); // 1000,0 Hz
20 * Math.log10(H.evaluate(2000).abs()); // -24,1 dB  (ordre 4 : -24 dB par octave)
```

- **Définition :** `.subckt NOM port… [PARAMS:] [K=défaut…]` … `.ends [NOM]`. Les blocs peuvent apparaître n'importe où, avant ou après leur utilisation. Un `.subckt` à l'intérieur d'un autre n'est pas autorisé, mais un sous-circuit peut instancier d'autres sous-circuits (lignes `X` dans le corps).
- **Instance :** `Xnom nœud… NOM [K=valeur…]`, avec un nœud par port. Les valeurs de l'instance remplacent les valeurs par défaut ; elles sont évaluées dans la portée de l'appelant, donc `R={2*RBASE}` peut utiliser un paramètre global.
- **Mise à plat :** le circuit est développé à la lecture. Dans `X1`, l'élément `R1` devient `X1.R1` et le nœud interne `a` devient `X1.a` ; les ports sont remplacés par les nœuds de l'instance, et la masse (`0`, `gnd`) reste globale. Les références à d'autres éléments du bloc (sources de commande de `F`/`H`, inductances de `K`) sont renommées de la même façon. Chaque élément peut alors être sondé : `c.voltage("X1.a")`, `c.current("X2.R1")`.
- **Taille :** le circuit mis à plat est limité à 10 000 composants et 40 000 instances de sous-circuit, bien au-delà de ce que le solveur dense traite en un temps raisonnable (un point de fonctionnement de 10 000 composants prend déjà quelques secondes). La lecture s'arrête au premier composant ou à la première instance au-delà de la limite, avant de développer la suite. La ligne indiquée est celle du corps du `.subckt` où la limite est franchie, pas la ligne `X` de premier niveau. Un bloc qui double à chaque niveau (`S0` contenant `R1 a b 1k` en ligne 2, puis `S1` à `S30` qui instancient chacun deux fois le précédent, et `Xtop in 0 S30`) échoue aussitôt avec `PARSE_ERROR` « Line 2: the expanded circuit exceeds 10000 parts » : la ligne 2 est `R1` dans `S0`, où le 10 001e composant est produit.
- **Paramètres :** `.param K=valeur…` définit des paramètres globaux. Les expressions acceptent les nombres avec suffixes SPICE (`1k`, `4k7`), `+ - * /`, `^` ou `**`, les parenthèses, `pi`, `e` et les fonctions `sqrt exp log ln log10 abs sin cos tan atan min max pow`. Les noms sont insensibles à la casse.
- Les cartes `.model` sont globales, même écrites dans un bloc. `X… OPAMP` reste l'AOP intégré.
- **Export :** `toSpice()` et `export("netlist")` écrivent le circuit mis à plat (`X1.R1 in X1.a 10k`), qui se relit tel quel : le type d'un élément est donné par la première lettre après le dernier `.`.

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

- Toutes les valeurs sont de simples nombres en unités SI, les phases sont en degrés.
- `nodes` suit l'ordre des bornes de chaque type (voir [components.md](./components.md)).
- Les types TypeScript (`CircuitJSON`, `ComponentJSON`, …) et un JSON Schema (`CIRCUIT_SCHEMA`, draft 2020-12) sont exportés pour les éditeurs et les validateurs externes.

## Exporter et partager

`export(format)` écrit le circuit dans l'un des trois formats d'échange, et le constructeur sait tous les relire :

| Format      | `export` renvoie          | Usage                                                                         |
| ----------- | ------------------------- | ----------------------------------------------------------------------------- |
| `"json"`    | un objet `CircuitJSON`    | le document canonique, utilisé en interne                                     |
| `"netlist"` | du texte SPICE            | lisible par un humain et par d'autres simulateurs                             |
| `"base64"`  | un jeton sûr pour les URL | une seule chaîne sans espace, prête à être envoyée dans une URL ou un message |

```ts
const c = new ElecMap("V1 in 0 AC 1\nR1 in out 1k\nC1 out 0 100n");

const token = c.export("base64");
// "eyJ2ZXJzaW9uIjoxLCJjb21wb25lbnRzIjpbeyJpZCI6IlYxIiwidHlwZSI6InZzb3VyY2Ui…"
token.length; // 310    caractères [A-Za-z0-9_-], utilisable tel quel dans une URL

const copy = new ElecMap(token); // le format est détecté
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

Le format d'un texte est détecté : un texte commençant par `{` est du JSON, un seul mot sans espace est du base64, tout le reste est une netlist. On peut le fixer avec `format` :

```ts
new ElecMap(text, { format: "netlist" }); // une netlist, même si elle ressemble à autre chose
new ElecMap(token, { format: "base64" });
```

Le jeton base64 est le document JSON compact en UTF-8 : il transporte donc tout ce que porte le JSON. Toutes les conversions passent par le document JSON : lire une netlist, c'est netlist → JSON ; l'exporter en base64, c'est JSON → base64. Chaque format n'a donc besoin que d'un lecteur et d'un écrivain.

## Autres simulateurs : SPICE et LTspice

`export("netlist")` garde les extensions d'ElecMap (`OPAMP`, `STEP`, interrupteurs `ON`/`OFF`, paramètres de composants en ligne). Deux fonctions d'écriture les traduisent pour d'autres outils :

| Méthode       | Fichier | S'ouvre dans                                               |
| ------------- | ------- | ---------------------------------------------------------- |
| `toCir(opts)` | `.cir`  | LTspice, ngspice, KiCad (simulation par ngspice), PSpice   |
| `toAsc(opts)` | `.asc`  | LTspice, sous forme de schéma prêt à simuler et à modifier |

`opts.analysis` est l'analyse écrite à la fin, une ligne ou une liste de lignes (`".op"` par défaut), et `opts.idealGain` le gain en boucle ouverte donné aux AOP idéaux (10⁶ par défaut).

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

Ce que `toCir` traduit :

- **Noms :** un élément commence par la lettre de ce qu'il devient (`X1` ci-dessus est une source `E`, `EX1`), les noms issus des sous-circuits perdent leurs points (`X1.R1` → `RX1_R1`), les nœuds gardent lettres, chiffres et `_`, et la masse est `0` (`gnd` compris). Les noms restent uniques, sans tenir compte de la casse.
- **AOP :** idéal → source commandée en tension de gain 10⁶ ; avec `GBW` → sous-circuit à un pôle (`OPAMP_X1`), même réponse que dans ElecMap ; avec rails seuls → sous-circuit dont l'étage de gain est `B1 y 0 V=mid+half*tanh(…)` ; avec `GBW` et rails → le modèle du moteur en sources comportementales : le pôle d'abord, puis les rails, sans emballement (windup), et `SR` comme limite de la commande du condensateur du pôle. Relu dans ElecMap, ce sous-circuit donne le même transitoire que l'AOP lui-même. Une condition initiale de sortie `IC=v` devient `.ic V(x)=v` dans le sous-circuit, sur son nœud interne `x` (le nœud du pôle ; avec les rails seuls, un nœud derrière une résistance de 1 Ω que seul le point de fonctionnement initial maintient) : un `.ic` sur le nœud de sortie lui-même n'aurait aucun effet, puisque le `E1` du sous-circuit le pilote. Relu dans ElecMap, ce `.ic` est ignoré avec un avertissement.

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

- **Interrupteurs :** fermé → source de 0 V (ou résistance `RON`), ouvert → résistance `ROFF`, ou rien si `ROFF` est infini.
- **Sources :** `STEP` → `PWL` avec une montée de 1 ns ; la forme d'onde précède `AC` (l'ordre qu'écrit LTspice).
- **Composants :** paramètres en ligne → une carte `.model` par jeu distinct (`DMOD`, `NPNMOD`…) ; les modèles nommés gardent leur nom, `W`/`L` restent sur la ligne du MOSFET.
- **Sources comportementales :** `^` → `**` (dans LTspice, `^` est le OU exclusif). Écrivez `if(c, a, b)` plutôt que `c ? a : b`, et `&&`/`||` plutôt que `&`/`|` : ngspice et LTspice diffèrent sur ces points. ngspice ne lit `I()` que pour une source de tension.

Le `.cir` se relit dans ElecMap avec les mêmes résultats : `new ElecMap(amp.toCir())` donne le même point de fonctionnement (à 10⁻⁴ près pour les AOP idéaux).

Un AOP avec `GBW`, rails et `SR` se relit avec le même transitoire : ici la sortie monte à `SR` vers un rail de 12 V.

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

`toAsc` dessine le schéma de [`layout()`](./schematics.md) avec les symboles de LTspice, les mêmes éléments et valeurs que `toCir`, et place les cartes `.model` et l'analyse dans une directive :

```ts
const asc = amp.toAsc({ analysis: ".tran 3m" });
asc.split("\n").filter((l) => l.startsWith("SYMBOL"));
// ["SYMBOL voltage 0 464 R0", "SYMBOL res -16 80 R0", "SYMBOL res 144 -112 R270",
//  "SYMBOL Opamps\\opamp 192 -32 R0", "SYMBOL diode 512 16 R270", "SYMBOL res 688 80 R0"]
asc
  .split("\n")
  .filter((l) => l.startsWith("FLAG"))
  .map((l) => l.split(" ")[3]);
// ["in", "0", "m", "0", "out", "lim", "0"]    chaque nœud est nommé : tracez V(out) dans LTspice
asc.split("\n").at(-2);
// "TEXT -64 704 Left 2 !.model DMOD D(IS=10f)\\n.lib opamp.sub\\n.tran 3m"
```

- Les AOP utilisent le symbole et le modèle `opamp` de LTspice (`.lib opamp.sub`, `Aol` et `GBW` ; un AOP idéal reçoit `Aol=1meg GBW=1t`). Ce modèle n'a pas de rails : un AOP avec rails garde son sous-circuit `OPAMP_X1`.
- Les fils ne se touchent que par leurs extrémités. Le dessin est vérifié par rapport à la netlist avant d'être écrit, et un nœud que LTspice lirait autrement est relié par des étiquettes plutôt que par des fils.
- Les couplages `K` et les interrupteurs ouverts n'ont pas de symbole : ils sont écrits en directive et en commentaire.

Dans le [playground](https://loangue.github.io/ElecMap/playground/), les entrées **SPICE** et **LTspice** du menu **Télécharger**, au-dessus de l'éditeur de schéma, téléchargent ces fichiers avec l'analyse de l'onglet ouvert.

## Validation

`compile()` exécute `validateCircuit()` et lève une `ElecMapError` de code `INVALID_CIRCUIT` si une erreur est trouvée. Chaque problème est listé dans `error.details.issues`, de sorte qu'une interface peut mettre en évidence le composant ou le nœud fautif. Les avertissements sont conservés dans `circuit.warnings`.

| Code                  | Gravité       | Signification                                                               |
| --------------------- | ------------- | --------------------------------------------------------------------------- |
| `MALFORMED`           | erreur        | Le document ou un composant n'a pas la bonne forme                          |
| `UNKNOWN_TYPE`        | erreur        | Type de composant non pris en charge                                        |
| `INVALID_NODES`       | erreur        | Nombre de nœuds incorrect                                                   |
| `INVALID_VALUE`       | erreur        | Valeur manquante, non finie ou hors limites                                 |
| `DUPLICATE_ID`        | erreur        | Deux composants partagent un identifiant                                    |
| `UNKNOWN_REFERENCE`   | erreur        | Source de commande, bobine couplée ou nœud de commande manquant             |
| `EMPTY_CIRCUIT`       | erreur        | Aucun composant                                                             |
| `NO_GROUND`           | erreur        | Rien n'est relié à la masse                                                 |
| `FLOATING_NODE`       | erreur        | Nœud sans aucun chemin vers la masse                                        |
| `VOLTAGE_SOURCE_LOOP` | erreur        | Maille constituée uniquement de sources de tension / courts-circuits idéaux |
| `NO_DC_PATH`          | avertissement | Nœud accessible uniquement à travers des condensateurs / sources de courant |
| `INDUCTOR_LOOP`       | avertissement | Maille de bobines et de sources de tension (singulière en continu)          |
| `SHORTED_COMPONENT`   | avertissement | Les deux bornes sur le même nœud                                            |
| `DANGLING_NODE`       | avertissement | Nœud relié à une seule borne                                                |

`ElecMap.transferWarnings` renvoie deux autres codes d'avertissement, décrits dans [Fonctions de transfert](transfer-functions.md) : `POSITIVE_FEEDBACK` (pôles à partie réelle positive) et `FEEDBACK_CHECK_FAILED` (la vérification de réaction positive n'a pas pu s'exécuter).

## Circuit compilé

`CompiledCircuit` est immuable (son document est gelé en profondeur) :

| Membre                                            | Description                                             |
| ------------------------------------------------- | ------------------------------------------------------- |
| `nodes`                                           | noms des nœuds hors masse, dans l'ordre des indices MNA |
| `nodeIndex(name)`                                 | indice d'un nœud, `-1` pour la masse                    |
| `hasNode(name)`, `isGround(name)`                 | recherche de nœuds (alias inclus)                       |
| `components`, `component(id)`, `hasComponent(id)` | recherche de composants                                 |
| `warnings`, `parserWarnings`                      | remarques non bloquantes                                |
| `toJSON()`, `toSpice()`                           | export (copie modifiable / netlist)                     |
