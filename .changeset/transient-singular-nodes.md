---
"elecmap": patch
---

Transient analysis of a circuit with no DC solution and no capacitor or inductor in the faulty cut set now reports the DC error (`SINGULAR_MATRIX` with `details.nodes`) instead of a bare matrix column.
