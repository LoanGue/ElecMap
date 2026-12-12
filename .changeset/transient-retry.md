---
"elecmap": patch
---

A transient step whose Newton solve does not converge, such as a regenerative switching faster than the step, is retried in backward-Euler sub-steps halved up to 20 times instead of failing.
