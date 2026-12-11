/**
 * Checks of the SPICE parser that turn silently dropped input into warnings
 * or errors. Kept apart from `parseSpice` so the parser stays a reader.
 *
 * @module
 */

/** A logical netlist line: comments stripped, continuations joined. */
export interface SourceLine {
  text: string;
  line: number;
}

const directive = (l: SourceLine) => (l.text.split(" ")[0] as string).toLowerCase();

/**
 * Warning for the lines that follow the top-level `.end` of `top`, among `all`
 * the lines of the netlist (none when nothing follows it).
 */
export function afterEndWarning(
  top: readonly SourceLine[],
  all: readonly SourceLine[],
): string | undefined {
  const end = top.find((l) => directive(l) === ".end");
  const after = end ? all.filter((l) => l.line > end.line) : [];
  const first = after[0];
  return first && `Line ${first.line}: ${after.length} line(s) after .end ignored`;
}
