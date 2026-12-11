# Security policy

## Reporting a vulnerability

Vulnerabilities are reported privately through GitHub: **Security** tab of the repository,
then **Report a vulnerability** (https://github.com/LoanGue/ElecMap/security/advisories/new).
This is the only channel. A vulnerability never goes into a public issue or pull request.

A useful report gives the affected version or commit, the smallest netlist or JSON document
that triggers the problem, the API call or playground steps, and what an attacker gains.

## Supported versions

Before `1.0.0`, only the latest published minor version receives fixes; until the first
release, the latest commit on `main`. There are no maintained release branches.

## Scope

ElecMap parses netlists and documents that may come from untrusted sources (a shared file,
a playground link, a server endpoint that accepts circuits). The following count as
vulnerabilities:

- code execution from a netlist, a JSON document or an expression (`.param`, `{…}` values):
  expressions are parsed by ElecMap's own evaluator and never reach `eval` or `Function`;
- markup or script injection through the SVG output: every name, value and title written by
  `renderSvg` is escaped, so a part named `<script>` stays text;
- prototype pollution or a crash of the host process from a crafted JSON document;
- input that makes parsing, validation or an analysis hang or exhaust memory out of proportion
  to its size (catastrophic regular expression backtracking, unbounded subcircuit expansion,
  an analysis that never returns);
- in the playground (https://loangue.github.io/ElecMap/playground/): script injection through
  a shared link, a stored drawing or an imported file.

## Out of scope

- Wrong numerical results, convergence failures and missing warnings: they are bugs, reported
  in a public issue.
- Analysis time that grows with circuit size as documented: a large transient run or Monte Carlo
  campaign is expensive by design. A server that analyses untrusted circuits bounds the circuit
  size, the number of steps and samples, and the run time on its side.
- The `.cir` and `.asc` exports are text for SPICE simulators. What another simulator does with
  them is that simulator's concern.
