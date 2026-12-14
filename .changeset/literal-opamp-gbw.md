---
"elecmap": patch
---

Literal transfer functions: `substitute({ X1: A })` on an op-amp with `GBW` now changes only its gain, with the GBW kept (`ω_X1 = 2π·GBW/A` follows), instead of also setting `ω_X1` to `A`. The new key `"X1.gbw"` sets the GBW in Hz. A voltage input (`{ voltage }`) throws a clear `UNSUPPORTED` error instead of `NOT_FOUND "[object Object]"`.
