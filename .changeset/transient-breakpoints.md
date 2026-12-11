---
"elecmap": patch
---

Transient: the corners of `PULSE`, `PWL`, `STEP`, `SIN` and `EXP` sources are added to the time points, so an edge between two grid points, or a pulse narrower than the step, is no longer skipped or shifted. The integration restarts after each corner with short graded sub-steps, for `gear2` too: results of `gear2` change slightly, with a smaller error after a discontinuity.
