/**
 * ElecMap playground: a netlist editor wired to the engine, published with the
 * documentation (`docs/api/playground/`). Everything runs in the browser.
 */
import { ElecMap } from "../../src";
import type { PlotOptions } from "../site/plot";
import type { PanelContext } from "./panels/context";
import { dcPanel } from "./panels/dc";
import { impedancePanel } from "./panels/impedance";
import { transferPanel } from "./panels/transfer";
import { transientPanel } from "./panels/transient";
import { emptyDrawing } from "./model";
import type { Drawing } from "./model";
import { displayNames, symbolNames } from "./edit/naming";
import { importNetlist } from "./netlist-import";
import { createNetlistSync } from "./netlist-sync";
import { sameJson, sharedDrawing, startSource } from "./start-source";
import { EXAMPLES } from "./examples";
import { esc, message, spice } from "./format";
import type { Tab } from "./examples";
import { STRINGS } from "./i18n";
import { figure as plotFigure, onPlotLeave, onPlotMove, plotRegistry } from "./plots";
import { highlights, probe } from "./probe";
import type { ProbeKind } from "./probe";
import { movesPort, needsSource, openInput, withPort } from "./ports";
import { defaultState, detectLang, fixSelections, sourceIds, toggle, VOLTAGE } from "./state";
import type { State } from "./state";
import { Viewport } from "./viewport";
import { CanvasEditor } from "./canvas-editor";
import "./style.css";
import type { Lang, Strings } from "./i18n";

// ------------------------------------------------------------------ state

const state: State = defaultState(EXAMPLES[0] as (typeof EXAMPLES)[0]);

const lang: Lang = detectLang(location.search, navigator.language);
const t: Strings = STRINGS[lang];
document.documentElement.lang = lang;

/** Current circuit (undefined while the netlist does not compile). */
let circuit: ElecMap | undefined;
let ground = "0";
/** Node driven by the implicit input source (see ports.ts), if any. */
let port: string | undefined;
let selected: string | undefined;
/** The canvas editor, built once the page shell exists. */
let blocks: CanvasEditor | undefined;
/** What the side panel shows: the netlist, or the analysis of `state.tab`. */
let view: "netlist" | "analysis" = "netlist";
/** Zoom and pan of the SVG schematic, kept hidden until its removal. */
let schematicView: Viewport | undefined;

// --------------------------------------------------------------- helpers

const $ = <T extends HTMLElement = HTMLElement>(sel: string): T => {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`missing ${sel}`);
  return el;
};

const errorBox = (err: unknown): string =>
  `<div class="pg-error"><strong>${t.error}</strong><pre>${esc(message(err))}</pre></div>`;

// ------------------------------------------------------------------ KaTeX

let katexReady: Promise<void> | undefined;
interface Katex {
  render(latex: string, el: HTMLElement, options: Record<string, unknown>): void;
}

function loadKatex(): Promise<void> {
  katexReady ??= new Promise((resolve, reject) => {
    const base = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/";
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = `${base}katex.min.css`;
    document.head.appendChild(css);
    const script = document.createElement("script");
    script.src = `${base}katex.min.js`;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("KaTeX unavailable"));
    document.head.appendChild(script);
  });
  return katexReady;
}

/** Renders the `[data-tex]` elements under `root` (raw LaTeX if KaTeX cannot load). */
function renderMath(root: HTMLElement): void {
  const blocks = [...root.querySelectorAll<HTMLElement>("[data-tex]")];
  if (blocks.length === 0) return;
  for (const el of blocks) el.textContent = el.dataset["tex"] ?? "";
  loadKatex()
    .then(() => {
      const katex = (window as unknown as { katex: Katex }).katex;
      for (const el of blocks) {
        katex.render(el.dataset["tex"] ?? "", el, { displayMode: true, throwOnError: false });
      }
    })
    .catch(() => undefined);
}

// ------------------------------------------------------------------ theme

function applyTheme(): void {
  let theme = "os";
  try {
    theme = localStorage.getItem("tsd-theme") ?? "os";
  } catch {
    /* storage blocked */
  }
  document.documentElement.dataset["theme"] = theme;
  const select = document.querySelector<HTMLSelectElement>("#pg-theme");
  if (select) select.value = theme;
}

// ------------------------------------------------------------------ shell

