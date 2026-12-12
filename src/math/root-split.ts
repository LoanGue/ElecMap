/**
 * Splitting of root clusters for {@link polynomialRoots}.
 *
 * The iteration stops each root at a conservative rounding floor, and the
 * inclusion discs drawn there overlap for two distinct roots closer than about
 * `√ε`, or for a simple root next to a multiple one. Such a group is refined
 * and drawn again with tighter discs, so that only the approximations of one
 * multiple root stay together.
 */
import { Complex } from "./complex";
import type { Polynomial } from "./polynomial";

/**
 * Running bound on the rounding error of a Horner evaluation of `p` at `z`
 * (Higham, doubled for complex arithmetic): each partial sum counts with its
 * own magnitude, which near a root is far below the coefficients'.
 */
export function hornerBound(p: Polynomial, z: Complex): number {
  const r = z.abs();
  let b = Complex.ZERO;
  let mu = 0;
  for (let k = p.degree; k >= 0; k--) {
    b = b.mul(z).add(new Complex(p.coeff(k)));
    mu = mu * r + b.abs();
  }
  return 2 * Number.EPSILON * mu;
}

/** Groups indices whose discs (centre `z[i]`, radius `radii[i]`) overlap, transitively. */
export function overlapGroups(z: readonly Complex[], radii: readonly number[]): number[][] {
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
 * stays within `extent` of the start, so a cluster of distinct roots too close
 * to separate keeps its mean.
 */
export function refineCentre(p: Polynomial, centre: Complex, m: number, extent: number): Complex {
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

const mean = (z: readonly Complex[]): Complex =>
  z.reduce((a, b) => a.add(b), Complex.ZERO).mul(1 / z.length);

/** `∏ |c − z[j]|` over the indices `j` outside `part`. */
function distances(c: Complex, z: readonly Complex[], part: readonly number[]): number {
  let prod = 1;
  z.forEach((zj, j) => {
    if (!part.includes(j)) prod *= c.sub(zj).abs();
  });
  return prod;
}

/**
 * Three Aberth steps on `z[i]`, a root of `p`, the other roots held: they
 * repel it, so a root next to another does not slide onto it as Newton would.
 */
function separate(p: Polynomial, dp: Polynomial, z: readonly Complex[], i: number): Complex {
  let r = z[i] as Complex;
  for (let k = 0; k < 3; k++) {
    const ratio = p.evaluateComplex(r).div(dp.evaluateComplex(r));
    let sum = Complex.ZERO;
    z.forEach((zj, j) => {
      if (j !== i) sum = sum.add(Complex.ONE.div(r.sub(zj)));
    });
    const step = ratio.div(Complex.ONE.sub(ratio.mul(sum)));
    if (!step.isFinite()) break;
    r = r.sub(step);
  }
  return r;
}

/**
 * Inclusion radius `n·max(|p(zᵢ)|, δ) / ∏ⱼ≠ᵢ |zᵢ − zⱼ|`, `δ` the
 * {@link hornerBound}. Near an `m`-fold root `c`, `|p/p′|` is `|zᵢ − c|/m`, so
 * with `n ≥ m` the discs of its approximations always reach one another.
 */
function memberRadius(monic: Polynomial, z: readonly Complex[], i: number): number {
  const zi = z[i] as Complex;
  const value = Math.max(monic.evaluateComplex(zi).abs(), hornerBound(monic, zi));
  const prod = distances(zi, z, [i]);
  return prod > 0 ? (z.length * value) / prod : Infinity;
}

/**
 * Disc of a cluster of `m ≥ 2` roots: around its refined centre `c`, where `p`
 * behaves as `A·(z − c)^m` with `A = ∏ⱼ∉part (c − zⱼ)`, the `m` roots lie
 * where `|p|` cannot be told from its rounding error, within
 * `(max(|p(c)|, δ) / |A|)^(1/m)`, and at least as far as its approximations.
 */
function clusterDisc(p: Polynomial, monic: Polynomial, z: readonly Complex[], part: number[]) {
  const members = part.map((i) => z[i] as Complex);
  const start = mean(members);
  const span = Math.max(...members.map((r) => r.sub(start).abs()));
  const c = refineCentre(p, start, part.length, 2 * span);
  const value = Math.max(monic.evaluateComplex(c).abs(), hornerBound(monic, c));
  const reach = Math.pow(value / distances(c, z, part), 1 / part.length);
  return { c, r: Math.max(reach, ...members.map((m) => m.sub(c).abs())) };
}

/** Partitions of `group` from all apart to all merged, joining the two closest parts at each level. */
function linkageLevels(z: readonly Complex[], group: readonly number[]): number[][][] {
  let parts = group.map((i) => [i]);
  const levels = [parts];
  const gap = (a: number[], b: number[]) =>
    Math.min(...a.flatMap((i) => b.map((j) => (z[i] as Complex).sub(z[j] as Complex).abs())));
  while (parts.length > 1) {
    let pair: [number, number] = [0, 1];
    parts.forEach((a, i) =>
      parts.forEach((b, j) => {
        if (j > i && gap(a, b) < gap(parts[pair[0]] ?? [], parts[pair[1]] ?? [])) pair = [i, j];
      }),
    );
    const [i, j] = pair;
    const joined = [...(parts[i] ?? []), ...(parts[j] ?? [])];
    parts = [...parts.filter((_, k) => k !== i && k !== j), joined];
    levels.push(parts);
  }
  return levels;
}

/**
 * The finest linkage level of `part` whose discs are disjoint: single roots
 * with their {@link memberRadius}, clusters with their {@link clusterDisc}.
 */
function subdivide(
  p: Polynomial,
  monic: Polynomial,
  z: readonly Complex[],
  radii: readonly number[],
  part: number[],
): number[][] {
  for (const level of linkageLevels(z, part).slice(1, -1)) {
    const discs = level.map((sub) =>
      sub.length === 1
        ? { c: z[sub[0] as number] as Complex, r: radii[sub[0] as number] as number }
        : clusterDisc(p, monic, z, sub),
    );
    const apart = discs.every((a, i) =>
      discs.every((b, j) => j <= i || a.c.sub(b.c).abs() > a.r + b.r),
    );
    if (apart) return level;
  }
  return [part];
}

/**
 * Splits `group`, a set of overlapping approximations of the roots of `p`,
 * into the clusters it really holds. Its members are refined in `refined` by
 * Aberth steps and their {@link memberRadius} written to `radii`.
 */
export function splitGroup(
  p: Polynomial,
  refined: Complex[],
  radii: number[],
  group: readonly number[],
): number[][] {
  const monic = p.scale(1 / p.leading());
  const dmonic = monic.derivative();
  for (const i of group) refined[i] = separate(monic, dmonic, refined, i);
  for (const i of group) radii[i] = memberRadius(monic, refined, i);
  const members = group.map((i) => refined[i] as Complex);
  const parts = overlapGroups(
    members,
    group.map((i) => radii[i] as number),
  ).map((part) => part.map((k) => group[k] as number));
  return parts.flatMap((part) =>
    part.length > 2 ? subdivide(p, monic, refined, radii, part) : [part],
  );
}
