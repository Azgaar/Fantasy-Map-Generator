// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";
import { GenerationPipeline } from "@/model/generation-pipeline";
import { NameBases } from "@/model/society/names/name-bases";
import { Lore } from "@/model/story/lore";
import "@/model/graph/grid-generator";
import { Grid } from "@/model/graph/grid-generator";
import { Options } from "@/model/options/options-model";
import { Pins } from "@/model/options/pins";
import { HeightmapGenerator } from "@/model/physical/heightmap-generator";
import { safeParseJSON } from "@/utils/string-utils";
import { MapUpdate } from "./map-update";

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  window.history.replaceState({}, "", "/");
  options = Options.getDefaultOptions();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

function legacyFile() {
  return readFileSync("tests/fixtures/1.143.1.map", "utf8").split("\r\n");
}

it("converts the pipe settings still written by master 1.151.2", () => {
  const data = legacyFile();
  MapUpdate.updateSettings("1.151.2", data);
  expect(safeParseJSON(data[1])).toBeTruthy();
});

it("drops a setting the current shape no longer has, and keeps the rest of the section", () => {
  // the coastline settings lost profileHarmonics in 1.153.0: parseSections strips what it does not know
  // and fills what is missing from the defaults, so a change like this needs no migration of its own
  const saved = structuredClone(Options.getDefaultOptions().map) as Record<string, unknown>;
  const coastline = { ...Options.getDefaultOptions().map.coastline, maxDepth: 3, profileHarmonics: 8 } as Record<
    string,
    unknown
  >;
  delete coastline.roughnessScale;
  saved.coastline = coastline;

  Options.applyLoaded(saved);

  expect(options.map.coastline.maxDepth).toBe(3);
  expect("profileHarmonics" in options.map.coastline).toBe(false);
  expect(options.map.coastline.roughnessScale).toBe(Options.getDefaultOptions().map.coastline.roughnessScale);
});

it("preserves the grid's legacy requested density", () => {
  const data = legacyFile();
  data[6] = JSON.stringify({ ...JSON.parse(data[6]), cellsDesired: 100000 });
  MapUpdate.updateSettings("1.143.1", data);
  Options.applyLoaded(JSON.parse(data[1]));
  expect(options.map.graph.points).toBe(100000);
});

it("recovers density from spacing when older saves omitted cellsDesired", () => {
  const data = legacyFile();
  MapUpdate.updateSettings("1.143.1", data);
  Options.applyLoaded(JSON.parse(data[1]));
  expect(options.map.graph.points).toBe(10000);
});

it("leaves current JSON settings intact on repeated migration", () => {
  const data = legacyFile();
  MapUpdate.updateSettings("1.151.2", data);
  const migrated = data[1];
  MapUpdate.updateSettings("1.151.2", data);
  expect(data[1]).toBe(migrated);
});

it("preserves legacy burg groups with comma-separated biome filters through a reload", () => {
  const data = readFileSync("tests/fixtures/1.139.4.map", "utf8").split("\r\n");
  MapUpdate.updateSettings("1.139.4", data);
  Options.applyLoaded(JSON.parse(data[1]));
  const groups = structuredClone(options.map.burgs.groups);

  expect(groups).toHaveLength(9);
  expect(groups.find(group => group.name === "caravanserai")?.koppen).toEqual(["Aw", "BWh", "BWk", "BSh"]);
  expect(groups.find(group => group.name === "trading_post")?.koppen).not.toContain("BWh");
  Options.applyLoaded(JSON.parse(JSON.stringify(options.map)));
  expect(options.map.burgs.groups).toEqual(groups);
  expect(console.warn).not.toHaveBeenCalled();
});

it.each(["states", "cultures", "religions"] as const)("normalizes legacy %s filters", key => {
  const data = legacyFile();
  const parts = data[1].split("|");
  const legacy = JSON.parse(parts[19]);
  legacy.burgs.groups = [
    { name: "custom", order: 0, isDefault: true, [key]: "1, 2,3" },
    { name: "empty", order: 1, [key]: "" },
    { name: "array", order: 2, [key]: [4, 5] }
  ];
  parts[19] = JSON.stringify(legacy);
  data[1] = parts.join("|");
  MapUpdate.updateSettings("1.143.1", data);
  Options.applyLoaded(JSON.parse(data[1]));

  expect(options.map.burgs.groups.map(group => group[key])).toEqual([[1, 2, 3], [], [4, 5]]);
});

it("keeps the loaded extent through preparation for the next map", () => {
  const map = Options.getDefaultOptions().map;
  map.graph = { width: 1600, height: 900, points: 20000, sampling: "square", jitter: 0.9 };
  Options.applyLoaded(map);
  Options.setGraphSize();
  Options.randomize();
  expect(options.map.graph).toMatchObject({ width: 1600, height: 900 });
});