function shell(): void {
  const docs = lang === "fr" ? "../fr/" : "../";
  const other = lang === "fr" ? "en" : "fr";
  document.title = `ElecMap — ${t.title}`;
  document.body.innerHTML = `
<header class="pg-header">
  <a class="pg-brand" href="${docs}"><span class="pg-logo">⏚</span> ElecMap <span class="pg-sub">${t.title}</span></a>
  <nav class="pg-nav">
    <a href="${docs}">${t.docs}</a>
    <a href="?lang=${other}" id="pg-lang">${other === "fr" ? "Français" : "English"}</a>
    <select id="pg-theme" aria-label="Theme">
      <option value="os">${lang === "fr" ? "Thème du système" : "System theme"}</option>
      <option value="light">${lang === "fr" ? "Clair" : "Light"}</option>
      <option value="dark">${lang === "fr" ? "Sombre" : "Dark"}</option>
    </select>
    <button id="pg-share" class="pg-primary">${t.share}</button>
  </nav>
</header>
<main class="pg-main">
  <section class="pg-stage" aria-label="${t.schematic}">
    <div class="pg-bar">
      <select id="pg-example" aria-label="${t.examples}">
        <option value="">${t.examples}…</option>
        ${EXAMPLES.map((e) => `<option value="${e.id}">${esc(e.name[lang])}</option>`).join("")}
      </select>
      <span class="pg-grow"></span>
      <select id="pg-style" aria-label="${t.symbols}" title="${t.symbols}">
        <option value="iec">IEC</option>
        <option value="ansi">ANSI</option>
      </select>
      <details class="pg-menu" id="pg-download">
        <summary>${t.download}</summary>
        <div class="pg-menu-list" role="menu">
          ${(
            [
              ["svg", t.downloadSvg, t.downloadSvgHint],
              ["json", t.downloadJson, t.downloadJsonHint],
              ["netlist", t.downloadNetlist, t.downloadNetlistHint],
              ["cir", t.downloadCir, t.downloadCirHint],
              ["asc", t.downloadAsc, t.downloadAscHint],
            ] as const
          )
            .map(
              ([k, name, hint]) =>
                `<button role="menuitem" data-download="${k}"><strong>${name}</strong><span>${esc(hint)}</span></button>`,
            )
            .join("")}
        </div>
      </details>
    </div>
    <div id="pg-schematic" class="pg-schematic pg-canvas" hidden></div>
    <div id="pg-editor" class="ed"></div>
    <div class="pg-foot">
      <div id="pg-status"></div>
      <p class="pg-hint">${t.zoomHint}</p>
      <div class="pg-zoom" role="group" aria-label="Zoom">
        <button data-zoom="out" title="${t.zoomOut}" aria-label="${t.zoomOut}">−</button>
        <button data-zoom="fit" class="pg-zoom-level" title="${t.zoomFitHint}">100 %</button>
        <button data-zoom="in" title="${t.zoomIn}" aria-label="${t.zoomIn}">+</button>
      </div>
    </div>
  </section>
  <div class="pg-split" role="separator" aria-orientation="vertical" tabindex="0" aria-label="${t.panelResize}" title="${t.panelResize}"></div>
  <aside class="pg-side" id="pg-side">
    <div class="pg-side-head">
      <div class="pg-tabs" role="tablist">
        <button role="tab" data-view="netlist">${t.netlist}</button>
        <span class="pg-tab-sep" aria-hidden="true"></span>
        ${(Object.keys(t.tabs) as Tab[])
          .map(
            (k) =>
              `<button role="tab" data-tab="${k}" title="${t.tabs[k]}">${t.tabsShort[k]}</button>`,
          )
          .join("")}
      </div>
      <button class="pg-collapse" data-panel="hide" title="${t.panelHide}" aria-label="${t.panelHide}">»</button>
    </div>
    <div id="pg-netlist-pane" class="pg-pane">
      <textarea id="pg-netlist" spellcheck="false" autocomplete="off" aria-label="${t.netlist}"></textarea>
      <p class="pg-hint">${t.netlistHint}</p>
    </div>
    <div id="pg-panel" class="pg-panel pg-pane" hidden></div>
  </aside>
  <nav class="pg-rail" id="pg-rail" hidden aria-label="${t.panelShow}">
    <button data-panel="show" title="${t.panelShow}" aria-label="${t.panelShow}">«</button>
    <button data-view="netlist">${t.netlist}</button>
    ${(Object.keys(t.tabs) as Tab[])
      .map((k) => `<button data-tab="${k}" title="${t.tabs[k]}">${t.tabsShort[k]}</button>`)
      .join("")}
  </nav>
</main>
<div id="pg-toast" class="pg-toast" hidden></div>`;
  applyTheme();
}

