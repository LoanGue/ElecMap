/** Types shared by the symbolic analyses: symbols, options and the MNA forms. */
import type { MPoly } from "./mpoly";

/** Kind of quantity a symbol stands for (used to order and describe symbols). */
export type SymbolKind =
  | "resistance"
  | "inductance"
  | "capacitance"
  | "mutual"
  | "gain"
  | "transconductance"
  | "transresistance"
  | "pole";

/** A literal symbol of a symbolic expression. */
export interface CircuitSymbol {
  /** Component the symbol belongs to. */
  id: string;
  /** LaTeX rendering, e.g. `R_{1}`. */
  latex: string;
  /** Plain-text name, e.g. `R1` (or `A_E1` for a gain). */
  name: string;
  kind: SymbolKind;
  /** Numeric value of the symbol in the circuit (that of `id` when shared). */
  value: number;
  /**
   * Other components named alike (same LaTeX and kind), merged into this
   * symbol: `R` for both `R1` and `R2` gives one `R`.
   */
  shared?: string[];
}

/** Options shared by the symbolic analyses. */
export interface SymbolicOptions {
  /**
   * Ids of the components kept as literal symbols (default: every passive and
   * controlled element). The others are replaced by their numeric value.
   */
  symbols?: readonly string[];
  /**
   * Custom LaTeX of some symbols, by component id (e.g. `{ Rf: "R_{f}" }`).
   * Components given the same name are one quantity: `{ R1: "R", R2: "R" }`
   * writes a single `R`, worth the value of the first one.
   */
  names?: Readonly<Record<string, string>>;
}

/** Variable of the symbolic MNA system. */
export interface SymVariable {
  /** `null` for the Laplace variable `s` and for hidden conductances. */
  symbol: CircuitSymbol | null;
  /** For a hidden conductance `G = 1/R`: index of the resistance variable. */
  inverseOf?: number;
}

/** Linear form of the unknowns with polynomial coefficients. */
export interface SymForm {
  terms: { index: number; coeff: MPoly }[];
  /** Constant part (contribution of the input source itself). */
  constant: number;
}
