/**
 * Drawing editor of the playground: a toolbar and a palette over a `<canvas>`
 * driven by the controller (canvas/controller.ts). Names, values, labels and
 * notes are edited in place, in a field over their text.
 */
import type { ComponentJSON, ElecMap } from "../../src";
import { createHostedController } from "./canvas/hosted";
import { applyField, fieldPlace, fieldText } from "./canvas/in-place";
import type { FieldTarget } from "./canvas/in-place";
import { followText, openField } from "./canvas/text-field";
import type { TextField } from "./canvas/text-field";
import type { Hosted } from "./canvas/hosted";
import type { Highlights } from "./probe";
import type { Strings } from "./i18n";
import { markTool, paletteHtml, toolbarHtml } from "./editor-toolbar";
import { clear, groundName } from "./edit/operations";
import { onSegment } from "./model";
import type { Drawing, Kind, Selection } from "./model";
import { connect, toNetlist } from "./netlist";
import type { Effect, Tool } from "./edit/tools";

export interface CanvasEditorHost {
  t: Strings;
  style(): "iec" | "ansi";
  /** The drawing changed: new netlist. */
  changed(netlist: string): void;
  probe(kind: "node" | "part", value: string): void;
  /** Probed nodes and parts to mark. */
  highlight(): Highlights;
  /** The zoom level changed. */
  zoomed(): void;
}

/** Zoom controls of the page. */
export interface ZoomView {
  readonly scale: number;
  manual: boolean;
  zoomIn(): void;
  zoomOut(): void;
  fit(): void;
}

/** What a click on a wire or a part probes: the wire's node, or the part. */
export function probeOf(
  d: Drawing,
  sel: Selection,
): { kind: "node" | "part"; value: string } | undefined {
  if (sel.kind === "part") return { kind: "part", value: sel.id };
  if (sel.kind !== "wire") return undefined;
  const node = connect(d).wireNode[d.wires.findIndex((w) => onSegment(sel.at, w))];
  return node === undefined ? undefined : { kind: "node", value: node };
}

/** The ground name a closed label field was refused for (see `groundName`), if any:
 * names, values and notes may be `0`, and a cancelled field (`undefined`) refuses nothing. */
export function refusedGround(t: FieldTarget, text: string | undefined): string | undefined {
  if (t.kind !== "text" || t.owner.kind !== "label" || text === undefined) return undefined;
  const name = text.trim();
  return groundName(name) ? name : undefined;
}

/** The tools of the toolbar's `data-tool` buttons. */
const TOOLS = {
  select: { kind: "select" },
  wire: { kind: "wire" },
  ground: { kind: "ground" },
  label: { kind: "label" },
  text: { kind: "text" },
} satisfies Record<string, Tool>;

export class CanvasEditor {
  private info = new Map<string, ComponentJSON>();
  private readonly hosted: Hosted;
  private notified: Drawing;
  private field: { target: FieldTarget; ui: TextField } | undefined;

  constructor(
    private readonly root: HTMLElement,
    private readonly host: CanvasEditorHost,
  ) {
    root.innerHTML = `${toolbarHtml(host.t)}
<div class="ed-canvas ed-canvas-2d" aria-label="${host.t.editor.canvas}"></div>
<div class="ed-status"></div>
<div class="ed-props"><span class="ed-hint">${host.t.editor.hint}</span></div>`;
    this.hosted = createHostedController(root.querySelector(".ed-canvas") as HTMLElement, {
      style: () => host.style(),
      info: () => this.info,
      highlight: () => host.highlight(),
      changed: () => this.changed(),
      effect: (e) => this.effect(e),
      zoomed: () => host.zoomed(),
    });
    this.notified = this.drawing;
    this.palette();
    this.bind();
  }

  get drawing(): Drawing {
    return this.hosted.ctrl.state().drawing;
  }

  get zoom(): ZoomView {
    return this.hosted.zoom;
  }

