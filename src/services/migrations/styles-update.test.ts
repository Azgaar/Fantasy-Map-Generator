import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { log } from "@/utils/logger";
import "@/model/physical/relief-generator"; // the models own the icon sets that tell references from text
import "@/model/political/burgs-generator";
import "@/model/economy/goods-generator";
import { Icons } from "@/model/icons";
import { Options } from "@/model/options/options-model";
import { Styles } from "@/model/styles/styles";
import { stylesSchema } from "@/model/styles/styles-schema";
import fixture from "./styles-old-default.fixture.json";
import serializerFixture from "./styles-old-serializer.fixture.json";
import { StylesUpdate } from "./styles-update";

// these tests check warnings, which the test setup silences
beforeEach(() => {
  log.enabled.warn = true;
});
afterEach(() => {
  log.enabled.warn = false;
});

test("detects the legacy selector-keyed format", () => {
  expect(StylesUpdate.isLegacyPreset(fixture)).toBe(true);
  expect(StylesUpdate.isLegacyPreset({ labels: {} })).toBe(false);
});

test("isStoreStyles tells the two record shapes apart", () => {
  expect(StylesUpdate.isStoreStyles(Styles.defaults)).toBe(true);
  expect(StylesUpdate.isStoreStyles({ labels: { groups: {} }, burgIcons: {}, anchors: {}, relief: {} })).toBe(false);
  expect(StylesUpdate.isStoreStyles(null)).toBe(false);
});

test("converts the frozen default preset without warnings", () => {
  const warn = vi.spyOn(console, "warn");
  const styles = StylesUpdate.presetFromLegacy(fixture as any);
  expect(warn).not.toHaveBeenCalled();
  expect(styles.relief.options).toEqual({ set: "simple", size: 1, density: 0.4 });
  expect(styles.ocean.groups.oceanLayers.options.outline).toBe("-6,-3,-1");
  expect(styles.ocean.groups.pattern.attrs).toEqual({ href: "./images/pattern1.png", opacity: 0.2 });
  expect(styles.military.options).toEqual({ boxSize: 3, showNames: false, zoomSize: "geometric" });
  expect(styles.coordinates.attrs["font-size"]).toBe("12px");
  expect(styles.states.groups.statesHalo.attrs["stroke-width"]).toBe(10);
  expect(styles.legend.options).toEqual({ columns: 8 });
  expect(styles.labels.groups.capital.attrs["font-family"]).toBe("Almendra SC");
  expect(styles.burgIcons.groups.capital.groups.icons.options.icon).toBe("burgs-atlas-square");
});

test("unknown selector throws by default, skips on request", () => {
  const bad = { "#nope": { opacity: 1 } };
  expect(() => StylesUpdate.presetFromLegacy(bad as any)).toThrow(/unknown legacy selector/);
  const warn = vi.spyOn(console, "warn");
  expect(StylesUpdate.presetFromLegacy(bad as any, { onUnknown: "skip" }).map).toEqual(Styles.defaults.map);
  expect(warn).toHaveBeenCalledOnce();
});

test('the string "null" converts to a real null', () => {
  const styles = StylesUpdate.presetFromLegacy({ "#rivers": { opacity: "null" } } as any, { onUnknown: "skip" });
  expect(styles.rivers.groups.regular.attrs.opacity).toBeNull();
});

test("R5: an attribute absent from the legacy bag keeps the default, not null", () => {
  const styles = StylesUpdate.presetFromLegacy({ "#armies": { "font-size": 6, "box-size": 3 } } as any, {
    onUnknown: "skip"
  });
  expect(styles.military.attrs["stroke-dasharray"]).toBe(Styles.defaults.military.attrs["stroke-dasharray"]);
  expect(styles.military.attrs["stroke-linecap"]).toBe(Styles.defaults.military.attrs["stroke-linecap"]);
});

test("the zoom-derived render values are dropped for their base: #coordinates font-size, #statesHalo stroke-width", () => {
  const styles = StylesUpdate.presetFromLegacy({
    "#coordinates": { "data-size": 14, "font-size": 3.2 },
    "#statesHalo": { "data-width": 8, "stroke-width": 0.5 }
  } as any);
  expect(styles.coordinates.attrs["font-size"]).toBe("14px");
  expect(styles.states.groups.statesHalo.attrs["stroke-width"]).toBe(8);
});

// the legacy base (data-size) is the authority; the plain font-size beside it is the zoom-derived render value
test("a base beside its render value wins: #ruler data-size over font-size", () => {
  const styles = StylesUpdate.presetFromLegacy({ "#ruler": { "data-size": 20, "font-size": 21 } } as any);
  expect(styles.rulers.attrs["font-size"]).toBe("20px");
});

