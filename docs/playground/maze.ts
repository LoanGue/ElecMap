/**
 * Maze routing of the block editor: the cheapest wire between two grid points
 * that never enters a part body, when no straight, L or Z wire avoids one.
 *
 * A Dijkstra search over (point, heading) on the grid around both ends, with
 * the costs of `routing.ts`: 1 per cell, 100 per bend, and the extra cost
 * each step and point carries (other nets, the wire's own net). Body points
 * are walls; the two ends themselves may lie on one.
 */
import { key, type Pt } from "./wires";

/** What the search must know of the grid. */
export interface MazeRules {
  /** Points no wire may enter (part bodies), by `key`. */
  walls: Set<string>;
  /** Extra cost of entering a point, by `key`. */
  point: (k: string) => number;
  /** Extra cost of a unit step, by its `steps` key (`x,y,h` or `x,y,v`). */
  step: (k: string) => number;
}

/** Cells searched beyond the box of the two ends. */
const MARGIN = 8;
const BEND = 100;
const HEADINGS = [
  [1, 0, "h"],
  [-1, 0, "h"],
  [0, 1, "v"],
  [0, -1, "v"],
] as const;

/** Min-heap of [cost, state] pairs. */
class Heap {
  private readonly items: [number, string][] = [];
  get size(): number {
    return this.items.length;
  }
  push(item: [number, string]): void {
    const a = this.items;
    a.push(item);
    for (let i = a.length - 1; i > 0;) {
      const up = (i - 1) >> 1;
      if ((a[up] as [number, string])[0] <= item[0]) break;
      [a[i], a[up]] = [a[up] as [number, string], item];
      i = up;
    }
  }
  pop(): [number, string] {
    const a = this.items;
    const top = a[0] as [number, string];
    const last = a.pop() as [number, string];
    if (a.length === 0) return top;
    a[0] = last;
    for (let i = 0; ;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let m = i;
      if (l < a.length && (a[l] as [number, string])[0] < (a[m] as [number, string])[0]) m = l;
      if (r < a.length && (a[r] as [number, string])[0] < (a[m] as [number, string])[0]) m = r;
      if (m === i) break;
      [a[i], a[m]] = [a[m] as [number, string], a[i] as [number, string]];
      i = m;
    }
    return top;
  }
}

/** The unit step from `p` by (dx, dy), as `steps` names it. */
const stepKey = (p: Pt, dx: number, dy: number, dir: "h" | "v"): string =>
  dir === "h" ? `${Math.min(p.x, p.x + dx)},${p.y},h` : `${p.x},${Math.min(p.y, p.y + dy)},v`;

/**
 * The corners of the cheapest path from `a` to `b` that enters no wall
 * (`a` and `b` included, every turn in between), or undefined when the walls
 * shut `b` off within the searched box.
 */
export function maze(a: Pt, b: Pt, rules: MazeRules): Pt[] | undefined {
  const x0 = Math.min(a.x, b.x) - MARGIN;
  const x1 = Math.max(a.x, b.x) + MARGIN;
  const y0 = Math.min(a.y, b.y) - MARGIN;
  const y1 = Math.max(a.y, b.y) + MARGIN;
  const goal = key(b);
  const best = new Map<string, number>();
  const from = new Map<string, string>();
  const heap = new Heap();
  const start = `${key(a)},-`;
  best.set(start, 0);
  heap.push([0, start]);
  while (heap.size > 0) {
    const [cost, state] = heap.pop();
    if (cost > (best.get(state) ?? Infinity)) continue;
    const [x, y, dir] = state.split(",") as [string, string, string];
    const p = { x: Number(x), y: Number(y) };
    if (key(p) === goal) return corners(state, from);
    for (const [dx, dy, d] of HEADINGS) {
      const q = { x: p.x + dx, y: p.y + dy };
      if (q.x < x0 || q.x > x1 || q.y < y0 || q.y > y1) continue;
      const k = key(q);
      if (rules.walls.has(k) && k !== goal) continue;
      const turn = dir !== "-" && dir !== d ? BEND : 0;
      const next = cost + 1 + turn + rules.step(stepKey(p, dx, dy, d)) + rules.point(k);
      const s = `${k},${d}`;
      if (next >= (best.get(s) ?? Infinity)) continue;
      best.set(s, next);
      from.set(s, state);
      heap.push([next, s]);
    }
  }
  return undefined;
}

/** The turning points of the path that reached `state`, start first. */
function corners(state: string, from: Map<string, string>): Pt[] {
  const pts: Pt[] = [];
  for (let s: string | undefined = state; s; s = from.get(s)) {
    const [x, y] = s.split(",");
    pts.unshift({ x: Number(x), y: Number(y) });
  }
  return pts.filter((p, i) => {
    const u = pts[i - 1];
    const v = pts[i + 1];
    return !u || !v || !((u.x === p.x && p.x === v.x) || (u.y === p.y && p.y === v.y));
  });
}
