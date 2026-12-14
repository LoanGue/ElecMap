---
"elecmap": patch
---

SPICE import: a first line read as an element whose name is not numbered (`Low pass filter 1kHz` becomes an inductor `Low`) now raises a warning that suggests `.title` or `titleLine: true`, and a numbered three-word first line missing its value (`R1 a 0`) taken as the title raises one too.
