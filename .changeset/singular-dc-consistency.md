---
"elecmap": patch
---

A linear DC operating point with no solution (current sources into a cut set with no DC path, an inconsistent controlled-source loop) raises `SINGULAR_MATRIX` naming the nodes, instead of returning gmin values of the order of 1e9 V; `transient()` in `"auto"` mode then starts from the `"ic"` state.
