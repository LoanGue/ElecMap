---
"elecmap": patch
---

SPICE parser: unknown op-amp parameters, extra tokens or parameters on R, C and L lines, extra waveform arguments and a second waveform on one source raise a `PARSE_ERROR` instead of being ignored. LTspice parasitics that are not modelled (`TC`, `Rser`, `Rpar`, `Cpar`, `Lser`) are ignored with a warning.
