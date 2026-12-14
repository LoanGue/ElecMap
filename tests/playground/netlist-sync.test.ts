import { describe, expect, it } from "vitest";
import { emptyDrawing } from "../../docs/playground/model";
import type { Drawing } from "../../docs/playground/model";
import { connect, toNetlist } from "../../docs/playground/netlist";
import { createNetlistSync } from "../../docs/playground/netlist-sync";

const RC = "V1 in 0 DC 5\nR1 in out 1k\nC1 out 0 100n\n";
const BULK = "V1 d 0 1\nM1 d g s b NMOS\n.model NMOS NMOS\nR1 g 0 1k\nR2 s 0 1k\nR3 b 0 1k\n";

/** A sync over a fake canvas that records how each drawing was shown. */
function setup() {
  const page = { drawing: emptyDrawing(), shown: [] as string[] };
  const sync = createNetlistSync({
    drawing: () => page.drawing,
    show: (d, fresh) => {
      page.drawing = d;
      page.shown.push(fresh ? "load" : "commit");
    },
  });
  return { page, sync };
}

const generated = (d: Drawing): string => toNetlist(d, connect(d));

describe("netlist sync @integration", () => {
  it("loads a fresh import and commits a typed one", () => {
    const { page, sync } = setup();
    expect(sync.importText(RC, true).ok).toBe(true);
    expect(sync.importText(RC.replace("100n", "1u")).ok).toBe(true);
    expect(page.shown).toEqual(["load", "commit"]);
    expect(page.drawing.parts.find((p) => p.id === "C1")?.value).toBe("1u");
  });

  it("shows nothing when the import equals the drawing on the canvas", () => {
    const { page, sync } = setup();
    sync.importText(RC, true);
    sync.importText(RC);
    sync.importText(RC, true);
    expect(page.shown).toEqual(["load"]);
  });

  it("keeps a hand layout on a value edit, in a copy of the current drawing", () => {
    const { page, sync } = setup();
    sync.importText(RC, true);
    const moved = page.drawing.parts.map((p) => (p.id === "R1" ? { ...p, x: p.x + 20 } : p));
    const hand: Drawing = { ...page.drawing, parts: moved };
    page.drawing = hand;
    sync.importText(RC.replace("1k", "2k"));
    const r1 = page.drawing.parts.find((p) => p.id === "R1");
    expect(r1?.x).toBe(moved.find((p) => p.id === "R1")?.x);
    expect(r1?.value).toBe("2k");
    expect(page.drawing.wires).not.toBe(hand.wires);
  });

  it("leaves the drawing and reports the problem of text it cannot draw", () => {
    const { page, sync } = setup();
    sync.importText(RC, true);
    const before = page.drawing;
    expect(sync.importText("R1 a")).toMatchObject({ ok: false, error: expect.any(String) });
    expect(sync.problem()).toMatchObject({ ok: false });
    expect(sync.importText(BULK)).toEqual({ ok: false, unfaithful: ["M1"] });
    expect(sync.problem()).toEqual({ ok: false, unfaithful: ["M1"] });
    expect(page.drawing).toBe(before);
    sync.follow(generated(before));
    expect(sync.problem()).toBeUndefined();
  });

  it("keeps reporting the problem of the text next to a stored drawing", () => {
    const { page, sync } = setup();
    sync.importText(RC, true);
    const stored = page.drawing;
    sync.resume(BULK);
    expect(sync.problem()).toEqual({ ok: false, unfaithful: ["M1"] });
    sync.resume("R1 a");
    expect(sync.problem()).toMatchObject({ ok: false, error: expect.any(String) });
    sync.resume(generated(stored));
    expect(sync.problem()).toBeUndefined();
    expect(page.drawing).toBe(stored);
    expect(page.shown).toEqual(["load"]);
  });

  it("settles on the drawing's netlist unless the typed text would lose something", () => {
    const { page, sync } = setup();
    sync.importText(RC, true);
    const netlist = generated(page.drawing);
    expect(sync.settled(RC, netlist)).toBe(netlist);
    const tran = `${RC}.tran 1u 1m\n.END\n`;
    sync.importText(tran);
    expect(sync.settled(tran, netlist)).toBe(tran);
    sync.importText(BULK);
    expect(sync.settled(BULK, netlist)).toBe(BULK);
  });

  it("keeps typed comments: whole lines and ; or $ tails (#246)", () => {
    const { page, sync } = setup();
    sync.importText(RC, true);
    const netlist = generated(page.drawing);
    for (const typed of [
      `* low-pass\n${RC}`,
      `; low-pass\n${RC}`,
      RC.replace("1k", "1k ; load"),
      RC.replace("1k", "1k $ load"),
    ]) {
      sync.importText(typed);
      expect(sync.settled(typed, netlist)).toBe(typed);
    }
  });

  it("still settles when the only comment is the drawing's own header", () => {
    const { page, sync } = setup();
    sync.importText(RC, true);
    const netlist = generated(page.drawing);
    sync.importText(netlist);
    expect(sync.settled(netlist.replace("ElecMap", "elecmap  "), netlist)).toBe(netlist);
  });
});