it("repairs negative label zoom bounds already saved by legacy migrations", () => {
  const data = legacyFile();
  const parts = data[1].split("|");
  const legacy = JSON.parse(parts[19]);
  legacy.labels.groups.push({ name: "forests", type: "added", zoom: { min: -0.3, max: -0.1 } });
  parts[19] = JSON.stringify(legacy);
  data[1] = parts.join("|");

  MapUpdate.updateSettings("1.143.1", data);
  Options.applyLoaded(JSON.parse(data[1]));
  expect(options.map.labels.groups.find(group => group.name === "forests")?.zoom).toEqual({ min: 0, max: 0 });
  expect(console.warn).not.toHaveBeenCalledWith('Options.applyLoaded: invalid "labels" values replaced with defaults');
});

it("derives a missing coordinate cache from the loaded geography", () => {
  const map = JSON.parse(JSON.stringify(Options.getDefaultOptions().map));
  map.geography.mapSize = 20;
  delete map.geography.coordinates;
  Options.applyLoaded(map);
  expect(options.map.geography.coordinates.latT).toBe(36);
});

it("rejects invalid pin ranges without losing valid pins", () => {
  localStorage.setItem("fmg-locks", JSON.stringify({ prec: -100, points: 99, statesNumber: 8, imaginary: 3 }));
  Options.randomize();
  expect(options.map.climate.precipitation).toBeGreaterThanOrEqual(0);
  expect(options.generation.graph.density).toBe(4);
  expect(options.generation.states.limit).toBe(8);
  expect(Pins.has("imaginary")).toBe(false);
});

it.each([
  ["year", 1000.5],
  ["mapSize", 101],
  ["mapWidth", 0],
  ["distanceScale", -1],
  ["statesNumber", -1]
])("does not persist an invalid %s pin", (key, value) => {
  Pins.set(String(key), value);
  expect(Pins.has(String(key))).toBe(false);
});

it("names the map after its cultures, unless the name is pinned and pins are not ignored", async () => {
  globalThis.pack = { cultures: [{ i: 0, base: "english" }] } as unknown as typeof pack;
  await NameBases.loadUsed();
  Pins.set("mapName", "Pinned World");
  Options.randomize();
  Lore.generate();
  expect(options.map.lore.name).toBe("Pinned World");
  window.history.replaceState({}, "", "?options=default");
  Options.randomize();
  Lore.generate();
  expect(options.map.lore.name).not.toBe("");
  expect(options.map.lore.name).not.toBe("Pinned World");
  expect(Pins.has("mapName")).toBe(true);
});

it("replaces the previous grid when generation asks for a different seed", async () => {
  const previous = Grid.generate("old-seed");
  globalThis.grid = previous;
  options.map.seed = "new-seed";
  Object.assign(HeightmapGenerator, {
    generate: () => {
      throw new Error("stop after grid");
    }
  });
  try {
    await expect(GenerationPipeline.run({})).rejects.toThrow("stop after grid");
    expect(grid).not.toBe(previous);
    expect(grid.points).toEqual(Grid.generate("new-seed").points);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("uses an explicitly selected preview grid and clears its old heights", async () => {
  const preview = Grid.generate("preview");
  preview.cells.h.fill(70);
  const createGrid = vi.spyOn(Grid, "generate");
  Object.assign(HeightmapGenerator, {
    generate: () => {
      throw new Error("stop after grid");
    }
  });
  try {
    await expect(GenerationPipeline.run({ graph: preview })).rejects.toThrow("stop after grid");
    expect(grid).toBe(preview);
    expect(createGrid).not.toHaveBeenCalled();
    expect(grid.cells.h.every(height => height === 0)).toBe(true);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("gives a map saved before the money unit the uncia, and keeps its other units", () => {
  const saved = structuredClone(Options.getDefaultOptions().map) as Record<string, unknown>;
  const units = { ...Options.getDefaultOptions().map.units, distance: { unit: "lg", scale: 2 } } as Record<
    string,
    unknown
  >;
  delete units.money;
  saved.units = units;

  Options.applyLoaded(saved);

  expect(options.map.units.distance.unit).toBe("lg");
  expect(options.map.units.money.unit).toBe("uncia");
});

it("gives an older file the records its version did not write", () => {
  const data = readFileSync("tests/fixtures/1.112.1.map", "utf8").split("\r\n");
  const rivers = data[32];
  expect(data[40]).toBeFalsy(); // no goods before v1.124.0
  MapUpdate.updateRecords("1.112.1", data);
  expect(data[40].split(",")).toHaveLength(data[16].split(",").length);
  expect(new Set(data[40].split(","))).toEqual(new Set(["0"]));
  expect(JSON.parse(data[56])).toEqual([]);
  expect(data[32]).toBe(rivers);
});
