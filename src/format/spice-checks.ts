/**
 * Checks of the SPICE parser that turn silently dropped input into warnings
 * or errors. Kept apart from `parseSpice` so the parser stays a reader.
 *
 * @module
 */

import { ElecMapError } from "../core/errors";
import type { ComponentJSON, NodeName } from "./types";

/** A logical netlist line: comments stripped, continuations joined. */
export interface SourceLine {
  text: string;
  line: number;
}

/** Parameters of an `X… OPAMP` line. */
export const OPAMP_PARAMS: readonly string[] = ["GAIN", "GBW", "VSAT", "VPOS", "VNEG", "SR", "IC"];

function reject(message: string, line: number): never {
  throw new ElecMapError("PARSE_ERROR", `Line ${line}: ${message}`, { line });
}

/**
 * Parameters that LTspice netlists carry on passive elements (temperature
 * coefficients, parasitics) and that ElecMap does not model: ignored with a
 * warning so the netlist still imports. `M=` is absent on purpose: ignoring a
 * multiplier would change the value.
 */
export const UNMODELLED_PARAMS = {
  resistor: ["TC", "TC1", "TC2"],
  capacitor: ["Rser", "Rpar", "Cpar", "Lser"],
  inductor: ["Rser", "Rpar", "Cpar"],
} as const;

/** Parameters ignored with a warning, and where the warning goes. */
export interface IgnoredParams {
  /** Keys as they appear in the warning (matched case-insensitively). */
  keys: readonly string[];
  warnings: string[];
}

/**
 * Rejects the tokens an element does not take: positional words past the
 * first `count`, and `KEY=value` parameters outside `accepted`. Keys listed
 * in `ignored` only add a warning.
 *
 * @throws {@link ElecMapError} `PARSE_ERROR`
 */
export function checkElementTokens(
  element: { id: string; kind: string; line: number },
  positional: readonly string[],
  count: number,
  params: ReadonlyMap<string, string>,
  accepted: readonly string[],
  ignored: IgnoredParams = { keys: [], warnings: [] },
): void {
  const { id, kind, line } = element;
  const extra = positional[count];
  if (extra !== undefined) reject(`${id}: unexpected "${extra}"`, line);
  for (const key of params.keys()) {
    if (accepted.includes(key)) continue;
    const skipped = ignored.keys.find((k) => k.toUpperCase() === key);
    if (skipped !== undefined) {
      ignored.warnings.push(`Line ${line}: ${id}: parameter ${skipped} ignored (not modelled)`);
      continue;
    }
    const list = accepted.length > 0 ? accepted.join(", ") : "none";
    reject(`${id}: unknown ${kind} parameter "${key}" (accepted: ${list})`, line);
  }
}

/** Largest argument count of each waveform (`PWL` takes any number of pairs). */
const WAVEFORM_ARITY: Readonly<Record<string, number>> = { SIN: 6, PULSE: 7, EXP: 6, STEP: 3 };

/**
 * Rejects a waveform written with more arguments than it takes.
 *
 * @throws {@link ElecMapError} `PARSE_ERROR`
 */
export function checkWaveformArity(name: string, args: readonly string[], line: number): void {
  const max = WAVEFORM_ARITY[name];
  if (max !== undefined && args.length > max)
    reject(`${name} takes at most ${max} arguments, got ${args.length}`, line);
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

const ELEMENT_LETTERS = new Set("RCLVIEGFHBKXSDQM");
const SOURCE_GROUP = /\b(SIN|PULSE|PWL|EXP|STEP|AC)\s*\(/i;

/** `V1`, `R12`, `XU1`: a digit right after the type letter, or after an `X` prefix. */
const NUMBERED_NAME = /^(X[A-Za-z]*\d|[A-Za-z]\d)/i;

/**
 * True if a line reads as an attempted element rather than a title: its first
 * word is an element name (known letter, then letters, digits, `_` or `.`), and
 * either that name is numbered (`V1`, `XU1`) and followed by at least two
 * nodes (`R1 a 0`, value missing), or the line has at least four words (name,
 * two nodes, a value) and holds a waveform (`SIN(`…) or a `KEY=value` parameter
 * after the second node. Titles such as "RC low-pass filter", "LM741 inverting
 * amplifier" or "Bridge 1 2 3" do not.
 */
export function startsLikeElement(text: string): boolean {
  const words = text.split(" ");
  const name = words[0] ?? "";
  const last = name.slice(name.lastIndexOf(".") + 1);
  if (words.length < 3 || !/^[A-Za-z][\w.]*$/.test(name)) return false;
  if (!ELEMENT_LETTERS.has(last[0]?.toUpperCase() ?? "")) return false;
  if (NUMBERED_NAME.test(last)) return true;
  return words.length >= 4 && (SOURCE_GROUP.test(text) || /\w=/.test(words.slice(3).join(" ")));
}

/**
 * Warning for a first line read as an element (titleLine "auto") whose name is
 * not numbered: `Low pass filter 1kHz` parses as an inductor `Low`, which is
 * more likely a title. Numbered names (`R1`, `XU1`) raise none.
 */
export function elementWarning(first: SourceLine): string | undefined {
  const name = first.text.split(" ")[0] ?? "";
  if (NUMBERED_NAME.test(name.slice(name.lastIndexOf(".") + 1))) return undefined;
  return `Line ${first.line}: read as element "${name}"; if it is a title, start it with .title or pass titleLine: true`;
}

/**
 * Warning for a first line taken as the title although it starts like an
 * element, with the reason it fails as one (none for a plain title).
 */
export function titleWarning(first: SourceLine, error: unknown): string | undefined {
  if (!startsLikeElement(first.text)) return undefined;
  const reason = (error instanceof Error ? error.message : String(error)).replace(
    /^Line \d+: /,
    "",
  );
  return `Line ${first.line}: taken as the title; as an element it fails: ${reason}`;
}

/** Groups of distinct names that differ only by case, in first-seen order. */
function caseClashes(names: readonly string[], skip: (name: string) => boolean): string[][] {
  const groups = new Map<string, Set<string>>();
  for (const name of names) {
    const key = name.toLowerCase();
    groups.set(key, (groups.get(key) ?? new Set<string>()).add(name));
  }
  return [...groups.values()].filter((g) => g.size > 1 && ![...g].every(skip)).map((g) => [...g]);
}

function listed(names: readonly string[]): string {
  const quoted = names.map((n) => `"${n}"`);
  return `${quoted.slice(0, -1).join(", ")} and ${quoted[quoted.length - 1] as string}`;
}

/**
 * Warnings for node names and part ids that differ only by case (`A` / `a`,
 * `R1` / `r1`): names are case-sensitive, unlike in most SPICE simulators.
 * Spellings of the ground (`gnd`, `GND`…) are one node and raise none.
 */
export function caseWarnings(
  components: readonly ComponentJSON[],
  isGround: (n: NodeName) => boolean,
): string[] {
  const nodes = components.flatMap((c) => [
    ...("nodes" in c ? c.nodes : []),
    ...("control" in c ? c.control : []),
  ]);
  const say = (what: string) => (group: string[]) =>
    `${what} ${listed(group)} differ only by case; names are case-sensitive`;
  return [
    ...caseClashes(nodes, isGround).map(say("nodes")),
    ...caseClashes(
      components.map((c) => c.id),
      () => false,
    ).map(say("parts")),
  ];
}
