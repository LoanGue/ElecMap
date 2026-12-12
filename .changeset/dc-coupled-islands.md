---
"elecmap": patch
---

DC: two floating islands coupled only through a controlled source are solved apart within their block, so a consistent circuit such as `R1 m n 1e18; R2 p q 1; G1 p q m n 1` is no longer rejected, and the weaker island keeps its centring on 0 V.
