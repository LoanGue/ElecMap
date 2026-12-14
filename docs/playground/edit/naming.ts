/**
 * Part naming: the unique SPICE id (`R1`) the netlist uses, and the free
 * display name (`R_load`) shown on the drawing, which may repeat. Pure
 * functions of the drawing.
 */
import { idToLatex } from "../../../src";
import { cleanName } from "../model";
import type { Drawing, Part } from "../model";

const SUBSCRIPT = "₀₁₂₃₄₅₆₇₈₉";

/**
 * Id written with its trailing digits as subscripts: `C12` gives `C₁₂`. Text
 * that is not letters then digits (`R_load`, `12`, `X1A`) is returned as is.
 */
export function subscript(id: string): string {
  return id.replace(
    /^(\D+)(\d+)$/,
    (_all, head: string, digits: string) =>
      head + [...digits].map((d) => SUBSCRIPT[Number(d)]).join(""),
  );
}

/** Name shown on the drawing: the one the user chose, else the id with a subscript. */
export const displayName = (part: Part): string => part.name ?? subscript(part.id);

/**
 * Display name of every part, by SPICE id, for the analysis panels. A name
 * two parts share gets the id appended (`R_f (R1)`, `R_f (R2)`), so legends
 * and selects tell them apart.
 */
export function displayNames(drawing: Drawing): Record<string, string> {
  const names = drawing.parts.map((p) => [p.id, displayName(p)] as const);
  const count = new Map<string, number>();
  for (const [, name] of names) count.set(name, (count.get(name) ?? 0) + 1);
  return Object.fromEntries(
    names.map(([id, name]) => [id, (count.get(name) ?? 0) > 1 ? `${name} (${id})` : name]),
  );
}

/**
 * LaTeX symbol of each renamed part, by SPICE id, for the literal forms: `R_f`
 * gives `R_{f}`, `R₂` gives `R_{2}`. Parts keeping their default name are left
 * out (the engine writes `R_{1}` from the id). Equal names give equal symbols,
 * which the engine merges into one quantity.
 */
export function symbolNames(drawing: Drawing): Record<string, string> {
  const digits = (name: string) => name.replace(/[₀-₉]/g, (d) => String(SUBSCRIPT.indexOf(d)));
  const named = drawing.parts.flatMap((p) =>
    p.name === undefined ? [] : [[p.id, idToLatex(digits(p.name))] as const],
  );
  return Object.fromEntries(named);
}

/**
 * Drawing where part `id` shows `text`, cleaned by `cleanName`: blank text
 * brings back the default name. The SPICE id never changes, and the same
 * display name may be given to several parts. An unknown id leaves the
 * drawing unchanged.
 */
export function rename(drawing: Drawing, id: string, text: string): Drawing {
  const name = cleanName(text);
  const parts = drawing.parts.map((p) => {
    if (p.id !== id) return p;
    if (name !== undefined) return { ...p, name };
    const rest = { ...p };
    delete rest.name;
    return rest;
  });
  return { ...drawing, parts };
}

/**
 * First free SPICE id with this prefix (`R1`, `R2`…). SPICE ids are case
 * insensitive, so `r2` takes `R2`: with `R1` and `r2` used, this gives `R3`.
 */
export function nextId(drawing: Drawing, prefix: string): string {
  const used = new Set(drawing.parts.map((p) => p.id.toUpperCase()));
  let n = 1;
  while (used.has(`${prefix}${n}`.toUpperCase())) n++;
  return `${prefix}${n}`;
}
