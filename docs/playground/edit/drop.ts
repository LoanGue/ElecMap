/**
 * End of a part drag in the block editor. A two-pin part whose pins land on
 * a wire turns to lie along it if needed and takes the place of the piece of
 * wire between its pins; anywhere else the drop is a plain move, its wires
 * re-routed.
 *
 * Only wires that touched none of the part's pins before the drag can take
 * it: a part slid along its own wire is moved, never cut into its own wiring.
 *
 * The wires are magnetic: a part dragged within `MAGNET` cells of a wire that
 * would take it snaps onto it (`snap`), so the drop need not be exact.
 *
 * Pure functions on grid units. Like `move`, `drop` starts from the drawing
 * as it was when the drag began, with an absolute target. User nodes are left
 * as they are (the caller applies `liveNodes`).
 */
import type { Orientation } from "../../../src";
import { centerOffset, onSegment as on, pinsOf, TURN } from "../model";
import type { Drawing, Part, Pt, Wire } from "../model";
import { contacts, fit, insert, spanClear } from "./fitting";
import { move } from "./moves";

/** Where a dropped part lands on a wire: its anchor and orientation. */
export interface Landing {
  to: Pt;
  dir: Orientation;
}

/** How far, in grid cells on each axis, a dragged part reaches for a wire. */
export const MAGNET = 1;

/** Grid points within `reach` cells of `at` on each axis, nearest first. */
function around(at: Pt, reach: number): Pt[] {
  const out: Pt[] = [];
  for (let x = Math.ceil(at.x - reach); x <= Math.floor(at.x + reach); x++)
    for (let y = Math.ceil(at.y - reach); y <= Math.floor(at.y + reach); y++) out.push({ x, y });
  const d = (q: Pt) => Math.hypot(q.x - at.x, q.y - at.y);
  return out.sort((a, b) => d(a) - d(b));
}

/** The part placed at `to`, turned to `dir` around its visual centre. */
function turned(p: Part, to: Pt, dir: Orientation): Part {
  const c = centerOffset(p.kind, p.dir);
  const o = centerOffset(p.kind, dir);
  return { ...p, x: to.x + c.x - o.x, y: to.y + c.y - o.y, dir };
}

/** Wires free of the part's pins before the drag: the ones it may cut. */
function foreign(d: Drawing, p: Part): Wire[] {
  const pins = pinsOf(p);
  return d.wires.filter((w) => !pins.some((q) => on(q, w)));
}

/**
 * Where part `id` lands when dropped with its anchor at `to`: as it is if
 * both pins fall on one wire, else turned a quarter around its centre if that
 * puts both pins on one wire. Undefined when no wire takes it, when another
 * connection lies between the pins, and for op-amps and transistors (their
 * pins are never all on one straight wire). Lets the editor preview the turn.
 */
export function landing(drawing: Drawing, id: string, to: Pt): Landing | undefined {
  const p = drawing.parts.find((q) => q.id === id);
  if (!p) return undefined;
  const at = (d: Orientation) => pinsOf(turned(p, to, d));
  const points = contacts(drawing, p.id);
  const dirs = [p.dir, TURN[p.dir]].filter((d) => spanClear(at(d), points));
  const dir = fit(foreign(drawing, p), dirs, at);
  if (dir === undefined) return undefined;
  const q = turned(p, to, dir);
  return { to: { x: q.x, y: q.y }, dir };
}

/**
 * Where part `id`, dragged with its anchor at `at` (grid units, not
 * necessarily whole), snaps onto a wire: the `landing` of the nearest grid
 * point within `reach` cells on each axis that has one. Undefined when no
 * wire is that close. `reach` 0 asks for an exact landing on a grid point.
 * Lets the editor show the part where it will land while it is dragged.
 */
export function snap(drawing: Drawing, id: string, at: Pt, reach = MAGNET): Landing | undefined {
  for (const q of around(at, reach)) {
    const land = landing(drawing, id, q);
    if (land) return land;
  }
  return undefined;
}

/**
 * The drawing after part `id` is dropped with its anchor at `to`. Near a wire
 * that takes it (see `snap`), the part snaps onto it, turns if needed, its
 * own wires follow it, and the wire under it is cut in two at its pins.
 * Elsewhere this is `move(drawing, { kind: "part", id, to })`. `reach` 0
 * turns the magnet off. `drawing` is not modified.
 */
export function drop(drawing: Drawing, id: string, to: Pt, reach = MAGNET): Drawing {
  const land = snap(drawing, id, to, reach);
  return land ? settle(drawing, id, land) : move(drawing, { kind: "part", id, to });
}

/**
 * The drawing with part `id` set down at a landing found by `landing` or
 * `snap`: turned if needed, its own wires following it, the wire under it cut
 * in two at its pins. `drawing` is not modified.
 */
export function settle(drawing: Drawing, id: string, land: Landing): Drawing {
  const p = drawing.parts.find((q) => q.id === id);
  if (!p) return drawing;
  const pins = pinsOf({ ...p, ...land.to, dir: land.dir });
  // Cut first, on the wiring as drawn: re-routing may split the target at the
  // new pins or merge it with collinear pieces, so it is found whole only here.
  // Nothing else is connected between the pins (see `landing`), so the cut
  // removes a bare piece of wire.
  const cut = { ...drawing, wires: insert(drawing.wires, pins) };
  return move(cut, { kind: "part", id, to: land.to, dir: land.dir });
}
