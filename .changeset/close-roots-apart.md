---
"elecmap": patch
---

`polynomialRoots` keeps distinct roots apart that it used to merge into their mean: two roots closer than about 5e-5 in relative terms, or a simple root next to a multiple one, now come out to their conditioning instead of as one cluster.
