import { Complex } from "../math/complex";
import { Polynomial } from "../math/polynomial";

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
