import { describe, expect, it } from "vitest";
import { measureNote, noteAt, noteEnds, noteSvg } from "../../docs/playground/editor-notes";
import { NOTE } from "../../docs/playground/canvas/scene-text";
import type { Note } from "../../docs/playground/model";

// No DOM in the test environment: notes are measured at 7.2 px per character.
const notes: Note[] = [
  { x: 1, y: 1, text: "a < b" },
  { x: 1, y: 1, text: "top\nnote" },
];

describe("editor notes", () => {
  it("measures without a DOM", () => {
    expect(measureNote("abcde")).toBe(36);
  });

  it("hits the topmost note whose box holds the point, nothing outside", () => {
    expect(noteAt(notes, { x: 25, y: 25 })).toBe(1);
    expect(noteAt(notes.slice(0, 1), { x: 25, y: 25 })).toBe(0);
    expect(noteAt(notes, { x: 200, y: 200 })).toBeUndefined();
  });

  it("gives the far edges of each note in grid units", () => {
    const ends = noteEnds(notes.slice(0, 1), 20);
    expect(ends.xs[0]).toBeCloseTo((20 - NOTE.pad + 36 + 2 * NOTE.pad) / 20);
    expect(ends.ys[0]).toBeCloseTo((20 - NOTE.pad + NOTE.line + 2 * NOTE.pad) / 20);
  });

  it("writes escaped lines, skips the hidden note and boxes the selected one", () => {
    const svg = noteSvg(notes, 20, 1, 0);
    expect(svg).toHaveLength(2);
    expect(svg[0]).toContain(`<tspan x="40" y="${40 + NOTE.font.size}">a &lt; b</tspan>`);
    expect(svg[1]).toMatch(/^<rect class="ed-sel" x="36" y="36"/);
    expect(noteSvg(notes, 20).join("")).toContain(`y="${40 + NOTE.font.size + NOTE.line}">note<`);
  });
});
