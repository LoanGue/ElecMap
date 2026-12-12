/**
 * Text of the canvas scene: the name and value of each part and the name of
 * each net label, in world pixels (`CELL` per grid unit), placed as the
 * engine's schematics place them (`placed().labelAt` read by `renderSvg`).
 * Each item has a box, the edit target for hit testing. An empty name or
 * value gets a placeholder: a box with no text, so it can still be edited in
 * place. Strings
 * and text widths are injected: no DOM, no canvas.
 */
import type { Drawing, Note, Part, Selection } from "../model";
import { placed } from "../symbols";
import type { Outline, Scene, SymbolItem } from "./scene";
import { CELL } from "./sprites";

/** Font of a text item; the painter maps it to a CSS font. */
export interface TextFont {
  family: "sans" | "mono";
  weight: 400 | 600;
  /** Size in world pixels. */
  size: number;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What a text belongs to and which of its strings it shows. */
export type TextOwner =
  | { kind: "part"; id: string; role: "name" | "value" }
  | { kind: "label"; index: number }
  | { kind: "note"; index: number };

/** A line of text. The text is never rotated: it stays upright. */
export interface TextItem {
  owner: TextOwner;
  text: string;
  /** Anchor on the baseline, in world pixels. */
  x: number;
  y: number;
  /** `start`: `x` is the left end; `middle`: `x` is the centre. */
  align: "start" | "middle";
  font: TextFont;
  hl: boolean;
  /** Box around the text (labels: their whole tag), in world pixels. */
  box: Box;
  /** An empty name or value: nothing to paint, only an edit target of `PLACEHOLDER_WIDTH`. */
  placeholder?: true;
}

export interface TextOptions {
  /** Strings shown for a part; an empty string draws nothing but leaves a placeholder. */
  labelOf: (p: Part) => { name: string; value: string };
  /** Width of `text` in `font`, in world pixels. */
  measure: (text: string, font: TextFont) => number;
}

export const NAME_FONT: TextFont = { family: "sans", weight: 600, size: 12 };
export const VALUE_FONT: TextFont = { family: "sans", weight: 400, size: 12 };
export const LABEL_FONT: TextFont = { family: "mono", weight: 600, size: 12 };
/** Notes: font, line height, wrap width and padding of the box, in world pixels. */
export const NOTE: { font: TextFont; line: number; maxWidth: number; pad: number } = {
  font: { family: "sans", weight: 400, size: 13 },
  line: 17,
  maxWidth: 260,
  pad: 4,
};

/** Wraps `text` on manual line breaks and at `maxWidth` (splitting overlong words by character). */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    let line = "";
    for (const word of para.split(" ")) {
      const next = line === "" ? word : `${line} ${word}`;
      if (measure(next) <= maxWidth) line = next;
      else {
        if (line !== "") out.push(line);
        line = "";
        for (const piece of measure(word) <= maxWidth ? [word] : [...word]) {
          if (line !== "" && measure(line + piece) > maxWidth) {
            out.push(line);
            line = piece;
          } else line += piece;
        }
      }
    }
    out.push(line);
  }
  return out;
}

/** Wrapped lines and padded bounding box of a note, in world pixels. */
function noteBox(item: Note, measure: (line: string) => number): { lines: string[]; box: Box } {
  const lines = wrapText(item.text, NOTE.maxWidth, measure);
  const w = Math.max(NOTE.font.size, ...lines.map(measure));
  const p = NOTE.pad;
  return {
    lines,
    box: {
      x: r(item.x * CELL - p),
      y: r(item.y * CELL - p),
      width: r(w + 2 * p),
      height: r(lines.length * NOTE.line + 2 * p),
    },
  };
}

const r = (n: number): number => Math.round(n * 100) / 100;

/** Width of a placeholder box, in world pixels: four 12 px characters or so. */
export const PLACEHOLDER_WIDTH = 4 * VALUE_FONT.size;

/** Label shift (grid units) of a MOSFET with a bulk lead: layout.ts puts it at 2.8, not 1.4. */
const BULK_SHIFT = 1.4;

