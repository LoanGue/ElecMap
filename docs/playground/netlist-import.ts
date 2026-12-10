/**
 * From typed netlist text to the drawing on the canvas: the automatic layout
 * of the text, or the current hand layout when only values changed, with the
 * display names and notes of the current drawing.
 */
import { ElecMap } from "../../src";
import { fromCircuit } from "./circuit-import";
import { unfaithfulParts } from "./import-guard";
import { keepLayout } from "./keep-layout";
import { emptyDrawing } from "./model";
import type { Drawing } from "./model";
import { toNetlist } from "./netlist";

/**
 * Outcome of an import.
 * - `ok`: the drawing to show.
 * - `error`: the text does not compile (the engine's message); the current
 *   drawing stays.
 * - `unfaithful`: the text compiles but the drawing would change these parts
 *   (a separate MOSFET bulk); analyses run on the text, the drawing stays.
 */
export type NetlistImport =
  | { ok: true; drawing: Drawing }
  | { ok: false; error: string }
  | { ok: false; unfaithful: string[] };

/** Whether a line is an element (not blank, a comment or a directive). */
const element = (line: string): boolean => {
  const l = line.trim();
  return l !== "" && !/^[*.;]/.test(l);
};

/** The notes of a drawing, copied so the result shares nothing mutable with it. */
const copyNotes = (d: Drawing): Drawing["notes"] => d.notes.map((n) => ({ ...n }));

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Automatic layout of a text, or `undefined` when it does not compile. */
function layoutOf(text: string): Drawing | undefined {
  try {
    return fromCircuit(new ElecMap(text));
  } catch {
    return undefined;
  }
}

/** The automatic layout with the display names and notes of the current drawing. */
function carryOver(layout: Drawing, current: Drawing): Drawing {
  const names = new Map(current.parts.map((p) => [p.id.toUpperCase(), p.name]));
  return {
    ...layout,
    parts: layout.parts.map((p) => {
      const name = names.get(p.id.toUpperCase());
      return name === undefined ? p : { ...p, name };
    }),
    notes: copyNotes(current),
  };
}

/**
 * Drawing of the netlist `text`, given the `current` drawing and the text it
 * comes from (`previousText`: its generated netlist or the last imported text).
 *
 * Text without elements (empty, comments, directives only) gives an empty
 * drawing that keeps the notes. When `previousText` and `text` lay out the same
 * way but for values, the current layout stays with the new values.
 */
export function importNetlist(text: string, current: Drawing, previousText = ""): NetlistImport {
  if (!text.split(/\r?\n/).some(element))
    return { ok: true, drawing: { ...emptyDrawing(), notes: copyNotes(current) } };
  let source: ElecMap;
  let after: Drawing;
  try {
    source = new ElecMap(text);
    after = fromCircuit(source);
  } catch (e) {
    return { ok: false, error: message(e) };
  }
  let unfaithful: string[];
  try {
    unfaithful = unfaithfulParts(source, new ElecMap(toNetlist(after)));
  } catch {
    unfaithful = source.components().map((c) => c.id);
  }
  if (unfaithful.length > 0) return { ok: false, unfaithful };
  const before = layoutOf(previousText);
  const kept = before && keepLayout(current, before, after);
  return { ok: true, drawing: kept ?? carryOver(after, current) };
}
