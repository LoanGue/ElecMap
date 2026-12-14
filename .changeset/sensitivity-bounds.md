---
"elecmap": patch
---

Sensitivities and Monte-Carlo stay within the valid range of each field. `sensitivity` takes a one-sided difference at a bound (k = 1 of a coupling, a series resistance of 0) instead of throwing `INVALID_CIRCUIT`. `monteCarlo` draws again a value outside the range (k > 1, R ≤ 0), so one draw no longer aborts the run. At `{ freq }`, the sensitivity to a source varies its AC amplitude (field `"ac"`) instead of its DC value, which gave 0.