// province labels moved to a labels group, so #provs' text attrs are dead cargo alongside data-size
test("R7: #provs' dead text attrs are dropped, not routed", () => {
  const styles = StylesUpdate.presetFromLegacy({
    "#provs": { "font-size": 10, "data-size": 10, "font-family": "Serif" }
  } as any);
  expect(styles.provinces).toEqual(Styles.defaults.provinces);
  expect(JSON.stringify(styles.provinces)).not.toMatch(/data-size|font-/);
});

// Pins the full custom-preset dialect: one bag per selector collectStyleData
// (the pre-v1.150 style-presets.js) could ever write, so every attribute the legacy
// serializer could produce has a store home or a deliberate, tested drop.
test("R9: the legacy serializer's full attribute dialect converts with no unrouted keys", () => {
  const warn = vi.spyOn(console, "warn");
  warn.mockClear();
  expect(() => StylesUpdate.presetFromLegacy(serializerFixture as any)).not.toThrow();
  expect(
    warn,
    "every attribute collectStyleData could write must route to a store field, not fall through with a warning"
  ).not.toHaveBeenCalled();
});

test("numeric-looking string options coerce back to strings, not schema-rejected numbers", () => {
  const styles = StylesUpdate.presetFromLegacy({ "#markets": { "data-icon": 8 } }, { onUnknown: "skip" });
  expect(styles.markets.options.icon).toBe("glyph-38"); // the text "8" as a glyph
});

test("legacy numeric stroke-dasharray values migrate to strings", () => {
  const styles = StylesUpdate.presetFromLegacy({ "#gridOverlay": { "stroke-dasharray": 5 } } as any);

  expect(styles.grid.attrs["stroke-dasharray"]).toBe("5");
});

test("labelGroupFromLegacy treats a zoom-faded opacity 0 as visible", () => {
  const group = StylesUpdate.labelGroupFromLegacy({ opacity: 0 });
  expect(group.attrs.opacity).toBe(1);
  expect(StylesUpdate.labelGroupFromLegacy({ opacity: 0.5 }).attrs.opacity).toBe(0.5);
  expect(StylesUpdate.labelGroupFromLegacy({ opacity: null }).attrs.opacity).toBeNull();
});

test("labelGroupFromLegacy keeps font-size when data-size is absent", () => {
  const group = StylesUpdate.labelGroupFromLegacy({ "font-size": "6%" });
  expect(group.attrs["font-size"]).toBe("6%");
});

test("labelGroupFromLegacy prefers a numeric data-size over font-size, stringified", () => {
  const group = StylesUpdate.labelGroupFromLegacy({ "data-size": 10, "font-size": 8.3 });
  expect(group.attrs["font-size"]).toBe("10");
});

test("labelGroupFromLegacy keeps font-weight", () => {
  expect(StylesUpdate.labelGroupFromLegacy({ "font-weight": "600" }).attrs["font-weight"]).toBe(600);
  expect(StylesUpdate.labelGroupFromLegacy({ "font-weight": "950" }).attrs["font-weight"]).toBe(950);
  expect(StylesUpdate.labelGroupFromLegacy({}).attrs["font-weight"]).toBeNull();
});

// pre-1.140 zoom auto-visibility hid a burg tier with an inline display: none, and a map saved while
// zoomed out carries it in the group's style attribute; harvested verbatim it hides the tier forever
test("labelGroupFromLegacy drops the zoom auto-visibility display from the style", () => {
  const legacy = { style: "text-shadow: white 0px 0px 4px; display: none;", "data-dx": 0, "data-dy": -0.4 };
  expect(StylesUpdate.labelGroupFromLegacy(legacy).attrs.style).toBe(
    "text-shadow: white 0px 0px 4px; transform: translate(0em, -0.4em)"
  );
  expect(StylesUpdate.labelGroupFromLegacy({ style: "display: none;" }).attrs.style).toBeNull();
  expect(StylesUpdate.labelGroupFromLegacy({ style: "text-shadow: white 0px 0px 4px" }).attrs.style).toBe(
    "text-shadow: white 0px 0px 4px"
  );
});

const presetDir = path.join(__dirname, "../../../public/styles");

