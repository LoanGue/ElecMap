---
"elecmap": patch
---

Transfer functions: a circuit whose poles and zeros spread beyond what double precision resolves now throws `UNSUPPORTED` with the frequency and the mismatch in `details`, instead of returning a function with a pole or the whole output missing.
