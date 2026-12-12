import type { ComponentJSON } from "./types";

type OpAmp = Extract<ComponentJSON, { type: "opamp" }>;

/**
 * Messages of the `INVALID_VALUE` issues of an op-amp: rails that do not go
 * together, and parameters that need the rails. `vpos` alone stands for the
 * rails here, since a lone rail is already reported.
 */
export function opampIssues(c: OpAmp): string[] {
  const issues: string[] = [];
  if (c.vpos !== undefined || c.vneg !== undefined) {
    if (!(c.vpos !== undefined && c.vneg !== undefined && c.vpos > c.vneg)) {
      issues.push(`${c.id}: vpos and vneg go together, with vpos > vneg`);
    }
  }
  if (c.sr !== undefined && (c.gbw === undefined || c.vpos === undefined)) {
    issues.push(`${c.id}: sr needs gbw and the rails vpos and vneg`);
  }
  if (c.ic !== undefined && c.vpos === undefined) {
    issues.push(`${c.id}: ic needs the rails vpos and vneg`);
  }
  return issues;
}
