import { compile } from "../core/circuit";
import { ElecMapError } from "../core/errors";
import type { CircuitJSON, ComponentJSON } from "../format/types";
import type { ValidationIssue } from "../format/validate";
import { MnaSystem } from "../mna/system";
import { operatingPoint } from "./dc";
import { transferFunction } from "./transfer";
import type { TransferOptions } from "./transfer";

/** Finite op-amp put in place of each ideal one by {@link feedbackWarnings}. */
export const CHECK_OPAMP = { gain: 1e5, gbw: 1e6 } as const;

/**
 * Checks that a transfer function has a physical meaning: a circuit with
 * right-half-plane poles leaves its operating point. An ideal op-amp has no
 * dynamics, so the linear result looks stable even in positive feedback (a
 * comparator, a Schmitt trigger): the transfer function is computed with each
 * ideal op-amp replaced by {@link CHECK_OPAMP}, finite op-amps kept, rails
 * ignored and other devices linearised at their operating point. Right-half-plane
 * poles there give a `POSITIVE_FEEDBACK` warning. If the check fails with an
 * {@link ElecMapError}, a `FEEDBACK_CHECK_FAILED` warning carries its code and
 * message; other errors are rethrown.
 */
export function feedbackWarnings(system: MnaSystem, options: TransferOptions): ValidationIssue[] {
  const doc = system.circuit.toJSON();
  const opamps = doc.components.filter((c) => c.type === "opamp");
  const ideal = opamps.filter((c) => c.gain === undefined);
  let unstable: boolean;
  try {
    const checked = new MnaSystem(compile(withFiniteOpamps(doc)));
    const linear = checked.linear ? checked : checked.smallSignal(operatingPoint(checked).x);
    unstable = transferFunction(linear, options)
      .poles()
      .some((p) => p.re > 1e-9 * Math.max(1, p.abs()));
  } catch (e) {
    // The check could not run (no DC solution, singular system…): say so.
    if (!(e instanceof ElecMapError)) throw e;
    return [
      {
        severity: "warning",
        code: "FEEDBACK_CHECK_FAILED",
        message: `Positive-feedback check could not run (${e.code}): ${e.message}`,
      },
    ];
  }
  if (!unstable) return [];
  const ids = ideal.map((c) => c.id).join(", ");
  const message =
    ideal.length > 0
      ? `Unstable with a real op-amp (${ids} as GAIN=${sci(CHECK_OPAMP.gain)} GBW=${sci(CHECK_OPAMP.gbw)}): positive feedback, the linear result has no physical meaning`
      : "Unstable: right-half-plane poles, the circuit leaves its operating point (positive feedback)";
  // The op-amp to point at: the only ideal one, else the only op-amp.
  const named = ideal.length > 0 ? ideal : opamps;
  return [
    {
      severity: "warning",
      code: "POSITIVE_FEEDBACK",
      message,
      ...(named.length === 1 ? { componentId: (named[0] as ComponentJSON).id } : {}),
    },
  ];
}

/** `1e5` for 100000, as in a netlist. */
const sci = (v: number) => v.toExponential().replace("+", "");

/** The circuit with every ideal op-amp made finite and every rail removed. */
function withFiniteOpamps(doc: CircuitJSON): CircuitJSON {
  const components = doc.components.map((c): ComponentJSON => {
    if (c.type !== "opamp") return c;
    const linear = { ...c };
    delete linear.vpos;
    delete linear.vneg;
    delete linear.sr;
    return c.gain === undefined ? { ...linear, ...CHECK_OPAMP } : linear;
  });
  return { ...doc, components };
}
