/**
 * The drawing editor of the page: the SVG one by default, the canvas one
 * behind `?editor=canvas` while it is being built. Either is handed to the
 * page through the same surface, with its zoom controls.
 */
import { CanvasEditor } from "./canvas-editor";
import type { ZoomView } from "./canvas-editor";
import { Editor } from "./editor";
import type { Strings } from "./i18n";
import type { Highlights } from "./probe";
import { Viewport } from "./viewport";

/** What the page asks of either drawing editor. */
export type DrawEditor = Pick<
  Editor,
  "drawing" | "load" | "netlist" | "setCircuit" | "setDirectives" | "palette" | "render" | "extent"
> & {
  /** Repaints the probe marks, for an editor with no SVG for `decorate` to mark. */
  highlighted?(): void;
};

export interface DrawEditorHooks {
  t: Strings;
  style(): "iec" | "ansi";
  changed(netlist: string): void;
  probe(kind: "node" | "part", value: string): void;
  /** Marks probed nodes and parts on the SVG drawing. */
  decorate(svg: SVGSVGElement): void;
  /** Probed nodes and parts, for the canvas drawing. */
  highlight(): Highlights;
  /** The zoom level changed. */
  zoomed(): void;
}

/** Builds the editor the address asks for in `root`. */
export function createDrawEditor(
  root: HTMLElement,
  hooks: DrawEditorHooks,
  search = location.search,
): { editor: DrawEditor; zoom: ZoomView } {
  if (new URLSearchParams(search).get("editor") === "canvas") {
    const editor = new CanvasEditor(root, hooks);
    return { editor, zoom: editor.zoom };
  }
  const editor = new Editor(root, hooks);
  const zoom = new Viewport(editor.viewport, {
    onZoom: (s) => {
      editor.setZoom(s);
      hooks.zoomed();
    },
  });
  return { editor, zoom };
}
