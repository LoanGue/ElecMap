---
"elecmap": patch
---

`transferWarnings` now reports `POSITIVE_FEEDBACK` for any circuit with right-half-plane poles, including one whose op-amps already have `GAIN` and `GBW`, not only circuits with ideal op-amps.
