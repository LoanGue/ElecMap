---
"elecmap": minor
---

Op-amp slew rate: `sr` in JSON, `SR=v` in SPICE (V/s), with `gbw` and the rails. The output moves no faster than `sr` in a transient. Small signals and the DC point are unchanged. `.cir` and LTspice exports leave it out.
