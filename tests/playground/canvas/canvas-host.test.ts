import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CanvasHost,
  createMeasure,
  readPalette,
} from "../../../docs/playground/canvas/canvas-host";
import { cssFont } from "../../../docs/playground/canvas/paint-labels";

afterEach(() => vi.unstubAllGlobals());

describe("playground canvas host", () => {
  it("measures text in the painter's font, once per font and string", () => {
    const fonts: string[] = [];
    const ctx = {
      font: "",
      measureText: (t: string) => (fonts.push(ctx.font), { width: t.length * 6 }),
    };
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => ctx }) });
    const { measure, reset } = createMeasure();
    const font = { size: 11, weight: 600, family: "mono" } as const;
    expect(measure("R1", font)).toBe(12);
    expect(measure("R1", font)).toBe(12);
    expect(fonts).toEqual([cssFont(font)]);
    reset();
    measure("R1", font);
    expect(fonts).toHaveLength(2);
  });

  it("reads the theme colours from the CSS variables", () => {
    const vars: Record<string, string> = {
      "--fig-fg": " #eee",
      "--card": "#111 ",
      "--fig-hl": "red",
    };
    vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: (n: string) => vars[n] ?? "" }));
    expect(readPalette({} as Element)).toMatchObject({
      fg: "#eee",
      card: "#111",
      hl: "red",
      soft: "",
    });
  });

  it("ignores a font load that arrives after destroy", async () => {
    let loaded = () => {};
    const ready = new Promise<void>((r) => (loaded = r));
    const canvas = {
      style: {},
      setAttribute: () => {},
      getContext: () => ({}),
      addEventListener: () => {},
      remove: () => {},
    };
    const box = { append: () => {}, getAttribute: () => null };
    vi.stubGlobal("document", { createElement: () => canvas, fonts: { ready } });
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.stubGlobal("matchMedia", () => ({ addEventListener: () => {} }));
    vi.stubGlobal("window", { devicePixelRatio: 1 });
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const frame = vi.fn(() => 1);
    vi.stubGlobal("requestAnimationFrame", frame);
    const resized = vi.fn();
    const host = new CanvasHost(box as never, { resized, paint: () => {} } as never);
    host.destroy();
    loaded();
    await ready;
    await Promise.resolve();
    expect(resized).not.toHaveBeenCalled();
    expect(frame).not.toHaveBeenCalled();
  });
});
