---
"elecmap": patch
---

Transient with `method: "trap"`: an op-amp with GBW and rails no longer rings when it switches (astable, Schmitt trigger, Wien oscillator). A step that starts on a rail, or whose trapezoidal result reaches or leaves one, takes the BDF2 formula, and the first step back between the rails restarts with graded sub-steps.
