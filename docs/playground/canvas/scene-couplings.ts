/**
 * Magnetic couplings of the canvas scene: for each compiled `K` element whose
 * two inductors are on the drawing, its polarity dots, its core and its
 * `k = …` label, in world pixels, placed as `renderSvg` places them (the
 * couplings loop of src/render/svg.ts).
 */
import type { ComponentJSON, CouplingJSON } from "../../../src";
import { pinsOf } from "../model";
import type { Drawing, Part, Pt } from "../model";
import { CELL } from "./sprites";

/**
 * Core of a coupling: two short bars between parallel vertical windings at the
 * same height, otherwise a dashed line from one winding's centre to the other's.
 */
export type CoreItem =
  | { kind: "bars"; x1: number; x2: number; y1: number; y2: number }
  | { kind: "dashed"; x1: number; y1: number; x2: number; y2: number };

export interface CouplingItem {
  id: string;
  /** One polarity dot per inductor, near its first pin. */
  dots: Pt[];
  core: CoreItem;
  /** `K1 k = 0.98`, centred on `x`, baseline at `y`. */
  label: { text: string; x: number; y: number };
  hl: boolean;
}

/** World radius of a polarity dot (`renderSvg`: 0.13 cell). */
export const COUPLING_DOT = 0.13 * CELL;
/** Half the gap between the two core bars, in world pixels (`renderSvg`: 3 px). */
const BAR_GAP = 3;

const r = (n: number): number => Math.round(n * 100) / 100;

/** Polarity dot of a winding: 30 % along it from its first pin, 0.75 cell aside. */
function dot([p0, p1]: Pt[]): Pt {
  const a = p0 as Pt;
  const b = p1 as Pt;
  const horizontal = a.y === b.y;
  const fx = a.x + (b.x - a.x) * 0.3 + (horizontal ? 0 : -0.75);
  const fy = a.y + (b.y - a.y) * 0.3 + (horizontal ? 0.75 : 0);
  return { x: r(fx * CELL), y: r(fy * CELL) };
}

const center = ([a, b]: Pt[]): Pt => ({
  x: ((a as Pt).x + (b as Pt).x) / 2,
  y: ((a as Pt).y + (b as Pt).y) / 2,
});

function coupling(k: CouplingJSON, a: Part, b: Part, hl: boolean): CouplingItem {
  const pa = pinsOf(a);
  const pb = pinsOf(b);
  const ca = center(pa);
  const cb = center(pb);
  const mx = (ca.x + cb.x) / 2;
  const my = (ca.y + cb.y) / 2;
  const vertical = pa[0]?.x === pa[1]?.x && pb[0]?.x === pb[1]?.x && ca.y === cb.y;
  const core: CoreItem = vertical
    ? {
        kind: "bars",
        x1: r(mx * CELL - BAR_GAP),
        x2: r(mx * CELL + BAR_GAP),
        y1: r((my - 1) * CELL),
        y2: r((my + 1) * CELL),
      }
    : { kind: "dashed", x1: ca.x * CELL, y1: ca.y * CELL, x2: cb.x * CELL, y2: cb.y * CELL };
  return {
    id: k.id,
    dots: [dot(pa), dot(pb)],
    core,
    label: { text: `${k.id} k = ${k.k}`, x: r(mx * CELL), y: r((my - 1.4) * CELL) },
    hl,
  };
}

/**
 * Couplings of the compiled circuit `info` between two inductors of `d`. Ids
 * match exactly, as element names do in the engine and in `renderSvg`: `l1` and
 * `L1` are two parts. `hl`: highlighted ids.
 */
export function couplings(
  d: Drawing,
  info: ReadonlyMap<string, ComponentJSON> | undefined,
  hl?: ReadonlySet<string>,
): CouplingItem[] {
  if (!info) return [];
  const inductors = new Map(d.parts.filter((p) => p.kind === "inductor").map((p) => [p.id, p]));
  return [...info.values()].flatMap((c) => {
    if (c.type !== "coupling") return [];
    const [a, b] = c.inductors.map((id) => inductors.get(id));
    return a && b ? [coupling(c, a, b, hl?.has(c.id) ?? false)] : [];
  });
}
