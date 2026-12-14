/**
 * Component fields as {@link ElecMap.setValue}, {@link ElecMap.sensitivity} and
 * {@link ElecMap.monteCarlo} address them: lookup, value, update and valid range.
 */
import { ElecMapError } from "../core/errors";
import { COMPONENT_CATALOG } from "../format/catalog";
import type { NumberConstraint } from "../format/catalog";
import type { CircuitJSON, ComponentJSON } from "../format/types";
import { bjtParams, diodeParams, mosfetParams } from "../mna/devices";
import type { AcExcitation } from "./ac";

/** Analysis point, as {@link ElecMap.sensitivity} takes it. */
export type Point = "dc" | ({ freq: number } & AcExcitation);

/** Component and field of `setValue(id, …, field)`, validated. */
export function fieldOf(doc: CircuitJSON, id: string, field?: string): [ComponentJSON, string] {
  const comp = doc.components.find((c) => c.id === id);
  if (!comp) throw new ElecMapError("NOT_FOUND", `Unknown component "${id}"`, { componentId: id });
  const key = field ?? defaultField(comp);
  const sourceAc = key === "ac" && (comp.type === "vsource" || comp.type === "isource");
  if (
    !(key in comp) &&
    key !== "dc" &&
    !sourceAc &&
    !(key in COMPONENT_CATALOG[comp.type].numbers)
  ) {
    throw new ElecMapError("INVALID_ARGUMENT", `Component "${id}" has no field "${key}"`, {
      componentId: id,
      field: key,
    });
  }
  return [comp, key];
}

/** Current numeric value of a field (missing `dc` = 0, other missing fields: catalogue default). */
export function fieldValue(comp: ComponentJSON, key: string): number | undefined {
  if (key === "ac") return "ac" in comp ? comp.ac?.mag : undefined;
  const v = (comp as unknown as Record<string, unknown>)[key];
  if (typeof v === "number") return v;
  if (key === "dc" && v === undefined) return 0;
  return resolvedValue(comp, key);
}

/** Sets a field; `"ac"` is the magnitude of a source's AC spec (phase kept). */
export function setField(comp: ComponentJSON, key: string, value: number): void {
  const record = comp as unknown as Record<string, unknown>;
  record[key] = key === "ac" ? { ...(record["ac"] as object | undefined), mag: value } : value;
}

/** Field a sensitivity varies by default: the AC amplitude of a source at `{ freq }`. */
export function sweptField(comp: ComponentJSON, at: Point): string;
export function sweptField(comp: ComponentJSON | undefined, at: Point): string | undefined;
export function sweptField(comp: ComponentJSON | undefined, at: Point): string | undefined {
  if (!comp) return undefined;
  const source = comp.type === "vsource" || comp.type === "isource";
  return at !== "dc" && source ? "ac" : defaultField(comp);
}

/** Field that `setValue(id, value)` changes when no field is given. */
export function defaultField(c: ComponentJSON): string {
  switch (c.type) {
    case "resistor":
    case "capacitor":
    case "inductor":
      return "value";
    case "vsource":
    case "isource":
      return "dc";
    case "coupling":
      return "k";
    case "opamp":
      return "gain";
    case "switch":
      return "ron";
    case "diode":
      return "is";
    case "bjt":
      return "bf";
    case "mosfet":
      return "w";
    default:
      return "gain";
  }
}

/** Field value, with the SPICE default of device parameters that are not set. */
function resolvedValue(comp: ComponentJSON, key: string): number | undefined {
  const params =
    comp.type === "diode"
      ? diodeParams(comp)
      : comp.type === "bjt"
        ? bjtParams(comp)
        : comp.type === "mosfet"
          ? { ...mosfetParams(comp), w: comp.w ?? 100e-6, l: comp.l ?? 100e-6 }
          : undefined;
  const v = (params as Record<string, unknown> | undefined)?.[key];
  return typeof v === "number" ? v : undefined;
}

/** True when `value` is valid for the field `key` of `comp` (as the validator checks it). */
export function inFieldDomain(comp: ComponentJSON, key: string, value: number): boolean {
  if (!Number.isFinite(value)) return false;
  const constraint: NumberConstraint =
    key === "ac" ? "nonNegative" : (COMPONENT_CATALOG[comp.type].numbers[key]?.[1] ?? "any");
  switch (constraint) {
    case "positive":
      return value > 0;
    case "nonNegative":
      return value >= 0;
    case "coupling":
      return value > 0 && value <= 1;
    case "fraction":
      return value >= 0 && value < 1;
    default:
      return true;
  }
}
