/**
 * In-place fields of the canvas editor: what a field edits, the text it opens
 * with, where it sits on the screen and the drawing its text gives. The DOM
 * side is in text-field.ts.
 */
import type { Drawing, Pt } from "../model";
import { displayName } from "../edit/naming";
import { addNote, renameLabel, setNote } from "../edit/operations";
import { setName, setValue } from "../edit/properties";
import { toScreen } from "./camera";
import type { Camera } from "./camera";
import { NOTE, VALUE_FONT } from "./scene-text";
import { CELL } from "./sprites";
import type { TextFont, TextItem, TextOwner } from "./scene-text";

/** A name, a value, a label or a note to edit, or a new note at a grid point. */
export type FieldTarget = { kind: "text"; owner: TextOwner } | { kind: "new-note"; at: Pt };

/** Where the field goes: a screen rectangle and the font, already zoomed. */
export interface FieldPlace {
  x: number;
  y: number;
  width: number;
  height: number;
  font: TextFont;
  multiline: boolean;
}

/** Smallest font of a field on the screen: a zoomed-out drawing still gets a readable field. */
const MIN_SIZE = 12;

const same = (a: TextOwner, b: TextOwner) => JSON.stringify(a) === JSON.stringify(b);

/** The text the field opens with: the name as shown, the netlist value, the label, the note. */
export function fieldText(d: Drawing, t: FieldTarget): string {
  if (t.kind === "new-note") return "";
  const o = t.owner;
  if (o.kind === "label") return d.labels[o.index]?.name ?? "";
  if (o.kind === "note") return d.notes[o.index]?.text ?? "";
  const p = d.parts.find((q) => q.id === o.id);
  if (!p) return "";
  return o.role === "name" ? displayName(p) : p.value;
}

/** The drawing with the field's text; text that changes nothing gives `d` back. */
export function applyField(d: Drawing, t: FieldTarget, text: string): Drawing {
  if (t.kind === "new-note") return addNote(d, t.at, text);
  const o = t.owner;
  if (o.kind === "label") return renameLabel(d, o.index, text);
  if (o.kind === "note") return setNote(d, o.index, text);
  return o.role === "name" ? setName(d, o.id, text) : setValue(d, o.id, text);
}

/**
 * The field over the text it edits, at least four letters wide and never
 * smaller than a 12 px font. A value not shown yet (empty) opens below its
 * part's name, or on the part itself.
 */
export function fieldPlace(
  d: Drawing,
  t: FieldTarget,
  text: readonly TextItem[],
  cam: Camera,
): FieldPlace | undefined {
  const multiline = t.kind === "new-note" || t.owner.kind === "note";
  const item = t.kind === "text" ? text.find((i) => same(i.owner, t.owner)) : undefined;
  const font = item?.font ?? (multiline ? NOTE.font : VALUE_FONT);
  let box = item?.box;
  if (!box) {
    const at = anchor(d, t, text);
    if (!at) return undefined;
    box = { x: at.x, y: at.y, width: 0, height: font.size * 1.25 };
  }
  const size = Math.max(font.size * cam.scale, MIN_SIZE);
  const corner = toScreen(cam, box);
  return {
    x: corner.x,
    y: corner.y,
    width: Math.max(box.width * cam.scale, size * 4),
    height: Math.max(box.height * cam.scale, size * 1.25),
    font: { ...font, size },
    multiline,
  };
}

/** World point where a field with no text yet opens. */
function anchor(d: Drawing, t: FieldTarget, text: readonly TextItem[]): Pt | undefined {
  if (t.kind === "new-note") return { x: t.at.x * CELL, y: t.at.y * CELL };
  const o = t.owner;
  if (o.kind !== "part") return undefined;
  const name = text.find((i) => same(i.owner, { ...o, role: "name" }));
  if (name) return { x: name.box.x, y: name.box.y + name.box.height };
  const p = d.parts.find((q) => q.id === o.id);
  return p && { x: p.x * CELL, y: p.y * CELL };
}
