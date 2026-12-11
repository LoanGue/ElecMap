---
"elecmap": patch
---

Transient analysis: a last step shorter than `tStep` is integrated over its real length (it was integrated as a full step, so the value stored at `tStop` was wrong), and the trapezoidal method starts with short sub-steps (backward Euler to `10⁻³·tStep`, then trapezoidal, doubling) instead of a full backward Euler step, after which an LC tank kept only `1/(1 + (ω₀·tStep)²)` of its energy. `gear2` and `euler` results on a regular grid are unchanged.
