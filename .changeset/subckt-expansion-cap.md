---
"elecmap": patch
---

SPICE netlists are limited to 10 000 parts and 40 000 subcircuit instances once flattened: an exponential subcircuit expansion now fails at once with `PARSE_ERROR` instead of exhausting memory, and long series chains no longer overflow the stack.
