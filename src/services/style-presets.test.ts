// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { log } from "@/utils/logger";
import "@/model/physical/relief-generator"; // the models own the icon sets that tell references from text
import "@/model/political/burgs-generator";
import "@/model/economy/goods-generator";
import "@/model/options/options-model";
import { Styles } from "@/model/styles/styles";
import { CUSTOM_PREFIX, StylePresetsService } from "./style-presets";

const fetchMock = vi.fn();

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("fetch", fetchMock);
  log.enabled.error = true;
  fetchMock.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  log.enabled.error = false;
});

describe("old contour spacing", () => {
  const stored = (extra: object) =>
    JSON.stringify({
      ...Styles.defaults,
      ...extra,
      heightmap: {
        ...Styles.defaults.heightmap,
        groups: {
          ...Styles.defaults.heightmap.groups,
          landHeights: {
            ...Styles.defaults.heightmap.groups.landHeights,
            options: {
              ...Styles.defaults.heightmap.groups.landHeights.options,
              contours: { mode: "overlay", interval: 10 }
            }
          }
        }
      }
    });
  const interval = (styles: any) => styles.heightmap.groups.landHeights.options.contours.interval;

  test("a preset without river groups spaces contours in height units", async () => {
    localStorage.setItem(`${CUSTOM_PREFIX}old`, stored({ rivers: { attrs: { fill: "#5d97bb" } } }));
    expect(interval((await StylePresetsService.load(`${CUSTOM_PREFIX}old`)).styles)).toBeGreaterThan(20);
  });

  test("a current preset keeps a spacing of 10", async () => {
    localStorage.setItem(`${CUSTOM_PREFIX}new`, stored({}));
    expect(interval((await StylePresetsService.load(`${CUSTOM_PREFIX}new`)).styles)).toBe(10);
  });
});

describe("StylePresets.load", () => {
  test("the default preset comes from the bundle, not the network", async () => {
    const loaded = await StylePresetsService.load("default");
    expect(loaded).toEqual({ name: "default", styles: Styles.defaults });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("a system preset is fetched by name", async () => {
    const preset = { map: {} };
    fetchMock.mockResolvedValue({ ok: true, json: async () => preset });
    expect(await StylePresetsService.load("ink")).toEqual({ name: "ink", styles: preset });
    expect(fetchMock.mock.calls[0][0]).toMatch(/^\.\/styles\/ink\.json\?v=/);
  });

  test("a failed fetch falls back to the default with one console.error and the error message", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockRejectedValue(new Error("offline"));
    expect(await StylePresetsService.load("ink")).toEqual({
      name: "default",
      styles: Styles.defaults,
      error: "Cannot fetch style preset ink"
    });
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });

  test("a preset the server refuses resolves to the default with an error", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockResolvedValue({ ok: false, status: 404, json: async () => ({}) });
    expect(await StylePresetsService.load("ink")).toEqual({
      name: "default",
      styles: Styles.defaults,
      error: "Cannot fetch style preset ink"
    });
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });

  test("a custom preset is read from localStorage and normalized", async () => {
    const name = `${CUSTOM_PREFIX}mine`;
    const doc = structuredClone(Styles.defaults) as any;
    doc.biomes.attrs.filter = "";
    StylePresetsService.saveCustom(name, JSON.stringify(doc));
    const loaded = await StylePresetsService.load(name);
    expect(loaded.name).toBe(name);
    expect((loaded.styles as any).biomes.attrs.filter).toBeNull();
  });

  test("a missing or broken custom preset resolves to the default", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await StylePresetsService.load(`${CUSTOM_PREFIX}gone`)).toEqual({
      name: "default",
      styles: Styles.defaults,
      error: `Custom style ${CUSTOM_PREFIX}gone is not found in localStorage`
    });
    StylePresetsService.saveCustom(`${CUSTOM_PREFIX}broken`, "{not json");
    expect(await StylePresetsService.load(`${CUSTOM_PREFIX}broken`)).toEqual({
      name: "default",
      styles: Styles.defaults,
      error: `Custom style ${CUSTOM_PREFIX}broken stored in localStorage is not valid`
    });
    expect(error).toHaveBeenCalledTimes(2);
    error.mockRestore();
  });
});

describe("StylePresets.apply", () => {
  test("a new style keeps the title the user gave the frame", () => {
    vi.stubGlobal("pack", {});
    styles.frame.groups.title.options.text = "The Known World";
    const night = structuredClone(Styles.defaults);
    Object.assign(night.frame.groups.title.options, { text: "Night", shape: "round" });
    StylePresetsService.apply(night);
    expect(styles.frame.groups.title.options).toMatchObject({ text: "The Known World", shape: "round" });
  });

  test("a new style places the compass rose, but not one the user has moved", () => {
    vi.stubGlobal("pack", {});
    const place = () => styles.compass.groups.compassRose.attrs.transform;
    const getStyle = (transform: string) => {
      const style = structuredClone(Styles.defaults) as typeof styles;
      style.compass.groups.compassRose.attrs.transform = transform;
      return style;
    };
    StylePresetsService.apply(getStyle("translate(80 80) scale(0.25)"));
    StylePresetsService.apply(getStyle("translate(90 90) scale(0.3)"));
    expect(place()).toBe("translate(90 90) scale(0.3)");
    styles.compass.groups.compassRose.attrs.transform = "translate(400 200) scale(0.5)";
    for (let change = 0; change < 2; change++) {
      StylePresetsService.apply(getStyle("translate(80 80) scale(0.25)"));
      expect(place()).toBe("translate(400 200) scale(0.5)");
    }
  });
});

describe("custom presets", () => {
  test("save, list, display and remove", () => {
    const name = `${CUSTOM_PREFIX}mine`;
    StylePresetsService.saveCustom(name, "{}");
    localStorage.setItem("fmgStyle_old", "{}"); // the pre-1.154 prefix
    localStorage.setItem("unrelated", "1");
    expect(StylePresetsService.listCustom().sort()).toEqual([name, "fmgStyle_old"]);
    expect(StylePresetsService.displayName(name)).toBe("mine [custom]");
    expect(StylePresetsService.displayName("fmgStyle_old")).toBe("old [custom]");
    expect(StylePresetsService.displayName("ink")).toBe("Ink");
    StylePresetsService.removeCustom(name);
    expect(StylePresetsService.listCustom()).toEqual(["fmgStyle_old"]);
  });
});
