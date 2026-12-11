---
"elecmap": patch
---

SPICE parser: a first line that starts like an element but fails to parse becomes the title with a warning, lines after `.end` raise a warning, and `$` starts a comment with or without a following space.