test("every shipped preset parses as the new format with zero warnings", () => {
  const files = fs
    .readdirSync(presetDir)
    .filter(f => f.endsWith(".json"))
    .map(f => path.join(presetDir, f));
  files.push(path.join(__dirname, "../../model/styles/default-styles.json"));
  const warn = vi.spyOn(console, "warn");
  warn.mockClear();
  for (const file of files) {
    const json = JSON.parse(fs.readFileSync(file, "utf8"));
    expect(StylesUpdate.isLegacyPreset(json), file).toBe(false);
    Styles.parse(json);
  }
  expect(warn).not.toHaveBeenCalled();
});

test("save.ts's master-compat shim: a top-level anchors:{} still parses clean", () => {
  const warn = vi.spyOn(console, "warn");
  const record = JSON.parse(JSON.stringify({ ...Styles.defaults, anchors: {} }));
  const parsed = Styles.parse(record);
  expect(parsed).toEqual(Styles.defaults);
  expect(warn).not.toHaveBeenCalled();
});

test("burg group size reads the pre-1.9x size attr when font-size is absent", () => {
  expect(StylesUpdate.burgGroupFromLegacy({ size: "0.8" }).options.size).toBe(0.8);
  expect(StylesUpdate.burgGroupFromLegacy({ "font-size": "2", size: "0.8" }).options.size).toBe(2);
  expect(StylesUpdate.burgGroupFromLegacy({}).options.size).toBe(1);
});

test("presetBagFor reads a legacy '#'-keyed preset bag directly", () => {
  expect(StylesUpdate.presetBagFor({ "#rivers": { opacity: 0.5 } }, "#rivers")).toEqual({ opacity: 0.5 });
});

test("presetBagFor resolves a store-format preset through the selector route table", () => {
  const preset = { map: {}, rivers: { groups: { regular: { attrs: { opacity: 0.7, filter: null } } } } };
  expect(StylesUpdate.presetBagFor(preset, "#rivers")).toEqual({ opacity: 0.7, filter: null });
});

test("presetBagFor tries selectors in order and returns undefined when none resolve", () => {
  const preset = { map: {}, routes: { groups: { roads: { attrs: { opacity: 0.9 } } } } };
  expect(StylesUpdate.presetBagFor(preset, "#roads", "#routes > #roads")).toEqual({ opacity: 0.9 });
  expect(StylesUpdate.presetBagFor(preset, "#nonexistent")).toBeUndefined();
});

test("normalizeStyles folds the pre-1.154 fixed children under their element's groups", () => {
  const record: any = {
    states: { statesBody: { attrs: { opacity: 1 } }, statesHalo: { attrs: { opacity: 0.4 } } },
    ocean: { options: { bands: {} }, base: { attrs: { fill: "#000" } } },
    legend: { attrs: {}, box: { attrs: { fill: "#fff" } } },
    scaleBar: { attrs: {}, back: { attrs: {} } }
  };

  StylesUpdate.normalizeStyles(record);

  expect(record.states).toEqual({
    groups: { statesBody: { attrs: { opacity: 1 } }, statesHalo: { attrs: { opacity: 0.4 } } }
  });
  expect(record.ocean.groups.base).toEqual({ attrs: { fill: "#000" } });
  expect(record.ocean.options).toEqual({ bands: {} });
  expect(record.legend.groups.box).toEqual({ attrs: { fill: "#fff" } });
  expect(record.scaleBar.groups.back).toEqual({ attrs: {} });
});

test("normalizeStyles converts legacy CSS colors to hex", () => {
  const record: any = {
    landmass: { attrs: { fill: "rgb(18, 52, 86)", stroke: "rgba(0, 0, 0, 0.5)", filter: "url(#dropShadow05)" } },
    ocean: { groups: { base: { attrs: { fill: "#466eab" } } }, options: { color: "rgb(1, 2, 3)" } }
  };

  StylesUpdate.normalizeStyles(record);

  expect(record.landmass.attrs).toEqual({
    fill: "#123456",
    stroke: "#00000080",
    filter: "url(#dropShadow05)"
  });
  expect(record.ocean.groups.base.attrs.fill).toBe("#466eab");
  expect(record.ocean.options.color).toBe("#010203");
});

test("normalizeStyles moves the pre-1.157 rivers style into the default group, beside the stock groups", () => {
  const record: any = { rivers: { attrs: { opacity: 0.8, fill: "#123456", filter: null } } };

  StylesUpdate.normalizeStyles(record);

  expect(record.rivers.attrs).toBeUndefined();
  expect(Object.keys(record.rivers.groups)).toEqual(Object.keys(Styles.defaults.rivers.groups));
  expect(record.rivers.groups.regular.attrs).toEqual({
    ...Styles.defaults.rivers.groups.regular.attrs,
    opacity: 0.8,
    fill: "#123456"
  });
  expect(record.rivers.groups.lava).toEqual(Styles.defaults.rivers.groups.lava);
});

