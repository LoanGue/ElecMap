import { describe, expect, it } from "vitest";
import { emptyDrawing } from "../../docs/playground/model";
import type { Drawing, Part } from "../../docs/playground/model";
import { sharedDrawing, startSource } from "../../docs/playground/start-source";

const R1: Part = { id: "R1", kind: "resistor", x: 0, y: 0, dir: "right", value: "1k" };
const drawn: Drawing = { ...emptyDrawing(), parts: [R1], wires: [{ x1: 0, y1: 0, x2: 4, y2: 0 }] };
const json = (v: unknown) => JSON.stringify(v);
const loads = { from: "drawing", drawing: drawn };
const reimports = { from: "netlist" };

describe("playground start source", () => {
  it("loads a link's drawing over the storage, and re-imports a link without one", () => {
    const stored = json({ mode: "draw", drawing: { ...drawn, parts: [] } });
    expect(startSource({ hashDrawing: json(drawn), stored })).toEqual(loads);
    expect(startSource({ hashDrawing: null, stored })).toEqual(reimports);
  });

  it("re-imports a link whose drawing is corrupt or not an object", () => {
    expect(startSource({ hashDrawing: "{oops" })).toEqual(reimports);
    expect(startSource({ hashDrawing: "42" })).toEqual(reimports);
    expect(startSource({ hashDrawing: "null" })).toEqual(reimports);
    expect(startSource({ hashDrawing: "{}" })).toEqual(reimports);
    expect(startSource({ hashDrawing: "[]" })).toEqual(reimports);
    expect(startSource({ hashDrawing: '{"parts":{}}' })).toEqual(reimports);
    expect(startSource({ stored: '{"mode":"draw","drawing":[]}' })).toEqual(reimports);
  });

  it("loads a stored drawing saved in draw mode or without a mode", () => {
    expect(startSource({ stored: json({ mode: "draw", drawing: drawn }) })).toEqual(loads);
    expect(startSource({ stored: json({ drawing: drawn }) })).toEqual(loads);
  });

  it("re-imports the netlist for a text mode, a missing drawing, no key or corrupt JSON", () => {
    expect(startSource({ stored: json({ mode: "text", drawing: drawn }) })).toEqual(reimports);
    expect(startSource({ stored: json({ mode: "draw" }) })).toEqual(reimports);
    expect(startSource({ stored: json({ mode: "draw", drawing: null }) })).toEqual(reimports);
    expect(startSource({ stored: null })).toEqual(reimports);
    expect(startSource({})).toEqual(reimports);
    expect(startSource({ stored: "{" })).toEqual(reimports);
    expect(startSource({ stored: '"text"' })).toEqual(reimports);
  });

  it("brings an older stored or shared drawing up to date", () => {
    const old = { parts: [{ ...R1, name: "  " }], wires: drawn.wires };
    expect(startSource({ stored: json({ drawing: old }) })).toEqual(loads);
    expect(startSource({ hashDrawing: json(old) })).toEqual(loads);
  });

  it("shares the drawing only once it differs from its last import", () => {
    const { id, ...rest } = R1;
    const reordered: Drawing = structuredClone({ ...drawn, parts: [{ ...rest, id }] });
    expect(sharedDrawing(drawn, reordered)).toBeUndefined();
    const moved = { ...drawn, parts: [{ ...R1, x: 2 }] };
    expect(sharedDrawing(moved, drawn)).toBe(moved);
    const named = { ...drawn, parts: [{ ...R1, name: "Load" }] };
    expect(sharedDrawing(named, drawn)).toBe(named);
    expect(sharedDrawing({ ...drawn, directives: ".model D1 D" }, drawn)).toBeDefined();
    expect(sharedDrawing(drawn, undefined)).toBe(drawn);
  });
});
