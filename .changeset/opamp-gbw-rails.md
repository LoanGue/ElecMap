---
"elecmap": patch
---

An op-amp with `GBW` and rails now follows its single-pole response up to a rail and leaves it at once, instead of slewing about 1000 times too slowly; its transient converges with every method, and `IC` starts the output at its value.
