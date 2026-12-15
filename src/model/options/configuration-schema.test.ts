import { describe, expect, expectTypeOf, it, vi } from "vitest";
import type { LabelGroup } from "@/model/annotations/labels-generator";
import type { CoastlineSettings } from "@/model/physical/coastline-generator";
import type { Transport } from "@/model/story/journeys/transports-generator";
import type { BurgGroup } from "@/types/burg-groups";
import type { MilitaryUnit } from "@/types/military";
import { parseSections } from "@/utils/schema-utils";
import { Options } from "./options-model";
import { type MapData, mapSchema, type OptionsData, optionsSchema } from "./options-schema";

// The schema is the shape; the default factory is the values. These keep the two in step,
// and keep both in step with the domain types the rest of the app is written against.

const defaults = (): MapData => Options.getDefaultOptions().map;

describe("options schema", () => {
  it("validates its own defaults", () => {
    expect(() => optionsSchema.parse(Options.getDefaultOptions())).not.toThrow();
  });

  it("round-trips a parsed default map unchanged", () => {
    expect(mapSchema.parse(structuredClone(defaults()))).toEqual(defaults());
  });

  // a set the model leaves empty is a map whose entities resolve none of the names they point at
  it("starts the definition sets from the modules that own them", () => {
    const map = defaults();
    expect(map.military.units.length).toBeGreaterThan(0);
    expect(map.transports.length).toBeGreaterThan(0);
    expect(map.eras.length).toBeGreaterThan(0);
    expect(map.burgs.groups.length).toBeGreaterThan(0);
    expect(map.labels.groups.length).toBeGreaterThan(0);
  });
});

// A schema that only describes the shape lets a value through that nothing can act on: the app
// then fails where the value is used, far from the boundary that should have caught it
describe("the schema describes the value, not merely its type", () => {
  const repair = (section: string, value: unknown): OptionsData => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const stored = { ...structuredClone(Options.getDefaultOptions()), [section]: value };
    return parseSections<OptionsData>(optionsSchema, Options.getDefaultOptions(), stored, "test");
  };

  it("repairs a density step the cell-count table has no entry for", () => {
    const generation = { ...Options.getDefaultOptions().generation, graph: { width: 800, height: 600, density: 99 } };
    const parsed = repair("generation", generation);

    expect(parsed.generation.graph.density).toBe(Options.getDefaultOptions().generation.graph.density);
    expect(parsed.generation.graph.width).toBe(800); // the step alone was wrong
  });

  it("repairs an extent nothing could be generated on", () => {
    const generation = { ...Options.getDefaultOptions().generation, graph: { width: 0, height: -5, density: 4 } };
    const parsed = repair("generation", generation);

    expect(parsed.generation.graph).toEqual(Options.getDefaultOptions().generation.graph);
  });

  it("repairs a value outside a closed vocabulary", () => {
    const { performance } = Options.getDefaultOptions().app;
    const app = {
      ...Options.getDefaultOptions().app,
      performance: { ...performance, shapeRendering: "whatever the last version called it" }
    };
    expect(repair("app", app).app.performance.shapeRendering).toBe(performance.shapeRendering);
  });

  it("repairs culture-set ids the generator does not know", () => {
    const defaults = Options.getDefaultOptions();
    const generation = {
      ...defaults.generation,
      cultures: { ...defaults.generation.cultures, set: "missing-culture-set" }
    };
    const map = { ...defaults.map, cultures: { set: "missing-culture-set" } };

    expect(repair("generation", generation).generation.cultures.set).toBe(defaults.generation.cultures.set);
    expect(repair("map", map).map.cultures.set).toBe(defaults.map.cultures.set);
  });

  it("repairs a zoom extent whose ends are the wrong way round", () => {
    const app = { ...Options.getDefaultOptions().app, zoomExtent: { min: 30, max: 2 } };
    expect(repair("app", app).app.zoomExtent).toEqual(Options.getDefaultOptions().app.zoomExtent);
  });

  it("repairs a wind direction that is not one", () => {
    const map = defaults();
    map.climate = { ...map.climate, winds: [{ latitude: 45, direction: 400 }] };

    expect(repair("map", map).map.climate.winds).toEqual(defaults().climate.winds);
  });

  it("keeps a broken biome in its place, and drops a matrix that names a removed one", () => {
    const map = defaults();
    const custom = { ...map.biomes.list[4], i: 13, name: "Fungal forest", removed: true };
    map.biomes.list = [...map.biomes.list.slice(0, 5), "broken" as never, ...map.biomes.list.slice(6), custom];
    map.biomes.matrix[2][10] = 13;

    const { biomes } = repair("map", map).map;
    expect(biomes.list).toHaveLength(14); // ids are indexes: none may shift
    expect(biomes.list[5].removed).toBe(true);
    expect(biomes.list[6]).toEqual(defaults().biomes.list[6]);
    expect(biomes.matrix).toEqual(defaults().biomes.matrix);
  });

  it("recovers a map whose climate section is corrupt without losing the rest", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const file = { ...defaults(), seed: "12345", climate: "corrupt" };
    const parsed = parseSections<MapData>(mapSchema, defaults(), file, "test");

    expect(parsed.seed).toBe("12345");
    expect(parsed.climate).toEqual(defaults().climate);
  });

  it("leaves a field absent from an older file at its default", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const file: Record<string, unknown> = defaults();
    delete file.coastline;

    const parsed = parseSections<MapData>(mapSchema, defaults(), file, "test");
    expect(parsed.coastline).toEqual(defaults().coastline);
  });
});

describe("schema types match the domain types", () => {
  it("military units", () => {
    expectTypeOf<MapData["military"]["units"][number]>().toEqualTypeOf<MilitaryUnit>();
  });

  // these two are deliberately wider in the schema than in the domain (a label group may name a
  // layer the registry no longer has, a transport domain is validated by the enum alone), so the
  // guard runs in the direction that matters: whatever the app produces must validate
  it("transports", () => {
    expectTypeOf<Transport>().toMatchTypeOf<MapData["transports"][number]>();
  });

  it("burg groups", () => {
    expectTypeOf<MapData["burgs"]["groups"][number]>().toEqualTypeOf<BurgGroup>();
  });

  it("label groups", () => {
    expectTypeOf<LabelGroup>().toMatchTypeOf<MapData["labels"]["groups"][number]>();
  });

  it("coastline settings", () => {
    expectTypeOf<MapData["coastline"]>().toEqualTypeOf<CoastlineSettings>();
  });
});
