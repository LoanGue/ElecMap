/**
 * Size bound of a SPICE netlist once its subcircuits are flattened.
 *
 * A subcircuit that instantiates the previous one twice doubles the part count
 * per level, so a netlist of a few hundred bytes can expand to billions of
 * parts. Every part and every instance is counted as it is produced, and
 * parsing stops at the first one over the limit, before the rest is built.
 *
 * @module
 */

import { ElecMapError } from "../core/errors";

/**
 * Largest number of parts a netlist may expand to. The analyses solve a dense
 * MNA system: at 10 000 parts an operating point already takes seconds and its
 * matrix about 800 MB, so larger circuits are not usable anyway.
 */
export const MAX_PARTS = 10_000;

/**
 * Largest number of subcircuit instances. A binary hierarchy of n parts, one per
 * leaf instance, holds 2n − 1 instances; twice that leaves room for wrapper
 * levels, while instances holding no part cannot multiply without bound.
 */
export const MAX_INSTANCES = 4 * MAX_PARTS;

/** Counts what an expansion produces; throws as soon as a count exceeds its limit. */
export class ExpansionBudget {
  private parts = 0;
  private instances = 0;
  /** True once a limit was exceeded: the netlist is too large, whatever the line. */
  exceeded = false;

  /** Counts one part produced by the element on `line`. */
  part(line: number): void {
    if (++this.parts > MAX_PARTS) this.over(`${MAX_PARTS} parts`, line);
  }

  /** Counts one subcircuit instance on `line`. */
  instance(line: number): void {
    if (++this.instances > MAX_INSTANCES) {
      this.over(`${MAX_INSTANCES} subcircuit instances`, line);
    }
  }

  private over(limit: string, line: number): never {
    this.exceeded = true;
    throw new ElecMapError("PARSE_ERROR", `Line ${line}: the expanded circuit exceeds ${limit}`, {
      line,
    });
  }
}