test("normalizeStyles merges the two burg records into one entry per group", () => {
  const record: any = {
    burgIcons: {
      burgIcons: { groups: { capital: { attrs: { fill: "#fff" }, options: { size: 2 } } } },
      anchors: { groups: { capital: { attrs: { fill: "#000" }, options: { size: 1.9 } }, port: { attrs: {} } } }
    }
  };

  StylesUpdate.normalizeStyles(record);

  expect(record.burgIcons.groups.capital).toEqual({
    groups: {
      icons: { attrs: { fill: "#fff" }, options: { size: 2 } },
      anchors: { attrs: { fill: "#000" }, options: { size: 1.9 } }
    }
  });
  expect(record.burgIcons.groups.port.groups.icons).toBeUndefined();
  expect(record.burgIcons.groups.port.groups.anchors).toEqual({ attrs: {} });
  expect(record.burgIcons.burgIcons).toBeUndefined();
  expect(record.burgIcons.anchors).toBeUndefined();
});

test("normalizeStyles leaves a record already in the current shape alone", () => {
  const record: any = {
    states: { groups: { statesBody: { attrs: {} } } },
    burgIcons: { groups: { capital: { groups: { icons: { attrs: {} }, anchors: { attrs: {} } } } } }
  };
  const before = structuredClone(record);

  StylesUpdate.normalizeStyles(record);

  expect(record).toEqual(before);
});

test("older icon slot values become references: `#id` loses its `#`, any other text becomes a glyph", () => {
  expect(StylesUpdate.legacyIconReference("#burgs-atlas-circle")).toBe("burgs-atlas-circle");
  expect(StylesUpdate.legacyIconReference("custom-goods-ab12")).toBe("custom-goods-ab12");
  expect(StylesUpdate.legacyIconReference("hq-2")).toBe("glyph-68-71-2d-32"); // looks like an id, but is text
  expect(StylesUpdate.legacyIconReference(" XIV ")).toBe("glyph-58-49-56");
  expect(StylesUpdate.legacyIconReference("#️⃣")).toBe("glyph-23-fe0f-20e3"); // the keycap emoji starts with a `#`
  expect(StylesUpdate.legacyIconReference("")).toBe("");
  expect(StylesUpdate.legacyIconReference("goods-wood")).toBe("goods-wood");
  expect(StylesUpdate.legacyIconReference("goods-no-such-file")).toBe(Icons.glyph("goods-no-such-file")); // no set draws it
  expect(StylesUpdate.legacyIconReference("glyph-2694")).toBe("glyph-2694");
});

test("older icon slots become references, one custom icon per distinct image", () => {
  vi.stubGlobal("options", { map: { customIcons: [] } });
  Object.assign(Options, { save: vi.fn(), iconsChanged: vi.fn() });
  const slots = [{ icon: "https://a.b/c.png" }, { icon: "⚔️" }, { icon: "https://a.b/c.png" }, {}];
  StylesUpdate.adoptLegacyIconSlots(slots);
  expect(options.map.customIcons).toHaveLength(1);
  expect(slots.map(slot => slot.icon)).toEqual([
    options.map.customIcons[0].id,
    "glyph-2694-fe0f",
    slots[0].icon,
    undefined
  ]);
  vi.unstubAllGlobals();
});

