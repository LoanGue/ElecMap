---
"elecmap": patch
---

SPICE import: E, G, F, H, K and S lines reject extra words and unknown `KEY=value` parameters (a switch takes `RON` and `ROFF`), and a source with a second `DC` or `AC` value raises a `PARSE_ERROR` instead of keeping the last one.