  load(d: Drawing): void {
    this.field?.ui.close(false);
    this.notice("");
    this.notified = d;
    this.hosted.ctrl.load(d);
    this.hosted.zoom.fit();
  }

  /** A drawing from the page (re-imported netlist): one undo step, not reported back. */
  commit(d: Drawing): void {
    this.field?.ui.close(false);
    this.notified = d;
    this.hosted.ctrl.commit(d);
    if (!this.hosted.zoom.manual) this.hosted.zoom.fit();
  }

  setCircuit(circuit: ElecMap | undefined): void {
    this.info = new Map((circuit?.components() ?? []).map((c) => [c.id, c]));
    this.render();
  }

  netlist(): string {
    return toNetlist(this.drawing, connect(this.drawing));
  }

  palette(): void {
    const bar = this.root.querySelector(".ed-palette") as HTMLElement;
    bar.innerHTML = paletteHtml(this.host.t, this.host.style());
    this.render();
  }

  /** Repaints with fresh highlights, circuit values and symbol style. */
  render(): void {
    this.hosted.refresh();
  }

  /** Shows `text` in the status line under the canvas, until the drawing next changes. */
  private notice(text: string): void {
    (this.root.querySelector(".ed-status") as HTMLElement).textContent = text;
  }

  private changed(): void {
    const s = this.hosted.ctrl.state();
    markTool(this.root, this.hosted.canvas.parentElement as HTMLElement, s.tool);
    this.follow();
    if (s.drawing === this.notified || s.gesture?.kind === "move") return;
    this.notice("");
    this.notified = s.drawing;
    this.host.changed(this.netlist());
  }

  private effect(e: Effect): void {
    if (e.kind === "edit") this.edit({ kind: "text", owner: e.owner });
    else if (e.kind === "note") this.edit({ kind: "new-note", at: e.at });
    else if (e.kind === "shorted") this.notice(this.host.t.editor.shorted(e.id));
    const p = e.kind === "probe" ? probeOf(this.drawing, e.selection) : undefined;
    if (p) this.host.probe(p.kind, p.value);
  }

  /** The open field follows its text. Closing it here hands focus back to the canvas
   * through the field's `done`. */
  private follow(): void {
    if (this.field) followText(this.field.ui, this.place(this.field.target));
  }

  private place(t: FieldTarget) {
    const ctrl = this.hosted.ctrl;
    return fieldPlace(this.drawing, t, ctrl.view().text, ctrl.camera());
  }

  /** Opens the field of `target`; its text is one undo step. */
  private edit(target: FieldTarget): void {
    this.field?.ui.close();
    const place = this.place(target);
    if (!place) return;
    const box = this.hosted.canvas.parentElement as HTMLElement;
    const ui = openField(box, place, fieldText(this.drawing, target), (text) => {
      this.field = undefined;
      if (text !== undefined) this.hosted.ctrl.commit(applyField(this.drawing, target, text));
      const refused = refusedGround(target, text);
      if (refused) this.notice(this.host.t.editor.groundLabel(refused));
      this.hosted.canvas.focus();
    });
    this.field = { target, ui };
  }

  private bind(): void {
    const ctrl = this.hosted.ctrl;
    const keys: Record<string, { key: string; ctrl?: boolean }> = {
      rotate: { key: "r" },
      delete: { key: "Delete" },
      undo: { key: "z", ctrl: true },
      redo: { key: "y", ctrl: true },
    };
    this.root.querySelector(".ed-toolbar")?.addEventListener("click", (e) => {
      const b = (e.target as Element).closest<HTMLButtonElement>("button");
      if (!b) return;
      const { tool, part, action = "" } = b.dataset;
      if (tool && tool in TOOLS) ctrl.setTool(TOOLS[tool as keyof typeof TOOLS]);
      else if (part) ctrl.setTool({ kind: "place", part: part as Kind });
      else if (action === "clear") ctrl.commit(clear());
      else if (keys[action]) ctrl.key(keys[action]);
      this.hosted.canvas.focus();
    });
  }
}
