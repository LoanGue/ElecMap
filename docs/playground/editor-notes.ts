/**
 * Notes in the SVG editor: text measuring, hit testing, SVG markup, and the
 * textarea laid over the drawing to type a note in place. The textarea wraps like the drawn
 * note (same font, width and line height), so the text does not move when it
 * is committed. Drawing changes stay with the editor.
 */
import { cssFont } from "./canvas/paint-labels";
import { NOTE, noteBox } from "./canvas/scene-text";
import { CELL } from "./canvas/sprites";
import { esc } from "./format";
import type { Note, Pt } from "./model";

let measureCtx: CanvasRenderingContext2D | null | undefined;

/** Width of `line` in the note font, in world pixels; an estimate without a DOM. */
export function measureNote(line: string): number {
  if (measureCtx === undefined) {
    measureCtx =
      typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
    if (measureCtx) measureCtx.font = cssFont(NOTE.font);
  }
  return measureCtx ? measureCtx.measureText(line).width : line.length * 7.2;
}

/** Index of the topmost note whose box holds `world` (world pixels). */
export function noteAt(notes: readonly Note[], world: Pt): number | undefined {
  for (let i = notes.length - 1; i >= 0; i--) {
    const b = noteBox(notes[i] as Note, measureNote).box;
    if (world.x >= b.x && world.x <= b.x + b.width && world.y >= b.y && world.y <= b.y + b.height)
      return i;
  }
  return undefined;
}

/** Far right and bottom of each note, in grid units, for the drawing extent. */
export function noteEnds(notes: readonly Note[], cell: number): { xs: number[]; ys: number[] } {
  const boxes = notes.map((n) => noteBox(n, measureNote).box);
  return {
    xs: boxes.map((b) => (b.x + b.width) / cell),
    ys: boxes.map((b) => (b.y + b.height) / cell),
  };
}

/**
 * SVG of the notes, shifted by `offset` pixels like the rest of the drawing:
 * one `.ed-note` text per note but `hidden` (the one being typed), and the
 * dashed `.ed-sel` box of the `selected` one.
 */
export function noteSvg(
  notes: readonly Note[],
  offset: number,
  hidden?: number,
  selected?: number,
): string[] {
  const out: string[] = [];
  notes.forEach((note, i) => {
    if (i === hidden) return;
    const { lines, box: b } = noteBox(note, measureNote);
    const x = note.x * CELL + offset;
    const top = note.y * CELL + offset + NOTE.font.size;
    const tspans = lines
      .map((line, k) => `<tspan x="${x}" y="${top + k * NOTE.line}">${esc(line)}</tspan>`)
      .join("");
    out.push(`<g class="ed-note" data-note="${i}"><text>${tspans}</text></g>`);
    if (i === selected)
      out.push(
        `<rect class="ed-sel" x="${b.x + offset}" y="${b.y + offset}" width="${b.width}" height="${b.height}" rx="4"/>`,
      );
  });
  return out;
}

export interface NoteField {
  /** Top-left of the note text, in screen pixels of the scrolled canvas. */
  left: number;
  top: number;
  zoom: number;
  text: string;
  placeholder: string;
  /** Called once, when the field is left: commit or cancel, and whether to refocus the canvas. */
  close: (commit: boolean, refocus: boolean) => void;
}

/** A textarea over the drawing for typing a note; the caller appends, focuses and removes it. */
export function noteField(f: NoteField): HTMLTextAreaElement {
  const el = document.createElement("textarea");
  el.className = "ed-inline";
  el.rows = 1;
  el.placeholder = f.placeholder;
  el.value = f.text;
  const z = f.zoom;
  const pad = NOTE.pad * z;
  Object.assign(el.style, {
    left: `${f.left - pad}px`,
    top: `${f.top - pad}px`,
    padding: `${pad}px`,
    boxSizing: "content-box",
    width: `${NOTE.maxWidth * z}px`,
    font: cssFont({ ...NOTE.font, size: NOTE.font.size * z }),
    lineHeight: `${NOTE.line * z}px`,
  });
  const fit = () => {
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  };
  el.oninput = fit;
  el.onpointerdown = el.ondblclick = (e) => e.stopPropagation();
  el.onkeydown = (e) => {
    e.stopPropagation();
    const enter = e.key === "Enter" && (e.ctrlKey || e.metaKey);
    if (e.key === "Escape" || enter) {
      e.preventDefault();
      f.close(enter, true);
    }
  };
  el.onblur = () => f.close(true, false);
  queueMicrotask(fit);
  return el;
}
