/**
 * The netlist text and the canvas kept in step: typed text is imported onto
 * the drawing, and the drawing's own netlist takes over the text once the
 * typed text has nothing left that the drawing would lose.
 *
 * No DOM: the page hands in the editor's drawing and receives what to show.
 */
import { emptyDrawing } from "./model";
import type { Drawing } from "./model";
import { importNetlist } from "./netlist-import";
import type { NetlistImport } from "./netlist-import";
import { sameJson } from "./start-source";

export interface SyncHost {
  /** The drawing on the canvas. */
  drawing(): Drawing;
  /** Shows a new drawing: loaded (one undo step) when `fresh`, committed otherwise. */
  show(drawing: Drawing, fresh: boolean): void;
}

/**
 * What a line holds that the drawing may drop: a directive card (`.end`
 * aside), a `*` comment line, or the `;` or ` $` comment ending an element.
 */
function keepable(line: string): string | undefined {
  if (line.startsWith(".")) return line === ".end" ? undefined : line;
  if (line.startsWith("*")) return line;
  return /;.*$|(?:^|\s)\$.*$/.exec(line)?.[0].trim();
}

/** Directive cards and comments of a text, whitespace and case normalised. */
const cards = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((l) => keepable(l.trim().replace(/\s+/g, " ").toLowerCase()))
    .filter((l): l is string => l !== undefined);

export function createNetlistSync(host: SyncHost) {
  /** Text the drawing on the canvas comes from (the import's `previousText`). */
  let source = "";
  /** Outcome of the last import, until the drawing becomes the source again. */
  let last: NetlistImport | undefined;

  return {
    /**
     * Imports `text` over the canvas drawing, or over an empty one when
     * `fresh` (start, example, link). A drawing equal to the one shown is not
     * shown again, so it leaves no undo step.
     */
    importText(text: string, fresh = false): NetlistImport {
      last = importNetlist(text, fresh ? emptyDrawing() : host.drawing(), fresh ? "" : source);
      if (!last.ok) return last;
      source = text;
      // Copied: a kept layout shares its arrays with the current drawing.
      const drawing = structuredClone(last.drawing);
      if (!sameJson(drawing, host.drawing())) host.show(drawing, fresh);
      return last;
    },
    /**
     * Start from a stored or shared drawing next to its `text`: the drawing
     * stays, and a text it cannot show is still reported as the problem.
     */
    resume(text: string): void {
      source = text;
      const checked = importNetlist(text, host.drawing(), "");
      last = checked.ok ? undefined : checked;
    },
    /** The drawing now comes from `text` (a loaded drawing, a canvas edit). */
    follow(text: string): void {
      source = text;
      last = undefined;
    },
    /**
     * What the netlist field shows once it loses focus: the drawing's netlist
     * (`generated`), unless the typed text did not import or carries cards or
     * comments the drawing drops (`.tran`, `.ic`, `.param`, `* note`,
     * `; note`): then the typed text stays.
     */
    settled(typed: string, generated: string): string {
      if (last && !last.ok) return typed;
      const kept = new Set(cards(generated));
      return cards(typed).every((c) => kept.has(c)) ? generated : typed;
    },
    /** Whether the last import left the drawing behind the text. */
    problem(): Exclude<NetlistImport, { ok: true }> | undefined {
      return last && !last.ok ? last : undefined;
    },
  };
}

export type NetlistSync = ReturnType<typeof createNetlistSync>;
