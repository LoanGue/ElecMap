---
"elecmap": patch
---

Root finding no longer fails on repeated or clustered poles: the iteration stops at the rounding floor and each multiple root is returned once accurately, so cascades of identical stages (Linkwitz–Riley, buffered RC stages, uniform RC ladders) give their poles and cancel their common modes.