/** Baseline anchors (grid units) of a part's name and value, as `renderSvg` draws them. */
function anchors(p: Part, both: boolean, bulk: boolean) {
  const at = placed(p, ["a", "b", "c"], undefined).labelAt;
  const { y, align } = at;
  const x = at.x + (bulk ? BULK_SHIFT : 0);
  const line = NAME_FONT.size / CELL;
  // Op-amp and horizontal lines keep their place when the other line is empty.
  if (p.kind === "opamp")
    return { align: "start" as const, name: { x, y }, value: { x, y: y + line } };
  if (align === "middle") return { align, name: { x, y: y - 1.25 }, value: { x, y: y + 1.85 } };
  return {
    align: "start" as const,
    name: { x: x - 0.3, y: both ? y - 0.15 : y + 0.3 },
    value: { x: x - 0.3, y: both ? y + 0.75 : y + 0.3 },
  };
}

/** Box of a line: its measured width, from one font size above the baseline to a quarter below. */
function box(x: number, y: number, width: number, align: TextItem["align"], f: TextFont): Box {
  const left = align === "middle" ? x - width / 2 : x;
  return { x: r(left), y: r(y - f.size), width: r(width), height: r(f.size * 1.25) };
}

/**
 * Name and value of a part. A shown line keeps its place. An empty one beside
 * the part goes one line below the name (value) or above the value (name),
 * not on top of the shown line; under or over a part, lines have fixed places.
 */
function partText(p: Part, sym: SymbolItem | undefined, opts: TextOptions): TextItem[] {
  const hl = sym?.hl ?? false;
  const { name, value } = opts.labelOf(p);
  const a = anchors(p, name !== "" && value !== "", sym?.key.variant === "bulk");
  const line = NAME_FONT.size / CELL;
  if (a.align === "start" && value === "") a.value = { x: a.name.x, y: a.name.y + line };
  else if (a.align === "start" && name === "") a.name = { x: a.value.x, y: a.value.y - line };
  const lines = [
    { role: "name" as const, text: name, at: a.name, font: NAME_FONT },
    { role: "value" as const, text: value, at: a.value, font: VALUE_FONT },
  ];
  return lines.map(({ role, text, at, font }) => {
    const x = r(at.x * CELL);
    const y = r(at.y * CELL);
    const empty = text === "";
    const width = empty ? PLACEHOLDER_WIDTH : opts.measure(text, font);
    const owner: TextOwner = { kind: "part", id: p.id, role };
    const item = {
      owner,
      text,
      x,
      y,
      align: a.align,
      font,
      hl,
      box: box(x, y, width, a.align, font),
    };
    return empty ? { ...item, placeholder: true as const } : item;
  });
}

/**
 * Label name at its tag: the text 1 px right of and 13 px above the marker,
 * the tag 4 px left of it, 26 px to 8 px above, 10 px wider than the text.
 */
function labelText(name: string, at: Scene["labels"][number], opts: TextOptions): TextItem {
  const width = opts.measure(name, LABEL_FONT);
  return {
    owner: { kind: "label", index: at.index },
    text: name,
    x: at.x + 1,
    y: at.y - 13,
    align: "start",
    font: LABEL_FONT,
    hl: at.hl,
    box: { x: at.x - 4, y: at.y - 26, width: r(width + 10), height: 18 },
  };
}

function noteText(item: Note, index: number, opts: TextOptions): TextItem[] {
  const { lines, box: b } = noteBox(item, (s) => opts.measure(s, NOTE.font));
  const x = r(item.x * CELL);
  const top = item.y * CELL + NOTE.font.size;
  return lines.map((text, i) => ({
    owner: { kind: "note", index },
    text,
    x,
    y: r(top + i * NOTE.line),
    align: "start",
    font: NOTE.font,
    hl: false,
    box: b,
  }));
}

/** Text items of `d`, its highlight flags taken from its scene `s`. */
export function sceneText(d: Drawing, s: Scene, opts: TextOptions): TextItem[] {
  const symbols = new Map(s.symbols.map((q) => [q.id, q]));
  return [
    ...d.parts.flatMap((p) => partText(p, symbols.get(p.id), opts)),
    ...s.labels.flatMap((m) => {
      const l = d.labels[m.index];
      return l ? [labelText(l.name, m, opts)] : [];
    }),
    ...d.notes.flatMap((item, index) => noteText(item, index, opts)),
  ];
}

/**
 * Selection outline of a note: its text box. The scene has no text widths,
 * so the editor adds this to `scene.outlines` itself.
 */
export function noteOutline(d: Drawing, sel: Selection | undefined, opts: TextOptions): Outline[] {
  const note = sel?.kind === "note" ? d.notes[sel.index] : undefined;
  if (!note) return [];
  return [{ kind: "rect", ...noteBox(note, (s) => opts.measure(s, NOTE.font)).box }];
}
