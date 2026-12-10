import { describe, expect, it } from "vitest";
import { maze } from "../../docs/playground/maze";
import type { MazeRules } from "../../docs/playground/maze";

/** A vertical wall at x = 5 from y = -h to y = h. */
const wall = (h: number): Set<string> => {
  const out = new Set<string>();
  for (let y = -h; y <= h; y++) out.add(`5,${y}`);
  return out;
};
const rules = (walls: Set<string>, over: Partial<MazeRules> = {}): MazeRules => ({
  walls,
  point: () => 0,
  step: () => 0,
  ...over,
});

describe("playground maze routing", () => {
  it("runs straight when nothing is in the way", () => {
    expect(maze({ x: 0, y: 0 }, { x: 10, y: 0 }, rules(new Set()))).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ]);
  });

  it("goes around a wall with the fewest bends", () => {
    const path = maze({ x: 0, y: 0 }, { x: 10, y: 0 }, rules(wall(2))) ?? [];
    expect(path).toHaveLength(4);
    expect(Math.abs((path[1] as { y: number }).y)).toBe(3);
  });

  it("takes the side the extra costs spare", () => {
    const top = (k: string) => (k.endsWith(",-3") ? 1000 : 0);
    const path = maze({ x: 0, y: 0 }, { x: 10, y: 0 }, rules(wall(2), { point: top })) ?? [];
    expect(path[1]).toEqual({ x: 0, y: 3 });
  });

  it("may start and end on a wall, and gives up when the goal is shut off", () => {
    const walls = new Set(["0,0", "10,0"]);
    expect(maze({ x: 0, y: 0 }, { x: 10, y: 0 }, rules(walls))).toHaveLength(2);
    const box = new Set(["9,0", "11,0", "10,1", "10,-1"]);
    expect(maze({ x: 0, y: 0 }, { x: 10, y: 0 }, rules(box))).toBeUndefined();
  });
});
