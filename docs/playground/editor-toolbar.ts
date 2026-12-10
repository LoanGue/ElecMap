/**
 * Toolbar of the playground's drawing editors (SVG and canvas): tool and
 * part buttons, actions, and which button is on for the tool in hand.
 */
import type { Strings } from "./i18n";
import { PALETTE } from "./model";
import type { Kind } from "./model";
import { icon } from "./symbols";

/** The toolbar; the part buttons go in `.ed-palette` (`paletteHtml`). */
export function toolbarHtml(t: Strings): string {
  const e = t.editor;
  return `<div class="ed-toolbar" role="toolbar">
  <div class="ed-group">
    <button data-tool="select" title="${e.select} (V)">${SELECT_ICON}<span>${e.selectShort}</span></button>
    <button data-tool="wire" title="${e.wire} (W)">${WIRE_ICON}<span>${e.wireShort}</span></button>
  </div>
  <div class="ed-group ed-palette"></div>
  <div class="ed-group">
    <button data-tool="ground" title="${e.ground} (G)">${GROUND_ICON}<span>${e.groundShort}</span></button>
    <button data-tool="label" title="${e.label} (N)">${LABEL_ICON}<span>${e.labelShort}</span></button>
    <button data-tool="text" title="${e.textTool} (T)">${TEXT_ICON}<span>${e.textToolShort}</span></button>
  </div>
  <div class="ed-group ed-actions">
    <button data-action="rotate" title="${e.rotate} (R)">⟳</button>
    <button data-action="delete" title="${e.delete} (Del)">🗑</button>
    <button data-action="undo" title="${e.undo} (Ctrl+Z)">↶</button>
    <button data-action="redo" title="${e.redo} (Ctrl+Y)">↷</button>
    <button data-action="clear" title="${e.clear}" class="ed-text">${e.clear}</button>
  </div>
</div>`;
}

/** One button per part of the palette, in the symbol style. */
export function paletteHtml(t: Strings, style: "iec" | "ansi"): string {
  return PALETTE.map((k) => {
    const name = t.editor.parts[k] ?? k;
    return `<button data-part="${k}" title="${name}" aria-label="${name}">${icon(k, style)}</button>`;
  }).join("");
}

/** Lights the button of the tool in hand and tells the canvas (cursor styles). */
export function markTool(
  root: ParentNode,
  canvas: HTMLElement,
  tool: { kind: string; part?: Kind },
): void {
  for (const b of root.querySelectorAll<HTMLButtonElement>(".ed-toolbar button")) {
    const on =
      (b.dataset["tool"] !== undefined && b.dataset["tool"] === tool.kind) ||
      (tool.kind === "place" && b.dataset["part"] === tool.part);
    b.classList.toggle("on", on);
  }
  canvas.dataset["tool"] = tool.kind;
}

const SELECT_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 3l14 9-6 1.5L10 20z" fill="currentColor"/></svg>`;
const WIRE_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 6h10v12h8" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="3" cy="6" r="2" fill="currentColor"/><circle cx="21" cy="18" r="2" fill="currentColor"/></svg>`;
const GROUND_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3v9M5 12h14M8 16h8M11 20h2" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;
const LABEL_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 12l5-6h13v12H8z" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;
const TEXT_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 6h14M12 6v13M9 19h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
