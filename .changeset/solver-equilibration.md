---
"elecmap": patch
---

Equilibrate rows and columns before LU factorisation, so circuits mixing very small and very large values (1 pΩ with 1 F, 10 µΩ with 1 GΩ) solve in DC, AC and transfer functions instead of falling back to gmin or raising `SINGULAR_MATRIX`.
