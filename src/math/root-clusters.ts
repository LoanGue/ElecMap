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
import { overlapGroups, refineCentre, splitGroup } from "./root-split";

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

/** Result of {@link mergeClusters}: the roots, and which of them are simple. */
export interface MergedRoots {
  roots: Complex[];
  simple: boolean[];
  /** Rebuild allowance for roots known only to their conditioning, see {@link reproduces}. */
  slack: number;
}

/**
 * Each cluster of `groups` at the refined centre of its approximations `z`,
 * the other roots at their value in `start`.
 */
function merge(
  p: Polynomial,
  z: readonly Complex[],
  start: readonly Complex[],
  radii: readonly number[],
  groups: number[][],
): MergedRoots {
  const roots = [...start];
  const simple = z.map(() => true);
  for (const group of groups.filter((g) => g.length > 1)) {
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
  return { roots, simple, slack: 0 };
}

/**
 * Replaces each cluster of approximations of the roots of `p` by its refined
 * centre. Groups of overlapping discs are first split (see {@link splitGroup}). The roots split
 * off a group are only known to their radius, so the rebuild check allows
 * `Σ ρᵢ/|zᵢ|` over them (a root moved by `e` moves each coefficient by at most
 * `e/|z|` of its scale); if they still do not rebuild `p`, whole groups merge.
 */
export function mergeClusters(p: Polynomial, z: readonly Complex[]): MergedRoots {
  const monic = p.scale(1 / p.leading());
  const radii = inclusionRadii(monic, z);
  const groups = overlapGroups(z, radii).filter((g) => g.length > 1);
  const refined = [...z];
  const resolved = [...radii];
  const fine = groups.flatMap((g) => splitGroup(p, refined, resolved, g));
  if (fine.length > groups.length) {
    const merged = merge(p, z, refined, radii, fine);
    merged.slack = fine
      .filter((part) => part.length === 1)
      .reduce(
        (sum, [i]) =>
          sum + (resolved[i as number] as number) / (refined[i as number] as Complex).abs(),
        0,
      );
    if (reproduces(p, merged.roots, merged.slack)) return merged;
  }
  return merge(p, z, z, radii, groups);
}

/**
 * Relative agreement required between `q` and the polynomial rebuilt from its
 * roots. Merging a true multiple root changes the coefficients at rounding
 * level; merging a distinct root into a cluster changes them at order one.
 */
const REBUILD_TOLERANCE = 1e-9;

/**
 * Whether `roots` rebuild `q` to {@link REBUILD_TOLERANCE} plus `slack`, each
 * coefficient compared with its own scale (the same coefficient built from the
 * root magnitudes), so cancellation between complex roots does not count as a
 * mismatch.
 */
export function reproduces(q: Polynomial, roots: readonly Complex[], slack = 0): boolean {
  const lead = q.leading();
  const rebuilt = Polynomial.fromRoots(roots).scale(lead);
  const scale = Polynomial.fromRoots(roots.map((r) => -r.abs())).scale(Math.abs(lead));
  for (let k = 0; k <= q.degree; k++) {
    const gap = Math.abs(rebuilt.coeff(k) - q.coeff(k));
    if (!(gap <= (REBUILD_TOLERANCE + slack) * scale.coeff(k))) return false;
  }
  return true;
}
