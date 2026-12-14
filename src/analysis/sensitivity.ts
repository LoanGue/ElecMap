/**
 * Numeric helpers of {@link ElecMap.sensitivity} and {@link ElecMap.monteCarlo}:
 * a finite difference that stays in the valid range of a field.
 */
import { ElecMapError } from "../core/errors";
import type { Point } from "./fields";

/**
 * When `at` drives source `id` as its `input`, its AC amplitude comes from `at`:
 * the modulus of that amplitude, and `at` with the amplitude scaled to `p`.
 */
export function drivenAmplitude(
  at: Point,
  id: string,
): { value: number; at: (p: number) => Point } | undefined {
  if (at === "dc" || at.input !== id) return undefined;
  const amplitude = at.amplitude ?? 1;
  const value = typeof amplitude === "number" ? Math.abs(amplitude) : amplitude.abs();
  // A zero amplitude has no direction to scale: it then varies as a real number.
  const scaled = (p: number) =>
    value === 0
      ? p
      : typeof amplitude === "number"
        ? (amplitude * p) / value
        : amplitude.mul(p / value);
  return { value, at: (p) => ({ ...at, amplitude: scaled(p) }) };
}

/**
 * Derivative of `f` at `p` (where `f(p) = y`), with Richardson extrapolation and
 * relative step 10⁻³. Central difference inside the domain; one-sided (forward
 * or backward) when one side of the step leaves it, as at k = 1 of a coupling.
 */
export function boundedDerivative(
  f: (p: number) => number,
  p: number,
  y: number,
  inside: (p: number) => boolean,
): number {
  const h = p === 0 ? 1e-3 : Math.abs(p) * 1e-3;
  const up = inside(p + h);
  const down = inside(p - h);
  if (up && down) {
    const d = (step: number) => (f(p + step) - f(p - step)) / (2 * step);
    return (4 * d(h / 2) - d(h)) / 3;
  }
  if (!up && !down) {
    throw new ElecMapError(
      "INVALID_ARGUMENT",
      `No valid step around ${p}: the range of the field is narrower than the step ${h}`,
    );
  }
  const sign = up ? 1 : -1;
  const d = (step: number) => (f(p + sign * step) - y) / (sign * step);
  return 2 * d(h / 2) - d(h);
}
