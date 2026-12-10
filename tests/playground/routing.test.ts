import { describe, expect, it } from "vitest";
import { reroute } from "../../docs/playground/routing";
import type { Pt, Wire } from "../../docs/playground/routing";

const w = (x1: number, y1: number, x2: number, y2: number): Wire => ({ x1, y1, x2, y2 });
const p = (x: number, y: number): Pt => ({ x, y });

/** Wires as sorted strings, whatever their direction. */
function shape(wires: Wire[]): string[] {
  return wires
    .map((v) => {
      const first = v.x1 < v.x2 || (v.x1 === v.x2 && v.y1 <= v.y2);
      const [a, b] = first
        ? [
            [v.x1, v.y1],
            [v.x2, v.y2],
          ]
        : [
            [v.x2, v.y2],
            [v.x1, v.y1],
          ];
      return `${a.join(",")}-${b.join(",")}`;
    })
    .sort();
}

const none = new Set<string>();

describe("playground re-routing", () => {
  it("stretches a wire in line instead of adding bends", () => {
    const out = reroute([w(-5, 0, 0, 0)], [[p(0, 0), p(2, 0)]], {
      anchors: [p(-5, 0)],
      blocked: none,
    });
    expect(shape(out)).toEqual(["-5,0-2,0"]);
  });

  it("turns a bent chain into a straight wire when the pins line up", () => {
    const chain = [w(0, 0, 3, 0), w(3, 0, 3, 2), w(3, 2, 6, 2)];
    const out = reroute(chain, [[p(6, 2), p(6, 0)]], { anchors: [p(0, 0)], blocked: none });
    expect(shape(out)).toEqual(["0,0-6,0"]);
  });

  it("uses one bend and reaches the pin the way the wire did", () => {
    const out = reroute([w(-5, 0, 0, 0)], [[p(0, 0), p(0, 3)]], {
      anchors: [p(-5, 0)],
      blocked: none,
    });
    expect(shape(out)).toEqual(["-5,0--5,3", "-5,3-0,3"]);
  });

  it("goes around the pins of other nets", () => {
    const out = reroute([w(0, 0, 0, 5)], [[p(0, 5), p(5, 5)]], {
      anchors: [p(0, 0), p(2, 5)],
      blocked: none,
    });
    expect(shape(out)).toEqual(["0,0-5,0", "5,0-5,5"]);
  });

  it("goes around part bodies", () => {
    const out = reroute([w(0, 0, 0, 5)], [[p(0, 5), p(5, 5)]], {
      anchors: [p(0, 0)],
      blocked: new Set(["0,3"]),
    });
    expect(shape(out)).toEqual(["0,0-5,0", "5,0-5,5"]);
  });

  it("slides the stem of a T along its bar", () => {
    const wires = [w(0, 0, 10, 0), w(4, 0, 4, 5)];
    const out = reroute(wires, [[p(4, 5), p(7, 5)]], {
      anchors: [p(0, 0), p(10, 0)],
      blocked: none,
    });
    expect(shape(out)).toEqual(["0,0-7,0", "7,0-10,0", "7,0-7,5"]);
  });

  it("keeps a node made by the user in place", () => {
    const wires = [w(0, 0, 10, 0), w(4, 0, 4, 5)];
    const out = reroute(wires, [[p(4, 5), p(7, 5)]], {
      anchors: [p(0, 0), p(10, 0), p(4, 0)],
      blocked: none,
    });
    expect(shape(out)).toContain("0,0-4,0");
    expect(shape(out)).toContain("4,0-10,0");
    expect(shape(out).some((s) => s.startsWith("4,0-4,"))).toBe(true);
    expect(shape(out).some((s) => s.endsWith("-7,5"))).toBe(true);
  });

  it("moves a wire that ends nowhere along with its pin", () => {
    const out = reroute([w(0, 0, 0, -3)], [[p(0, 0), p(2, 0)]], { anchors: [], blocked: none });
    expect(shape(out)).toEqual(["2,-3-2,0"]);
  });

  it("moves a wire between two moved pins as a whole", () => {
    const out = reroute(
      [w(0, 0, 0, 2), w(0, 2, 4, 2), w(4, 2, 4, 0)],
      [
        [p(0, 0), p(1, 1)],
        [p(4, 0), p(5, 1)],
      ],
      { anchors: [], blocked: none },
    );
    expect(shape(out)).toEqual(["1,1-1,3", "1,3-5,3", "5,1-5,3"]);
  });

  it("keeps a pin that sat on a ground connected to it", () => {
    const out = reroute([], [[p(0, 4), p(3, 4)]], { anchors: [p(0, 4)], blocked: none });
    expect(shape(out)).toEqual(["0,4-3,4"]);
  });
  it("routes a wire again between two pins that move apart", () => {
    const out = reroute(
      [w(0, 0, 0, 2), w(0, 2, 4, 2), w(4, 2, 4, 0)],
      [
        [p(0, 0), p(1, 0)],
        [p(4, 0), p(4, 3)],
      ],
      { anchors: [], blocked: none },
    );
    expect(out.length).toBeGreaterThan(0);
    expect(out.every((v) => v.x1 === v.x2 || v.y1 === v.y2)).toBe(true);
    const ends = out.flatMap((v) => [`${v.x1},${v.y1}`, `${v.x2},${v.y2}`]);
    expect(ends).toContain("1,0");
    expect(ends).toContain("4,3");
  });

  it("routes around a part body no straight, L or Z wire avoids", () => {
    const blocked = new Set<string>();
    for (let y = -6; y <= 6; y++) blocked.add(`5,${y}`);
    const out = reroute(
      [{ x1: 0, y1: 0, x2: 10, y2: 0 }],
      [
        [
          { x: 0, y: 0 },
          { x: 0, y: 1 },
        ],
      ],
      {
        anchors: [{ x: 10, y: 0 }],
        blocked,
      },
    );
    const cells = out.flatMap((w) => {
      const pts: string[] = [];
      for (let x = Math.min(w.x1, w.x2); x <= Math.max(w.x1, w.x2); x++)
        for (let y = Math.min(w.y1, w.y2); y <= Math.max(w.y1, w.y2); y++) pts.push(`${x},${y}`);
      return pts;
    });
    expect(cells.some((k) => blocked.has(k))).toBe(false);
    expect(cells).toEqual(expect.arrayContaining(["0,1", "10,0"]));
  });
});
