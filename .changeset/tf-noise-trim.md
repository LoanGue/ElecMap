---
"elecmap": patch
---

Transfer functions keep coefficients many decades apart: an RLC with Q = 1e-9 stays second order, and a band-pass with poles at 1e-6 and 1e6 rad/s keeps both. Interpolated coefficients are trimmed against the measured rounding noise instead of a fixed 1e-11, roots hidden in that noise are found by probing circles far from the known ones, and pole/zero cancellation compares roots relative to their magnitude.
