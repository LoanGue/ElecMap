---
"elecmap": patch
---

`.cir` / `.asc` export: an op-amp with GBW and rails is written as the engine's model, the pole first, then the rails, without windup, and its `SR` as a clamp of the pole drive. Read back, the subcircuit gives the same transient as the op-amp; it used to clamp with `tanh` before the pole and drop `SR`.
