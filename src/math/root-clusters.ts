/**
 * Rounding floor and cluster handling for {@link polynomialRoots}.
 *
 * A root of multiplicity `m` is only defined to about `ε^(1/m)` in floating
 * point: the iteration ends with `m` approximations scattered on a small
 * circle around it, none of which is accurate. Their mean is, because the
 * scatter cancels to first order. Clusters are found from inclusion discs:
 * each approximation `zᵢ` lies within `n·|p(zᵢ)| / |∏ⱼ≠ᵢ (zᵢ − zⱼ)|` of a true
 * root, with `|p(zᵢ)|` raised to its rounding floor; overlapping discs hold as
 * many roots as approximations and cannot be told apart at working precision.
 * Simple, well-separated roots have tiny discs and are left untouched.
 */
import { Complex } from "./complex";
import { Polynomial } from "./polynomial";

/** Bound on the rounding error of a Horner evaluation of `p` at `z`. */
export function roundingFloor(p: Polynomial, z: Complex): number {
  const r = z.abs();
  let acc = 0;
  for (let k = p.degree; k >= 0; k--) acc = acc * r + Math.abs(p.coeff(k));
  return 2 * p.degree * Number.EPSILON * acc;
}

/** Inclusion radius of each approximation of the roots of the monic `p`. */
export function inclusionRadii(monic: Polynomial, z: readonly Complex[]): number[] {
  const n = z.length;
  return z.map((zi, i) => {
    const value = Math.max(monic.evaluateComplex(zi).abs(), roundingFloor(monic, zi));
    let prod = 1;
    z.forEach((zj, j) => {
      if (j !== i) prod *= zi.sub(zj).abs();
    });
    return prod > 0 ? (n * value) / prod : Infinity;
  });
}

/** Groups indices whose inclusion discs overlap (transitively). */
function overlapGroups(z: readonly Complex[], radii: readonly number[]): number[][] {
  const parent = z.map((_, i) => i);
  const find = (i: number): number =>
    parent[i] === i ? i : (parent[i] = find(parent[i] as number));
  for (let i = 0; i < z.length; i++) {
    for (let j = i + 1; j < z.length; j++) {
      const gap = (z[i] as Complex).sub(z[j] as Complex).abs();
      if (gap <= (radii[i] as number) + (radii[j] as number)) parent[find(i)] = find(j);
    }
  }
  const groups = new Map<number, number[]>();
  z.forEach((_, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), i]));
  return [...groups.values()];
}

/**
 * Refines the centre of a cluster of `m` roots with Newton steps on
 * `p^(m−1)`, which has a simple root there. The result is kept only if it
 * stays within the cluster's extent, so a cluster of distinct roots too close
 * to separate keeps its mean.
 */
function refineCentre(p: Polynomial, centre: Complex, m: number, extent: number): Complex {
  let f = p;
  for (let k = 1; k < m; k++) f = f.derivative();
  const df = f.derivative();
  let r = centre;
  for (let k = 0; k < 5; k++) {
    const step = f.evaluateComplex(r).div(df.evaluateComplex(r));
    if (!step.isFinite()) break;
    r = r.sub(step);
  }
  return r.isFinite() && r.sub(centre).abs() <= extent ? r : centre;
}

/** Result of {@link mergeClusters}: the roots, and which of them are simple. */
export interface MergedRoots {
  roots: Complex[];
  simple: boolean[];
}

/** Replaces each cluster of approximations of the roots of `p` by its refined centre. */
export function mergeClusters(p: Polynomial, z: readonly Complex[]): MergedRoots {
  const monic = p.scale(1 / p.leading());
  const radii = inclusionRadii(monic, z);
  const roots = [...z];
  const simple = z.map(() => true);
  for (const group of overlapGroups(z, radii)) {
    if (group.length < 2) continue;
    const members = group.map((i) => z[i] as Complex);
    const mean = members.reduce((a, b) => a.add(b), Complex.ZERO).mul(1 / group.length);
    const finite = group.map((i) => radii[i] as number).filter(Number.isFinite);
    const extent = Math.max(...members.map((r) => r.sub(mean).abs()), ...finite);
    const centre = refineCentre(p, mean, group.length, extent);
    for (const i of group) {
      roots[i] = centre;
      simple[i] = false;
    }
  }
  return { roots, simple };
}

/**
 * Relative agreement required between `q` and the polynomial rebuilt from its
 * roots. Merging a true multiple root changes the coefficients at rounding
 * level; merging a distinct root into a cluster changes them at order one.
 */
const REBUILD_TOLERANCE = 1e-9;

/**
 * Whether `roots` rebuild `q`, each coefficient compared with its own scale
 * (the same coefficient built from the root magnitudes), so cancellation
 * between complex roots does not count as a mismatch.
 */
export function reproduces(q: Polynomial, roots: readonly Complex[]): boolean {
  const lead = q.leading();
  const rebuilt = Polynomial.fromRoots(roots).scale(lead);
  const scale = Polynomial.fromRoots(roots.map((r) => -r.abs())).scale(Math.abs(lead));
  for (let k = 0; k <= q.degree; k++) {
    const gap = Math.abs(rebuilt.coeff(k) - q.coeff(k));
    if (!(gap <= REBUILD_TOLERANCE * scale.coeff(k))) return false;
  }
  return true;
}