// -------------------------------------------------------------- compiling

function compile(): void {
  const status = $("#pg-status");
  try {
    circuit = new ElecMap(state.netlist);
    ground = circuit.toJSON().ground ?? "0";
    port = openInput(circuit, state, ground);
    if (port) {
      circuit = new ElecMap(withPort(state.netlist, port));
      state.input = `${VOLTAGE}${port}`;
    }
    const warnings = circuit.circuit.warnings.map((w) => w.message);
    status.innerHTML =
      `<p class="pg-ok">✓ ${t.compiled(circuit.nodes().length, circuit.components().length)}</p>` +
      (warnings.length > 0
        ? `<div class="pg-warn"><strong>${t.warnings}</strong><ul>${warnings
            .map((w) => `<li>${esc(w)}</li>`)
            .join("")}</ul></div>`
        : "");
  } catch (err) {
    circuit = undefined;
    port = undefined;
    status.innerHTML = errorBox(err);
  }
  const lost = sync.problem();
  if (lost && "unfaithful" in lost) {
    const note = t.editor.unfaithful(lost.unfaithful.join(", "));
    status.insertAdjacentHTML("beforeend", `<p class="pg-warn">${esc(note)}</p>`);
  }
  $("#pg-editor").classList.toggle("pg-stale", lost !== undefined);
  if (circuit) selected = fixSelections(state, circuit, ground, selected, drawnText());
  drawSchematic();
  blocks?.setCircuit(circuit);
  renderPanel();
}

/** Whether the analysed text is the drawing's own netlist. */
function drawnText(): boolean {
  return blocks !== undefined && blocks.netlist() === state.netlist;
}

// -------------------------------------------------------------- schematic

function drawSchematic(): void {
  const box = $("#pg-schematic");
  if (!circuit) {
    box.classList.add("pg-stale");
    return;
  }
  box.classList.remove("pg-stale");
  try {
    box.innerHTML = circuit.toSVG({ theme: "none", style: state.style, title: t.schematic });
    // Fitted to the view until the user zooms.
    const size = schematicSize();
    if (schematicView && !schematicView.manual) schematicView.fit(size.width, size.height);
    sizeSchematic(schematicView?.scale ?? 1);
  } catch (err) {
    box.innerHTML = errorBox(err);
  }
  highlight();
}

/** Size of the schematic at scale 1. */
function schematicSize(): { width: number; height: number } {
  const svg = document.querySelector("#pg-schematic svg");
  return {
    width: Number(svg?.getAttribute("width")) || 1,
    height: Number(svg?.getAttribute("height")) || 1,
  };
}

function sizeSchematic(scale: number): void {
  const svg = document.querySelector<SVGSVGElement>("#pg-schematic svg");
  const { width, height } = schematicSize();
  if (svg) {
    svg.style.width = `${width * scale}px`;
    svg.style.height = `${height * scale}px`;
  }
  $("#pg-schematic").style.setProperty("--grid", `${Math.max(8, 20 * scale)}px`);
  zoomLabel();
}

// ----------------------------------------------------------------- canvas

/** The zoom of the drawing, on the zoom button. */
function zoomLabel(): void {
  const el = document.querySelector(".pg-zoom-level");
  if (el && blocks) el.textContent = `${Math.round(blocks.zoom.scale * 100)} %`;
}

function zoom(action: string): void {
  const v = blocks?.zoom;
  if (!v) return;
  if (action === "in") v.zoomIn();
  else if (action === "out") v.zoomOut();
  else v.fit();
  zoomLabel();
}

/** Repaints the probed nodes and the selected component on the canvas. */
function highlight(): void {
  const svg = document.querySelector("#pg-schematic svg");
  if (svg) decorate(svg);
  blocks?.render();
}

/**
 * Clickable boxes around the components, in a layer under the wires: a click
 * anywhere in a component's box selects it, and the wires stay clickable.
 */
