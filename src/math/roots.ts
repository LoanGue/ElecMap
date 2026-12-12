import { ElecMapError } from "../core/errors";
import { Complex } from "./complex";
import { Polynomial } from "./polynomial";
import type { MergedRoots } from "./root-clusters";
import { mergeClusters, reproduces, roundingFloor } from "./root-clusters";

/** Options for {@link polynomialRoots}. */
export interface RootOptions {
  /** Maximum number of Aberth–Ehrlich iterations (default 500). */
  maxIterations?: number;
  /**
   * Relative convergence tolerance on root corrections (default 1e-14). A root
   * also counts as converged once the polynomial value there reaches its
   * rounding floor, which is where multiple and clustered roots stop.
   */
  tolerance?: number;
}

/** Sorts roots by increasing magnitude, then by imaginary part. */
function sortRoots(roots: Complex[]): Complex[] {
  return roots.sort((a, b) => a.abs() - b.abs() || a.im - b.im);
}

/** Flushes tiny imaginary parts to zero so that real roots are exactly real. */
function cleanRoot(z: Complex): Complex {
  return Math.abs(z.im) <= 1e-9 * Math.max(z.abs(), Number.MIN_VALUE) ? new Complex(z.re, 0) : z;
}

/** Three Newton steps on `q`, from `z`. */
function polish(q: Polynomial, dq: Polynomial, z: Complex): Complex {
  let r = z;
  for (let k = 0; k < 3; k++) {
    const d = dq.evaluateComplex(r);
    if (d.isZero()) break;
    const step = q.evaluateComplex(r).div(d);
    if (!step.isFinite()) break;
    r = r.sub(step);
  }
  return r;
}

/** Numerically stable roots of `a·x² + b·x + c`. */
function quadraticRoots(a: number, b: number, c: number): Complex[] {
  const disc = b * b - 4 * a * c;
  if (disc >= 0) {
    const q = -0.5 * (b + Math.sign(b || 1) * Math.sqrt(disc));
    const r1 = q / a;
    const r2 = q === 0 ? 0 : c / q;
    return [new Complex(r1), new Complex(r2)];
  }
  const re = -b / (2 * a);
  const im = Math.sqrt(-disc) / (2 * Math.abs(a));
  return [new Complex(re, -im), new Complex(re, im)];
}

/**
 * Roots once the iteration can stop: every approximation has a negligible
 * correction or sits at the rounding floor of `p`. Clusters are merged when
 * the merged roots rebuild `q`. Otherwise the merge would swallow a distinct
 * root (more approximations than the multiplicity reach the flat region
 * around a multiple root), so the iteration goes on while any approximation
 * can still move, and the raw approximations are returned once none can.
 */
function finished(
  q: Polynomial,
  monic: Polynomial,
  z: readonly Complex[],
  settled: readonly boolean[],
  last: boolean,
): MergedRoots | undefined {
  const atFloor = (zi: Complex, i: number) =>
    settled[i] === true || monic.evaluateComplex(zi).abs() <= roundingFloor(monic, zi);
  if (!z.every(atFloor)) return undefined;
  const merged = mergeClusters(q, z);
  if (reproduces(q, merged.roots, merged.slack)) return merged;
  return last || settled.every(Boolean)
    ? { roots: [...z], simple: z.map(() => true), slack: 0 }
    : undefined;
}

/** Aberth–Ehrlich iteration for the roots of `q`, of degree `n ≥ 3`. */
function aberth(q: Polynomial, n: number, maxIterations: number, tolerance: number): MergedRoots {
  // Monic form and derivative.
  const monic = q.scale(1 / q.leading());
  const dmonic = monic.derivative();

  // Initial guesses on a circle of radius |c0|^(1/n), with an irrational angle offset.
  const radius = Math.pow(Math.abs(monic.coeff(0)), 1 / n) || 1;
  let z: Complex[] = Array.from({ length: n }, (_, k) =>
    Complex.fromPolar(radius, (2 * Math.PI * k) / n + 0.4),
  );

  const settled = z.map(() => false);
  for (let iter = 0; iter < maxIterations; iter++) {
    const merged = finished(q, monic, z, settled, false);
    if (merged) return merged;
    z = z.map((zi, i) => {
      if (settled[i]) return zi;
      const ratio = monic.evaluateComplex(zi).div(dmonic.evaluateComplex(zi));
      let sum = Complex.ZERO;
      z.forEach((zj, j) => {
        if (j !== i) sum = sum.add(Complex.ONE.div(zi.sub(zj)));
      });
      const w = ratio.div(Complex.ONE.sub(ratio.mul(sum)));
      if (!w.isFinite()) return zi;
      const zn = zi.sub(w);
      settled[i] = w.abs() <= tolerance * Math.max(zn.abs(), 1e-300);
      return zn;
    });
  }
  const merged = finished(q, monic, z, settled, true);
  if (!merged) {
    throw new ElecMapError("NO_CONVERGENCE", "Root finding did not converge", { degree: n });
  }
  return merged;
}

/**
 * Finds all complex roots of a real polynomial using closed forms up to
 * degree 2 and the Aberth–Ehrlich simultaneous iteration above. Each root stops
 * when its correction is negligible or the polynomial value reaches its
 * rounding floor. Approximations that cannot be told apart at working precision
 * (a multiple root) are replaced by their common refined centre, the others
 * get a Newton polishing step. Roots are returned sorted by increasing magnitude.
 *
 * Used to compute the poles and zeros of transfer functions.
 *
 * @throws {@link ElecMapError} `INVALID_ARGUMENT` for the zero polynomial,
 *   `NO_CONVERGENCE` if the iteration does not converge.
 */
export function polynomialRoots(p: Polynomial, options: RootOptions = {}): Complex[] {
  if (p.isZero()) {
    throw new ElecMapError("INVALID_ARGUMENT", "The zero polynomial has infinitely many roots");
  }
  const maxIterations = options.maxIterations ?? 500;
  const tolerance = options.tolerance ?? 1e-14;

  // Roots at the origin.
  const roots: Complex[] = [];
  let shift = 0;
  while (p.coeff(shift) === 0) {
    roots.push(Complex.ZERO);
    shift++;
  }
  const q = new Polynomial(p.coeffs.slice(shift));
  const n = q.degree;
  if (n === 0) return sortRoots(roots);
  if (n === 1) return sortRoots([...roots, new Complex(-q.coeff(0) / q.coeff(1))]);
  // Multiple roots come back as one accurate value per cluster. Newton
  // polishing of the other iterated roots (a quadratic's closed form needs none).
  const merged =
    n === 2
      ? mergeClusters(q, quadraticRoots(q.coeff(2), q.coeff(1), q.coeff(0)))
      : aberth(q, n, maxIterations, tolerance);
  const dq = q.derivative();
  const found = merged.roots.map((zi, i) => (merged.simple[i] && n > 2 ? polish(q, dq, zi) : zi));
  return sortRoots([...roots, ...found.map(cleanRoot)]);
}
