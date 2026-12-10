/**
 * The in-place field of the canvas editor: an `<input>` (a `<textarea>` for
 * notes) laid over the text it edits. Enter, leaving the field or pressing
 * elsewhere on the drawing keeps the text; Escape drops it. Shift+Enter starts a new line in a note.
 */
import { cssFont } from "./paint-labels";
import type { FieldPlace } from "./in-place";

export interface TextField {
  /** Follows the text after a pan or a zoom. */
  place(p: FieldPlace): void;
  /** Keeps the text, as Enter does, or drops it, as Escape does. */
  close(keep?: boolean): void;
}

/** Moves `ui` over its text at `p`, or closes it without a change when the text is gone
 * (undone, deleted). */
export function followText(ui: TextField, p: FieldPlace | undefined): void {
  if (p) ui.place(p);
  else ui.close(false);
}

/** Opens a field in `box` with `text` selected; `done` gets the text, or `undefined` on Escape. */
export function openField(
  box: HTMLElement,
  p: FieldPlace,
  text: string,
  done: (text: string | undefined) => void,
): TextField {
  const el = document.createElement(p.multiline ? "textarea" : "input");
  el.className = "ed-field";
  el.value = text;
  el.spellcheck = false;
  const stop = new AbortController();
  const on = { signal: stop.signal };
  const finish = (keep: boolean) => {
    if (stop.signal.aborted) return;
    stop.abort();
    const value = el.value;
    el.remove();
    done(keep ? value : undefined);
  };
  const node: HTMLElement = el;
  node.addEventListener(
    "keydown",
    (e) => {
      e.stopPropagation();
      if (e.isComposing) return;
      if (e.key === "Escape") finish(false);
      else if (e.key === "Enter" && !(p.multiline && e.shiftKey)) {
        e.preventDefault();
        finish(true);
      }
    },
    on,
  );
  el.addEventListener("blur", () => finish(true), on);
  const press = (e: Event) => e.target !== el && finish(true);
  box.addEventListener("pointerdown", press, { ...on, capture: true });
  const place = (q: FieldPlace) => {
    Object.assign(el.style, {
      left: `${q.x}px`,
      top: `${q.y}px`,
      minWidth: `${q.width}px`,
      minHeight: `${q.height}px`,
      font: cssFont(q.font),
    });
  };
  place(p);
  box.append(el);
  el.focus();
  el.select();
  return { place, close: (keep = true) => finish(keep) };
}
