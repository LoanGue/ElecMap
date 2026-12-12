import { describe, expect, it } from "vitest";
import { ElecMap } from "../../../src";
import type { ComponentJSON } from "../../../src";
import type { PanelContext } from "../../../docs/playground/panels/context";
import { dcPanel, typeName } from "../../../docs/playground/panels/dc";
import { EXAMPLES } from "../../../docs/playground/examples";
import { STRINGS } from "../../../docs/playground/i18n";
import type { Lang } from "../../../docs/playground/i18n";
import { defaultState } from "../../../docs/playground/state";

const DIVIDER = "V1 in 0 10\nR1 in out 1k\nR2 out 0 1k\n";
const DIODE = "V1 in 0 5\nR1 in a 1k\nD1 a 0 D\n.model D D\n";

/** The DC tab of `netlist`, with `selected` highlighted and the display names `shown`. */
function panel(
  netlist: string,
  selected?: string,
  lang: Lang = "en",
  shown?: Record<string, string>,
): string {
  const ctx: PanelContext = {
    state: defaultState(EXAMPLES[0] as (typeof EXAMPLES)[0]),
    t: STRINGS[lang],
    selected,
    ground: "0",
    figure: () => "FIG",
    ...(shown ? { shown } : {}),
  };
  return dcPanel(new ElecMap(netlist), ctx);
}

/** The cells of the row of component `id`. */
const row = (html: string, id: string) =>
  new RegExp(`<tr data-id="${id}"[^>]*>(.*?)</tr>`, "s").exec(html)?.[1] ?? "";

describe("playground DC panel", () => {
  it("lists the node voltages of a divider", () => {
    const html = panel(DIVIDER);
    expect(html).toContain(`<tr data-node="in"><td><code>in</code></td><td class="num">10 V</td>`);
    expect(html).toContain(`<tr data-node="out"><td><code>out</code></td><td class="num">5 V</td>`);
  });

  it("gives each component its current and power, and a balance of zero", () => {
    const html = panel(DIVIDER);
    expect(row(html, "V1")).toContain("-50 mW");
    expect(row(html, "R1")).toContain("5 mA");
    expect(row(html, "R2")).toContain("25 mW");
    expect(html).toMatch(/Power balance \(Σ P\)<\/td><td class="num">0 W<\/td>/);
  });

  it("shows a dash when a component has no current", () => {
    const coupled = "V1 a 0 1\nL1 a b 1m\nR1 b 0 1k\nL2 c 0 1m\nR2 c 0 1k\nK1 L1 L2 0.5\n";
    expect(row(panel(coupled), "K1")).toMatch(
      /<td class="num">—<\/td>\s*<td class="num">0 W<\/td>/,
    );
    expect(row(panel(coupled), "R1")).not.toContain("—");
  });

  it("notes gmin on a floating island, whose gmin-limit solution leaks no power", () => {
    // A capacitor-coupled island whose 1 µA loop sets ±500 V: no current goes to gmin.
    const html = panel("V1 in 0 5\nR0 in 0 1k\nC1 in m 1u\nI1 m n 1u\nR1 m n 1g\n");
    expect(html).toMatch(/\(Σ P\)<\/td><td class="num">0 W<\/td>/);
    expect(html).toContain(` · ${STRINGS.en.gmin}</p>`);
  });

  it("notes the kept gmin, not the gmin → 0 limit, on a non-linear floating island", () => {
    // The diode makes the circuit non-linear: the solver keeps gmin to ground there.
    const html = panel(`${DIODE}C1 a m 1u\nR2 m n 1k\n`);
    expect(html).toMatch(/Newton-Raphson: \d+ iterations? · /);
    expect(html).toContain(` · ${STRINGS.en.gminKept}</p>`);
    expect(html).not.toContain(STRINGS.en.gmin);
  });

  it("rounds a balance of numerical noise to zero", () => {
    for (const id of ["common-emitter", "wheatstone"]) {
      const example = EXAMPLES.find((e) => e.id === id);
      expect(panel(example?.netlist ?? "")).toMatch(/\(Σ P\)<\/td><td class="num">0 W<\/td>/);
    }
  });

  it("marks only the selected component's row", () => {
    expect(panel(DIVIDER, "R2").match(/class="sel"/g)).toHaveLength(1);
    expect(panel(DIVIDER, "R2")).toContain(`<tr data-id="R2" class="sel">`);
    expect(panel(DIVIDER, "R1")).toContain(`<tr data-id="R1" class="sel">`);
    expect(panel(DIVIDER)).not.toContain(`class="sel"`);
  });

  it("shows the display names with the SPICE id as tooltip, keeping the ids as keys", () => {
    const html = panel(DIVIDER, "R2", "en", { R1: "Rtop", R2: "R₂" });
    expect(row(html, "R1")).toContain('<td><code title="R1">Rtop</code></td>');
    expect(html).toMatch(/<tr data-id="R2" class="sel"><td><code title="R2">R₂<\/code>/);
    expect(row(html, "V1")).toContain("<td><code>V1</code></td>");
    expect(row(panel(DIVIDER), "R1")).toContain("<td><code>R1</code></td>");
    const odd = panel(DIVIDER, undefined, "en", { R1: '<img src=x>"' });
    expect(row(odd, "R1")).toContain('<code title="R1">&lt;img src=x&gt;&quot;</code>');
  });

  it("says how the operating point was solved", () => {
    expect(panel(DIVIDER)).toContain(`<p class="pg-note">${STRINGS.en.linear}</p>`);
    expect(panel(DIODE)).toMatch(/<p class="pg-note">Newton-Raphson: \d+ iterations<\/p>/);
  });

  it("translates the headers and component types", () => {
    const html = panel(DIVIDER, undefined, "fr");
    expect(html).toContain("<th>Nœud</th>");
    expect(row(html, "V1")).toContain("<td>source de tension</td>");
    expect(html).toContain("Bilan de puissance (Σ P)");
  });

  it("falls back to the raw type when it has no translation", () => {
    const t = STRINGS.en;
    expect(typeName({ type: "vsource" } as ComponentJSON, t)).toBe("voltage source");
    expect(typeName({ type: "resistor" } as ComponentJSON, STRINGS.fr)).toBe("résistance");
    expect(typeName({ type: "mystery" } as unknown as ComponentJSON, t)).toBe("mystery");
  });
});
