/**
 * Where the page starts from, and what a link carries. The netlist text is
 * always restored first (from the link's `c` or the storage); this module only
 * decides whether a stored or shared drawing replaces its re-import, and
 * whether a shared link needs the drawing at all.
 *
 * Pure: the page reads the hash and the storage and hands the raw text here.
 */
import { normalizeDrawing } from "./model";
import type { Drawing } from "./model";

export interface StartInput {
  /**
   * The link's drawing: the decoded `d` value (JSON text), `null` when the
   * link has no `d`, `undefined` when the page did not open from a link. A
   * link wins over the storage.
   */
  hashDrawing?: string | null;
  /** Raw value of the `elecmap-playground-drawing` storage key, `null` when absent. */
  stored?: string | null;
}

/** Load this drawing, or re-import the netlist text. */
export type StartSource = { from: "drawing"; drawing: Drawing } | { from: "netlist" };

const NETLIST: StartSource = { from: "netlist" };

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** A drawing is an object with a `parts` array; anything else re-imports the netlist. */
const fromDrawing = (raw: unknown): StartSource =>
  isObject(raw) && !Array.isArray(raw) && Array.isArray(raw["parts"])
    ? { from: "drawing", drawing: normalizeDrawing(raw) }
    : NETLIST;

/**
 * A link with `d` loads its drawing, a link without `d` re-imports `c`.
 * Without a link, a stored `{mode: "draw", drawing}` or a bare `{drawing}`
 * loads the drawing; `{mode: "text"}`, a missing key or corrupt JSON
 * re-imports the stored netlist.
 */
export function startSource({ hashDrawing, stored }: StartInput): StartSource {
  if (hashDrawing !== undefined) {
    return hashDrawing === null ? NETLIST : fromDrawing(parse(hashDrawing));
  }
  const saved = stored == null ? undefined : parse(stored);
  if (!isObject(saved) || (saved["mode"] !== undefined && saved["mode"] !== "draw")) return NETLIST;
  return fromDrawing(saved["drawing"]);
}

/**
 * The drawing a link must carry: none when it is exactly what importing the
 * netlist gives (`imported`), since the link's `c` rebuilds it; the drawing
 * itself once it was laid out or edited by hand, or when no import matches.
 */
export function sharedDrawing(
  current: Drawing,
  imported: Drawing | undefined,
): Drawing | undefined {
  return imported !== undefined && sameJson(current, imported) ? undefined : current;
}

/** Deep equality of plain JSON data, key order ignored. */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!isObject(a) || !isObject(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a).filter((k) => a[k] !== undefined);
  const other = Object.keys(b).filter((k) => b[k] !== undefined);
  return keys.length === other.length && keys.every((k) => sameJson(a[k], b[k]));
}