function addHitBoxes(svg: Element): void {
  if (svg.querySelector(".pg-hits")) return;
  const NS = "http://www.w3.org/2000/svg";
  const layer = document.createElementNS(NS, "g");
  layer.setAttribute("class", "pg-hits");
  for (const g of svg.querySelectorAll<SVGGElement>("g[data-id]")) {
    const id = g.dataset["id"] ?? "";
    if (id.startsWith("__")) continue;
    const b = g.getBBox();
    // Not laid out yet (hidden): try again on the next decoration.
    if (b.width === 0 && b.height === 0) return;
    const pad = 5;
    const rect = document.createElementNS(NS, "rect");
    rect.setAttribute("class", "pg-hit");
    rect.setAttribute("data-hit", id);
    rect.setAttribute("x", String(b.x - pad));
    rect.setAttribute("y", String(b.y - pad));
    rect.setAttribute("width", String(b.width + 2 * pad));
    rect.setAttribute("height", String(b.height + 2 * pad));
    rect.setAttribute("rx", "6");
    layer.append(rect);
  }
  // Right after the background (and the editor's grid), before the wires.
  const anchor = svg.querySelector(".ed-grid") ?? svg.querySelector(".bg");
  if (anchor) anchor.after(layer);
  else svg.prepend(layer);
  // The box lights up while the pointer is over the component or its box.
  const hover = (e: Event, on: boolean) => {
    const el = (e.target as Element).closest<SVGElement>("g[data-id], [data-hit]");
    const id = el?.dataset["id"] ?? el?.dataset["hit"];
    if (id) layer.querySelector(`[data-hit="${CSS.escape(id)}"]`)?.classList.toggle("hover", on);
  };
  svg.addEventListener("pointerover", (e) => hover(e, true));
  svg.addEventListener("pointerout", (e) => hover(e, false));
}

function decorate(svg: Element): void {
  addHitBoxes(svg);
  const { nodes, parts } = highlights(state, selected);
  for (const el of svg.querySelectorAll<SVGElement>("[data-node]")) {
    el.classList.toggle("hl", nodes.has(el.dataset["node"] ?? ""));
  }
  for (const el of svg.querySelectorAll<SVGElement>("g[data-id]")) {
    el.classList.toggle("hl", parts.has(el.dataset["id"] ?? ""));
  }
  for (const el of svg.querySelectorAll<SVGElement>("[data-hit]")) {
    el.classList.toggle("hl", parts.has(el.dataset["hit"] ?? ""));
  }
}

function onSchematicClick(event: MouseEvent): void {
  const target = event.target as Element;
  const wire = target.closest<SVGElement>("[data-node]");
  const part = target.closest<SVGElement>("g[data-id], [data-hit]");
  if (wire) onProbe("node", wire.dataset["node"] ?? "");
  else if (part) onProbe("part", part.dataset["id"] ?? part.dataset["hit"] ?? "");
}

/** A node or a component was clicked: probe it in the current tab. */
function onProbe(kind: ProbeKind, value: string): void {
  selected = probe(state, selected, kind, value);
  showView("analysis");
}

// ------------------------------------------------------------------ panel

function renderTabs(): void {
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-tab], [data-view]")) {
    const on =
      b.dataset["view"] === "netlist"
        ? view === "netlist"
        : view === "analysis" && b.dataset["tab"] === state.tab;
    b.classList.toggle("on", on);
    if (b.getAttribute("role") === "tab") b.setAttribute("aria-selected", String(on));
  }
  $("#pg-netlist-pane").hidden = view !== "netlist";
  $("#pg-panel").hidden = view !== "analysis";
}

/** Shows the netlist or the analysis in the side panel (and opens it). */
function showView(next: typeof view): void {
  view = next;
  setCollapsed(false);
  renderTabs();
  renderPanel();
}

function renderPanel(): void {
  const panel = $("#pg-panel");
  panel.classList.toggle("pg-stale", !circuit);
  // Analyses only run when they are seen.
  if (view !== "analysis" || panelCollapsed) {
    highlight();
    return;
  }
  if (!circuit) return;
  if (sourceIds(circuit).length === 0 && needsSource(state.tab)) {
    panel.innerHTML = `<p class="pg-note">${t.sources}</p>`;
    highlight();
    return;
  }
  try {
    panel.innerHTML = {
      dc: (c: ElecMap) => dcPanel(c, panelContext()),
      transfer: (c: ElecMap) => transferPanel(c, panelContext()),
      transient: (c: ElecMap) => transientPanel(c, panelContext()),
      impedance: (c: ElecMap) => impedancePanel(c, panelContext()),
    }[state.tab](circuit);
  } catch (err) {
    panel.innerHTML = errorBox(err);
  }
  renderMath(panel);
  highlight();
}

