# TODO

- Canvas playground, editor-first (#36)
  - Phase 0: drawing model (#39), netlist and circuit import (#45), wires (#33) and routing (#34) modules: done
  - Track A, canvas core: camera, gestures and pinch (#65), vector symbols (#66), scene, hit testing, painter (#67)
  - Track B, editing: drawing model, history, operations (#68), free display names (#42), fitting, user nodes and moves (#69)
  - Track C, main.ts split: format, state, share, side panel, shell (#70), plots, Bode and analysis panels (#71)
  - Integration: canvas editor behind a flag (#72), editor-first page, canvas schematic, SVG editor removal (#73): done
- Op-amp model: saturation, rails, slew rate (#60), slew rate parameter (#56), GBW with rails slew (#163)
- Transfer functions between two voltages (#61): symbolic (#44), tighter pole/zero cancellation (#46)
- Robustness, test campaign findings (#158): root finding (#159), TF interpolation (#160), singular solver (#161), transient steps (#162), feedback warning (#164), literal TF (#165), sensitivity bounds (#166), SPICE parser (#167), playground (#168), transient speed (#169), minor (#170)
- Release npm v0.1.0 (#62)
- SECURITY.md (#63): done
