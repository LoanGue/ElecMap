import { ElecMapError } from "../core/errors";
import { Complex } from "../math/complex";
import { Polynomial } from "../math/polynomial";
import { polynomialRoots } from "../math/roots";

/**
 * How far above the measured noise of the samples an interpolated coefficient
 * must stand to be kept. Coefficients at or below this many times the noise
 * are rounding residue and are set to zero.
 */
const NOISE_MARGIN = 1e3;

/**
 * Real polynomial `Σ c_k·s̃^k` whose values `Σ c_k·e^{ikθ}` were sampled at the
 * uniform angles `thetas` (with an offset), recovered by a discrete Fourier
 * transform and cleared of rounding noise.
 *
 * The exact coefficients are real, so the imaginary parts the transform
 * returns are pure rounding error: their largest magnitude measures the noise
 * of this very interpolation, whatever the conditioning of the circuit. A
 * coefficient is kept when it stands clearly above that noise (and above the
 * rounding of the samples themselves), so that a genuine term many decades
 * below the largest one survives while noise is still removed.
 */
export function interpolatePolynomial(
  samples: readonly Complex[],
  thetas: readonly number[],
): Polynomial {
  const m = samples.length;
  const coeffs = new Array<number>(m).fill(0);
  let noise = 0;
  let total = 0;
  for (let k = 0; k < m; k++) {
    let acc = Complex.ZERO;
    samples.forEach((v, j) => {
      acc = acc.add(v.mul(Complex.fromPolar(1, -k * (thetas[j] as number))));
    });
    coeffs[k] = acc.re / m;
    noise = Math.max(noise, Math.abs(acc.im) / m);
    total += Math.abs(acc.re) / m;
  }
  const limit = NOISE_MARGIN * Math.max(noise, Number.EPSILON * total);
  return new Polynomial(coeffs.map((c) => (Math.abs(c) <= limit ? 0 : c)));
}

/** How far beyond the outermost roots found so far a circle is sampled for hidden terms. */
const PROBE_REACH = 1e12;

/**
 * Radii, outside the range of the root magnitudes found so far (`[σ, σ]`
 * without roots), where a term lost in the noise of the current circle would
 * show: a root `r` lifts its term above the noise of a circle of radius above
 * about `r·1e-12`. Radii within a factor 10 of one already sampled are left out.
 */
export function probeRadii(
  magnitudes: readonly number[],
  sigma: number,
  sampled: readonly number[],
): number[] {
  const finite = magnitudes.filter((r) => r > 0 && Number.isFinite(r));
  const lo = finite.length > 0 ? Math.min(...finite) : sigma;
  const hi = finite.length > 0 ? Math.max(...finite) : sigma;
  return [lo / PROBE_REACH, hi * PROBE_REACH].filter(
    (r) => r > 0 && Number.isFinite(r) && sampled.every((d) => Math.abs(Math.log10(r / d)) > 1),
  );
}

/** Circles sampled in search of hidden roots, beyond the one or two that fix `σ`. */
const MAX_PROBES = 6;

/** An interpolation in the scaled variable `s/σ`. */
export interface ScaledInterpolation {
  readonly num: Polynomial;
  readonly denRoots: readonly Complex[];
}

/** Magnitudes (rad/s) of the poles and zeros off the origin of an interpolation at `sigma`. */
function rootMagnitudes(result: ScaledInterpolation, sigma: number): number[] {
  const zeros = result.num.degree > 0 ? polynomialRoots(result.num) : [];
  return [...result.denRoots, ...zeros].map((r) => r.abs() * sigma).filter((m) => m > 0);
}

/**
 * Samples circles far beyond the roots of `result` (interpolated at `sigma`) to
 * reveal roots whose terms are lost in its rounding noise. When one appears,
 * `σ` moves to the geometric mean of the whole range and `at` interpolates
 * again on that single circle: coefficients are never mixed across circles,
 * since each pass carries its own scale error, common to its numerator and
 * denominator. A probe that `at` cannot sample is skipped.
 */
export function centreOnHiddenRoots<T extends ScaledInterpolation>(
  result: T,
  sigma: number,
  at: (sigma: number) => T,
): { result: T; sigma: number } {
  const sampled = [sigma];
  const seen = (r: number): number[] => {
    try {
      return rootMagnitudes(at(r), r);
    } catch (e) {
      if (e instanceof ElecMapError) return [];
      throw e;
    }
  };
  for (let step = 0; step < MAX_PROBES; step++) {
    const found = rootMagnitudes(result, sigma);
    const probes = probeRadii(found, sigma, sampled);
    if (probes.length === 0) break;
    sampled.push(...probes);
    const lo = Math.min(sigma, ...found) / 10;
    const hi = Math.max(sigma, ...found) * 10;
    const hidden = probes.flatMap(seen).filter((m) => m < lo || m > hi);
    if (hidden.length === 0) continue;
    const all = [...found, ...hidden];
    sigma = Math.sqrt(Math.min(...all) * Math.max(...all));
    sampled.push(sigma);
    result = at(sigma);
  }
  return { result, sigma };
}
