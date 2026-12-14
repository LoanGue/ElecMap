---
"elecmap": patch
---

`toCir` and `toAsc` keep the op-amp output `IC`: it becomes `.ic V(x)=v` inside the op-amp subcircuit, on its internal node, so LTspice and ngspice start the transient from it as ElecMap does.
