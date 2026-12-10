/**
 * Symbols shared by name: components given the same LaTeX for the same kind
 * of quantity (`{ R1: "R", R2: "R" }`) are one variable of the symbolic
 * system, and so are the hidden conductances of shared resistances.
 */
import type { CircuitSymbol } from "./system";

const key = (s: CircuitSymbol) => `${s.kind}|${s.latex}`;

export class SharedNames {
  private readonly byName = new Map<string, number>();
  private readonly inverse = new Map<number, number>();

  /** Variable already holding an equal `symbol`, or the conductance of variable `of`. */
  find(symbol: CircuitSymbol | null, of: number | undefined): number | undefined {
    if (symbol) return this.byName.get(key(symbol));
    return of === undefined ? undefined : this.inverse.get(of);
  }

  /** Records variable `index`, holding `symbol` or the conductance of variable `of`. */
  add(index: number, symbol: CircuitSymbol | null, of: number | undefined): void {
    if (symbol) this.byName.set(key(symbol), index);
    if (of !== undefined) this.inverse.set(of, index);
  }

  /** Lists `symbol` as merged into `owner`. */
  static merge(owner: CircuitSymbol | null, symbol: CircuitSymbol | null): void {
    if (owner && symbol) (owner.shared ??= []).push(symbol.id);
  }
}
