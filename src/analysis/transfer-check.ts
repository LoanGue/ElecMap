import { ElecMapError } from "../core/errors";
import { Complex } from "../math/complex";
import { ComplexLU } from "../math/linear";
import type { Rational } from "../math/rational";
import type { LinearForm } from "../mna/models";
import type { MnaSystem, SourceValues } from "../mna/system";

/** A direct solve of the circuit at `s`: the output and the size of the terms that make it. */
export interface DirectSample {
  y: Complex;
  scale: number;
}

/** Decades between two check frequencies: a lost root shows within a factor 10³ beyond it. */
const STEP_DECADES = 3;
/** Decades the check frequencies reach beyond `σ` and beyond 1 rad/s. */
const REACH = 30;
/** Irrational offset, so that no check frequency lands on a root by design. */
const OFFSET = 1.3719;
/** Relative mismatch beyond which the rational is not the circuit's transfer function. */
const TOLERANCE = 1e-2;
/** Output treated as zero below this fraction of the size of its terms (as in the interpolation). */
const ZERO = 1e-12;

/**
 * Checks a transfer function interpolated around `σ` against direct solves of the
 * circuit at `s = jω`, every 3 decades from `10⁻³⁰` below `σ` and 1 rad/s to
 * `10³⁰` above both: SI component values put the roots of a circuit there. On the imaginary axis
 * `G + jω·C` adds the conductances and the susceptances in separate parts, so the
 * direct solve keeps a conductance far smaller than `ω·C` (on the real axis it is
 * lost in the sum). A root lost in the rounding noise of the interpolation (a pole
 * spread beyond double precision) leaves an `O(1)` mismatch beyond it. A check frequency
 * on a resonance of quality `Q` amplifies the rounding of the coefficients by about `2Q`:
 * the mismatch stays under 1 % up to `Q ≈ 1e12`, and beyond `Q ≈ 3e12` the damping
 * term itself is lost in the rounding, so the mismatch there is genuine (#323).
 * Frequencies where either side is out of floating-point range are skipped.
 *
 * @throws {@link ElecMapError} `UNSUPPORTED` when the two disagree.
 */
export function checkAgainstSolves(
  rational: Rational,
  sigma: number,
  direct: (s: Complex) => DirectSample | undefined,
): void {
  const top = Math.max(sigma, 1) * 10 ** REACH;
  for (let w = Math.min(sigma, 1) * OFFSET * 10 ** -REACH; w <= top; w *= 10 ** STEP_DECADES) {
    const s = new Complex(0, w);
    const sample = direct(s);
    if (!sample || !finite(sample.y)) continue;
    const got = rational.evaluate(s);
    if (!finite(got)) continue;
    const error = got.sub(sample.y).abs();
    if (error <= TOLERANCE * sample.y.abs() + ZERO * sample.scale) continue;
    const relative = error / Math.max(sample.y.abs(), got.abs());
    throw new ElecMapError(
      "UNSUPPORTED",
      `The poles and zeros of this transfer function spread over more decades than one ` +
        `interpolation circle resolves in double precision: at ω = ${w.toPrecision(3)} rad/s ` +
        `the interpolated function is ${(100 * relative).toPrecision(2)} % away from the ` +
        `circuit. Scale the component values closer together.`,
      { omega: w, expected: sample.y, interpolated: got, relativeError: relative, sigma },
    );
  }
}

const finite = (z: Complex): boolean => Number.isFinite(z.re) && Number.isFinite(z.im);

/**
 * Output of a direct solve at `s` (only exact zero pivots count as singular) and the
 * size of what rounds into it, or `undefined` when the matrix is singular.
 */
export function solveAt(
  system: MnaSystem,
  b: readonly Complex[],
  form: LinearForm,
  values: SourceValues,
  s: Complex,
): DirectSample | undefined {
  let x: Complex[];
  try {
    x = new ComplexLU(system.matrixAt(s), 0).solve(b);
  } catch (e) {
    if (e instanceof ElecMapError && e.code === "SINGULAR_MATRIX") return undefined;
    throw e;
  }
  // Rounding of the solve: about ε times the largest unknown, through the output's coefficients.
  const largest = Math.max(...x.map((v) => v.abs()));
  const coeffs = form.terms.map((t) => new Complex(t.g + s.re * t.c, s.im * t.c).abs());
  const scale = magnitudeScale(form, x, s, values, system) + Math.max(0, ...coeffs) * largest;
  return { y: system.evaluate(form, x, s, values), scale };
}

/** Size of the terms entering a linear form, to detect outputs that cancel exactly. */
export function magnitudeScale(
  form: LinearForm,
  x: readonly Complex[],
  s: Complex,
  values: SourceValues,
  system: MnaSystem,
): number {
  let acc = 0;
  for (const t of form.terms) {
    acc += new Complex(t.g + s.re * t.c, s.im * t.c).abs() * (x[t.index] as Complex).abs();
  }
  for (const { id, factor } of form.sources) {
    acc += Math.abs(factor) * Complex.from(values(system.circuit.component(id))).abs();
  }
  return acc;
}