describe("normalizeStyles", () => {
  test('"" and "inherit" become null where they meant "not set", other strings are trimmed', () => {
    const doc = structuredClone(Styles.defaults) as any;
    doc.biomes.attrs.filter = "";
    doc.cells.attrs.mask = " url(#land) ";
    doc.zones.attrs["stroke-linecap"] = "inherit";
    doc.zones.attrs["stroke-dasharray"] = "";
    doc.scaleBar.options.label = "";
    doc.vignette.options.filter = "blur(30px) ";
    const normalized = StylesUpdate.normalizeStyles(doc);
    expect(normalized).toBe(doc);
    expect(doc.biomes.attrs.filter).toBeNull();
    expect(doc.cells.attrs.mask).toBe("url(#land)");
    expect(doc.zones.attrs["stroke-linecap"]).toBeNull();
    expect(doc.zones.attrs["stroke-dasharray"]).toBeNull();
    expect(doc.scaleBar.options.label).toBe("");
    expect(doc.vignette.options.filter).toBe("blur(30px)");
    expect(stylesSchema.safeParse(doc).success).toBe(true);
  });

  test("a font size keeps its number and takes the unit its element pins", () => {
    const doc = structuredClone(Styles.defaults) as any;
    doc.labels.groups.capital.attrs["font-size"] = "6px"; // 6px of the 100px layer is 6%
    doc.labels.groups.city.attrs["font-size"] = "5";
    doc.labels.groups.town.attrs["font-size"] = " 4.5% ";
    doc.temperature.attrs["font-size"] = "8%";
    doc.scaleBar.attrs["font-size"] = 10; // a pre-v1.154 number
    StylesUpdate.normalizeStyles(doc);
    expect(doc.labels.groups.capital.attrs["font-size"]).toBe("6%");
    expect(doc.labels.groups.city.attrs["font-size"]).toBe("5%");
    expect(doc.labels.groups.town.attrs["font-size"]).toBe("4.5%");
    expect(doc.temperature.attrs["font-size"]).toBe("8px");
    expect(doc.scaleBar.attrs["font-size"]).toBe("10px");
    expect(stylesSchema.safeParse(doc).success).toBe(true);
  });

  test("the compass rose stays where the transform of an old preset had it", () => {
    const transform = "translate(300 200.5) scale(.4)";
    const doc = structuredClone(Styles.defaults) as any;
    delete doc.compass.options;
    doc.compass.groups.compassRose = { attrs: { transform } };
    for (const preset of [doc, { "#compass > use": { transform } }]) {
      const { compass } = StylesUpdate.readPreset(preset)!;
      expect(compass.options).toEqual({ corner: "top-left", x: 300, y: 200.5, size: 0.4 });
      expect(compass.groups).toEqual(Styles.defaults.compass.groups);
    }
  });

  test("a pre-v1.154 record folds its mirrored fields into the attrs", () => {
    const doc = structuredClone(Styles.defaults) as any;
    doc.map = { attrs: { filter: null }, options: { dataFilter: "sepia" } };
    doc.ocean.options = { pattern: "./images/waves.png", patternOpacity: 0.4, bands: doc.ocean.options.bands };
    delete doc.ocean.groups.pattern;
    doc.states.groups.statesHalo = { attrs: { opacity: 0.4, filter: null }, options: { width: 12 } };
    doc.military.options = { fontSize: 8, boxSize: 4 };
    doc.labels.attrs = { "font-size": "100px" };
    doc.coordinates.options = { fontSize: 14 };
    doc.rulers.options = { fontSize: 24 };
    doc.legend.options = { fontSize: 11, x: 50, y: 60, columns: 5 };
    doc.temperature.attrs = { ...doc.temperature.attrs, opacity: 0.7 };
    doc.markets.options = { size: 3, fontSize: 6, icon: "x" };
    doc.markers.options = { rescale: 1 };
    doc.coastline.groups.sea_island.options = { autoFilter: 1 };
    doc.compass.attrs["shape-rendering"] = "optimizespeed";
    doc.heightmap.groups.landHeights.options.render = true;
    StylesUpdate.normalizeStyles(doc);
    expect(doc.map).toEqual({ attrs: { filter: "url(#filter-sepia)" } });
    expect(doc.ocean.groups.pattern).toEqual({ attrs: { href: "./images/waves.png", opacity: 0.4 } });
    expect(doc.ocean.options).toEqual({ bands: Styles.defaults.ocean.options.bands });
    expect(doc.states.groups.statesHalo).toEqual({ attrs: { opacity: 0.4, filter: null, "stroke-width": 12 } });
    expect(doc.military.attrs["font-size"]).toBeUndefined();
    expect(doc.military.options).toEqual({ boxSize: 4 });
    expect(doc.labels.attrs).toBeUndefined();
    expect(doc.coordinates.attrs["font-size"]).toBe("14px");
    expect(doc.coordinates.options).toBeUndefined();
    expect(doc.rulers.attrs["font-size"]).toBe("24px");
    expect(doc.legend.attrs["font-size"]).toBe("11px");
    expect(doc.legend.options).toEqual({ columns: 5 });
    expect(doc.temperature.attrs.opacity).toBeUndefined();
    expect(doc.temperature.attrs["stroke-opacity"]).toBe(0.7);
    expect(doc.markets.options).toEqual({ size: 3, iconSize: 6, icon: "glyph-78" });
    expect(doc.markers.options).toEqual({});
    expect(doc.coastline.groups.sea_island.options).toBeUndefined();
    expect(doc.compass.attrs["shape-rendering"]).toBeUndefined();
    expect(doc.heightmap.groups.landHeights.options.render).toBeUndefined();
    expect(stylesSchema.safeParse(doc).success).toBe(true);
  });
});