// ------------------------------------------------------------------ plots

const plots = plotRegistry();

/** Plots are drawn at the width of the panel, so their text keeps its size. */
function plotWidth(): number {
  const w = document.querySelector("#pg-panel")?.clientWidth ?? 0;
  return Math.max(320, Math.round(w > 0 ? w : 560));
}

function figure(options: PlotOptions, units: [string, number][]): string {
  return plotFigure(plots, options, units, plotWidth());
}

/** What the analysis panels read from the page, built on each render. */
function panelContext(): PanelContext {
  const drawing = blocks?.drawing ?? emptyDrawing();
  const names = { names: symbolNames(drawing), shown: displayNames(drawing) };
  return { state, t, selected, ground, figure, port, drawn: drawnText(), ...names };
}

// ------------------------------------------------------------------ share

function encode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decode(token: string): string {
  const bin = atob(token.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
}

const SHARED: (keyof State)[] = [
  "tab",
  "input",
  "outKind",
  "output",
  "reference",
  "outCurrent",
  "tStop",
  "zA",
  "zB",
  "tolR",
  "tolC",
  "tolL",
  "tolOther",
  "runs",
];

function shareUrl(): string {
  const hash = new URLSearchParams({ c: encode(state.netlist) });
  const drawing = blocks && sharedDrawing(blocks.drawing, importedDrawing());
  if (drawing) hash.set("d", encode(JSON.stringify(drawing)));
  for (const key of SHARED) {
    const v = state[key];
    if (typeof v === "string" && v !== "") hash.set(key, v);
  }
  if (state.mc) hash.set("mc", "1");
  if (state.traces.length > 0) hash.set("traces", state.traces.join(","));
  if (state.currents.length > 0) hash.set("currents", state.currents.join(","));
  return `${location.origin}${location.pathname}${location.search}#${hash.toString()}`;
}

/** What the link's `c` alone rebuilds: the import of the text over an empty page. */
function importedDrawing(): Drawing | undefined {
  const imported = importNetlist(state.netlist, emptyDrawing());
  return imported.ok ? imported.drawing : undefined;
}

/** The link's decoded `d`, `null` without one; `undefined` when there is no link. */
let hashDrawing: string | null | undefined;

function readHash(): boolean {
  if (!location.hash) return false;
  const hash = new URLSearchParams(location.hash.slice(1));
  const c = hash.get("c");
  if (!c) return false;
  try {
    state.netlist = decode(c);
  } catch {
    return false;
  }
  for (const key of SHARED) {
    const v = hash.get(key);
    if (v !== null) (state as unknown as Record<string, string>)[key] = v;
  }
  state.mc = hash.get("mc") === "1";
  state.traces = hash.get("traces")?.split(",").filter(Boolean) ?? [];
  state.currents = hash.get("currents")?.split(",").filter(Boolean) ?? [];
  const d = hash.get("d");
  try {
    hashDrawing = d ? decode(d) : null;
  } catch {
    hashDrawing = null;
  }
  return true;
}

function toast(text: string): void {
  const el = $("#pg-toast");
  el.textContent = text;
  el.hidden = false;
  setTimeout(() => (el.hidden = true), 1800);
}

function save(): void {
  try {
    localStorage.setItem("elecmap-playground", state.netlist);
    localStorage.setItem(
      "elecmap-playground-drawing",
      JSON.stringify({ mode: "draw", drawing: blocks?.drawing }),
    );
  } catch {
    /* storage blocked */
  }
}

/** SPICE analysis lines matching the open tab. */
function spiceAnalysis(): string[] {
  switch (state.tab) {
    case "transfer":
    case "impedance":
      return [`.ac dec 50 ${state.fStart} ${state.fStop}`];
    case "transient":
      return [`.tran ${state.tStep} ${state.tStop}`];
    default:
      return [".op"];
  }
}

function download(kind: string): void {
  const c = circuit;
  if (!c) return;
  const files: Record<string, () => [string, string, string]> = {
    svg: () => [
      c.toSVG({ theme: "light", style: state.style, background: true }),
      "image/svg+xml",
      "svg",
    ],
    json: () => [`${JSON.stringify(c.toJSON(), null, 2)}\n`, "application/json", "json"],
    netlist: () => [c.toSpice(), "text/plain", "sp"],
    cir: () => [c.toCir({ analysis: spiceAnalysis() }), "text/plain", "cir"],
    asc: () => [c.toAsc({ analysis: spiceAnalysis() }), "text/plain", "asc"],
  };
  const make = files[kind];
  if (!make) return;
  const [text, type, ext] = make();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = `circuit.${ext}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ------------------------------------------------------------ side panel

const PANEL_KEY = "elecmap-playground-panel";
let panelCollapsed = false;
let panelWidth = 0;

/** Width limits of the side panel, in pixels. */
function panelLimits(): [number, number] {
  return [320, Math.max(360, Math.round(window.innerWidth * 0.7))];
}

function setPanelWidth(width: number): void {
  const [min, max] = panelLimits();
  panelWidth = Math.round(Math.min(max, Math.max(min, width)));
  $(".pg-main").style.setProperty("--side", `${panelWidth}px`);
  const split = $(".pg-split");
  split.setAttribute("aria-valuemin", String(min));
  split.setAttribute("aria-valuemax", String(max));
  split.setAttribute("aria-valuenow", String(panelWidth));
}

function setCollapsed(collapsed: boolean): void {
  if (collapsed === panelCollapsed) return;
  panelCollapsed = collapsed;
  $(".pg-main").classList.toggle("pg-collapsed", collapsed);
  $("#pg-side").hidden = collapsed;
  $(".pg-split").hidden = collapsed;
  $("#pg-rail").hidden = !collapsed;
  savePanel();
}

function savePanel(): void {
  try {
    localStorage.setItem(
      PANEL_KEY,
      JSON.stringify({ width: panelWidth, collapsed: panelCollapsed }),
    );
  } catch {
    /* storage blocked */
  }
}

/** Width and state of the panel from the last visit (about 40 % of the window at first). */
function restorePanel(): void {
  let saved: { width?: number; collapsed?: boolean } = {};
  try {
    saved = JSON.parse(localStorage.getItem(PANEL_KEY) ?? "{}") as typeof saved;
  } catch {
    /* storage blocked */
  }
  setPanelWidth(saved.width ?? Math.min(640, window.innerWidth * 0.4));
  setCollapsed(saved.collapsed === true);
}

/** The bar between the stage and the panel: drag it, or use the arrow keys. */
function splitter(): void {
  const split = $(".pg-split");
  let drag: { x: number; width: number } | undefined;
  split.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    drag = { x: e.clientX, width: panelWidth };
    split.setPointerCapture(e.pointerId);
    document.body.classList.add("pg-resizing");
  });
  split.addEventListener("pointermove", (e) => {
    if (drag) setPanelWidth(drag.width - (e.clientX - drag.x));
  });
  const end = () => {
    if (!drag) return;
    drag = undefined;
    document.body.classList.remove("pg-resizing");
    savePanel();
  };
  split.addEventListener("pointerup", end);
  split.addEventListener("pointercancel", end);
  split.addEventListener("dblclick", () => {
    setPanelWidth(Math.min(640, window.innerWidth * 0.4));
    savePanel();
  });
  split.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 80 : 24;
    if (e.key === "ArrowLeft") setPanelWidth(panelWidth + step);
    else if (e.key === "ArrowRight") setPanelWidth(panelWidth - step);
    else if (e.key === "Enter") setCollapsed(true);
    else return;
    e.preventDefault();
    savePanel();
  });

  // Plots follow the width of the panel.
  let width = $("#pg-panel").clientWidth;
  let timer: ReturnType<typeof setTimeout> | undefined;
  new ResizeObserver(() => {
    const w = $("#pg-panel").clientWidth;
    if (w === 0 || Math.abs(w - width) < 24) return;
    width = w;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (view === "analysis" && document.querySelector("#pg-panel .pg-plot")) renderPanel();
    }, 150);
  }).observe($("#pg-side"));
}

// ------------------------------------------------------------------ events

function loadExample(id: string): void {
  const e = EXAMPLES.find((x) => x.id === id);
  if (!e) return;
  state.netlist = e.netlist;
  state.tab = e.tab;
  state.input = "";
  state.outKind = "voltage";
  state.output = e.output ?? "";
  state.reference = "";
  state.traces = e.trace ? [...e.trace] : [];
  state.currents = [];
  state.tStop = e.tStop !== undefined ? spice(e.tStop) : "";
  state.tStep = "";
  state.fStart = "";
  state.fStop = "";
  state.zA = e.port?.[0] ?? "";
  state.zB = e.port?.[1] ?? "";
  state.literal = true;
  selected = undefined;
  $<HTMLTextAreaElement>("#pg-netlist").value = state.netlist;
  view = "analysis";
  setCollapsed(false);
  renderTabs();
  analyse(state.netlist, true);
}

// ---------------------------------------------------------------- netlist

const sync = createNetlistSync({
  drawing: () => blocks?.drawing ?? emptyDrawing(),
  show: (d, fresh) => {
    if (fresh) blocks?.load(d);
    else blocks?.commit(d);
  },
});

/** Imports `text` onto the canvas (over an empty page when `fresh`) and analyses it. */
function analyse(text: string, fresh = false): void {
  state.netlist = text;
  sync.importText(text, fresh);
  compile();
  save();
}

let drawTimer: ReturnType<typeof setTimeout> | undefined;

/** The canvas changed the drawing: its netlist becomes the text. */
function drawingChanged(netlist: string): void {
  sync.follow(netlist);
  state.netlist = netlist;
  $<HTMLTextAreaElement>("#pg-netlist").value = netlist;
  clearTimeout(drawTimer);
  drawTimer = setTimeout(() => {
    compile();
    save();
  }, 120);
}

/** The field lost focus: it shows the drawing's netlist when nothing typed is lost. */
function settle(editor: HTMLTextAreaElement): void {
  if (!blocks) return;
  const text = sync.settled(editor.value, blocks.netlist());
  if (text === editor.value) return;
  editor.value = text;
  drawingChanged(text);
}

function wire(): void {
  const editor = $<HTMLTextAreaElement>("#pg-netlist");
  editor.value = state.netlist;
  let timer: ReturnType<typeof setTimeout> | undefined;
  editor.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => analyse(editor.value), 350);
  });
  editor.addEventListener("blur", () => {
    clearTimeout(timer);
    if (editor.value !== state.netlist) analyse(editor.value);
    settle(editor);
  });
  editor.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      clearTimeout(timer);
      analyse(editor.value);
    } else if (e.key === "Tab" && !e.shiftKey) {
      e.preventDefault();
      editor.setRangeText("  ", editor.selectionStart, editor.selectionEnd, "end");
      editor.dispatchEvent(new Event("input"));
    }
  });

  $<HTMLSelectElement>("#pg-example").addEventListener("change", (e) => {
    const select = e.target as HTMLSelectElement;
    loadExample(select.value);
    select.value = "";
  });
  $<HTMLSelectElement>("#pg-style").addEventListener("change", (e) => {
    state.style = (e.target as HTMLSelectElement).value as State["style"];
    drawSchematic();
    blocks?.palette();
    blocks?.render();
  });
  $<HTMLSelectElement>("#pg-theme").addEventListener("change", (e) => {
    try {
      localStorage.setItem("tsd-theme", (e.target as HTMLSelectElement).value);
    } catch {
      /* storage blocked */
    }
    applyTheme();
  });
  $("#pg-share").addEventListener("click", () => {
    const url = shareUrl();
    history.replaceState(null, "", url);
    navigator.clipboard?.writeText(url).then(
      () => toast(t.copied),
      () => toast(url),
    );
  });
  $("#pg-lang").addEventListener("click", (e) => {
    // Keep the circuit when switching language.
    e.preventDefault();
    const other = lang === "fr" ? "en" : "fr";
    location.href = shareUrl()
      .replace(/\?[^#]*/, "")
      .replace("#", `?lang=${other}#`);
  });
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-download]")) {
    b.addEventListener("click", () => download(b.dataset["download"] ?? ""));
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-tab]")) {
    b.addEventListener("click", () => {
      state.tab = b.dataset["tab"] as Tab;
      showView("analysis");
    });
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-view]")) {
    b.addEventListener("click", () => showView("netlist"));
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-panel]")) {
    b.addEventListener("click", () => {
      setCollapsed(b.dataset["panel"] === "hide");
      renderPanel();
    });
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-zoom]")) {
    b.addEventListener("click", () => zoom(b.dataset["zoom"] ?? ""));
  }
  const menu = $<HTMLDetailsElement>("#pg-download");
  menu.addEventListener("click", (e) => {
    if ((e.target as Element).closest("[data-download]")) menu.open = false;
  });
  document.addEventListener("pointerdown", (e) => {
    if (menu.open && !menu.contains(e.target as Node)) menu.open = false;
  });
  menu.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      menu.open = false;
      menu.querySelector("summary")?.focus();
    }
  });
  schematicView = new Viewport($("#pg-schematic"), {
    panWithPrimary: true,
    onZoom: (s) => sizeSchematic(s),
  });
  splitter();
  $("#pg-schematic").addEventListener("click", onSchematicClick);
  blocks = new CanvasEditor($("#pg-editor"), {
    t,
    style: () => state.style,
    changed: drawingChanged,
    probe: onProbe,
    highlight: () => highlights(state, selected),
    zoomed: zoomLabel,
  });

  const panel = $("#pg-panel");
  panel.addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement | HTMLSelectElement;
    const key = el.dataset["bind"];
    if (key) {
      (state as unknown as Record<string, string>)[key] = el.value;
      if (movesPort(key, port)) compile();
      else renderPanel();
      return;
    }
    const list = el.dataset["list"];
    if (list === "traces" || list === "currents") {
      toggle(state[list], el.value);
      renderPanel();
    }
  });
  panel.addEventListener("keydown", (e) => {
    const el = e.target as HTMLElement;
    if (e.key === "Enter" && el.tagName === "INPUT") (el as HTMLInputElement).blur();
  });
  panel.addEventListener("click", (e) => {
    if ((e.target as Element).closest("[data-mc]")) {
      state.mc = !state.mc;
      renderPanel();
      return;
    }
    const b = (e.target as Element).closest<HTMLButtonElement>("[data-literal]");
    if (b) {
      state.literal = b.dataset["literal"] === "1";
      renderPanel();
    }
  });
  panel.addEventListener("mouseover", (e) => {
    const row = (e.target as Element).closest<HTMLElement>("tr[data-id], tr[data-node]");
    const svg = document.querySelector("#pg-schematic svg");
    if (!svg) return;
    svg.querySelectorAll(".hover").forEach((el) => el.classList.remove("hover"));
    if (!row) return;
    const sel = row.dataset["id"]
      ? `g[data-id="${CSS.escape(row.dataset["id"])}"]`
      : `[data-node="${CSS.escape(row.dataset["node"] ?? "")}"]`;
    svg.querySelectorAll(sel).forEach((el) => el.classList.add("hover"));
  });
  panel.addEventListener("mousemove", (e) => onPlotMove(plots, e));
  panel.addEventListener("mouseleave", onPlotLeave, true);
  window.addEventListener("hashchange", () => {
    if (readHash()) {
      renderTabs();
      start();
    }
  });
  window.addEventListener("storage", (e) => {
    if (e.key === "tsd-theme") applyTheme();
  });
}

// ------------------------------------------------------------------ start

/** Shows the drawing of a link or the storage, or the import of the netlist text. */
function start(): void {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem("elecmap-playground-drawing");
  } catch {
    /* storage blocked */
  }
  $<HTMLTextAreaElement>("#pg-netlist").value = state.netlist;
  const source = startSource(hashDrawing === undefined ? { stored } : { hashDrawing, stored });
  if (source.from === "netlist") {
    analyse(state.netlist, true);
    return;
  }
  if (blocks && !sameJson(source.drawing, blocks.drawing)) blocks.load(source.drawing);
  sync.resume(state.netlist);
  compile();
}

shell();
restorePanel();
if (readHash()) view = "analysis";
else {
  try {
    const saved = localStorage.getItem("elecmap-playground");
    if (saved) {
      state.netlist = saved;
      state.output = "";
      state.traces = [];
      state.tStop = "";
    }
  } catch {
    /* storage blocked */
  }
}
wire();
renderTabs();
start();
