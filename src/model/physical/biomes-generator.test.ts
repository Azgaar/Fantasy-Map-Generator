import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getDefaultBiomes } from "@/data/biomes";
import { KOPPEN_CODES, type KoppenClass } from "@/data/koppen";
import { Biomes } from "./biomes-generator";
import { Koppen } from "./climate/koppen";

// one grid cell: 10 °C and 800 mm a year, of the class a test names
const place = (koppen: KoppenClass, temp = 10, prec = 8) => {
  vi.stubGlobal("grid", { cells: { temp: [temp], prec: [prec] } });
  vi.spyOn(Koppen, "getGridClass").mockReturnValue(koppen);
};
// the biome of a lone cell at a height
const biomeAt = (height: number) => {
  Object.assign(pack.cells, { h: [height], g: [0], c: [[]], f: [0], r: [0] });
  return Biomes.getId(0);
};
const addBiome = () => Biomes.add("Fungal forest", "#aa66cc", 20);

beforeEach(() => {
  vi.stubGlobal("options", { map: { biomes: getDefaultBiomes(), relief: { rules: [] } } });
  vi.stubGlobal("pack", { cells: { biome: new Uint8Array(4) } });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("gives every Köppen class a biome by the default rules", () => {
  for (const code of KOPPEN_CODES) {
    place(code);
    expect(getDefaultBiomes()[biomeAt(30)].rules?.flatMap(rule => rule.koppen)).toContain(code);
  }
});

it("gives land the biome of the rule that asks the most, the later one of equals, and water none", () => {
  place("Cfb");
  expect(biomeAt(30)).toBe(6);
  expect(biomeAt(19)).toBe(0);

  place("Cfb", 10, 20); // 2000 mm
  expect(biomeAt(30)).toBe(8); // its class and the rain: two rules against one
  expect(biomeAt(21)).toBe(12); // low, wet and not frozen: three

  const custom = addBiome();
  Biomes.setRules(custom, [{ koppen: ["Af"] }, { koppen: ["Cfb"] }]);
  place("Cfb");
  expect(biomeAt(30)).toBe(custom);
});

it("leaves land that meets no biome's rules to the first land biome, and a biome without rules to the brush", () => {
  place("ET");
  Biomes.setRules(10, null);

  expect(options.map.biomes[10]).not.toHaveProperty("rules");
  expect(biomeAt(30)).toBe(1);
});

it("keeps only the rules that say something", () => {
  Biomes.setRules(7, [{ koppen: ["Af"], height: [null, null], temp: [20, null] }, {}]);

  expect(options.map.biomes[7].rules).toEqual([{ koppen: ["Af"], temp: [20, null] }]);
});

it("refuses rules for a removed biome, an unknown class and an inverted range", () => {
  const custom = addBiome();
  Biomes.remove(custom);

  expect(() => Biomes.setRules(custom, [{ koppen: ["Af"] }])).toThrow();
  expect(() => Biomes.setRules(4, [{ koppen: ["Xx" as KoppenClass] }])).toThrow();
  expect(() => Biomes.setRules(4, [{ temp: [20, 10] }])).toThrow();
  expect(() => Biomes.setRules(4, [{ moisture: [20, 30] } as never])).toThrow();
  expect(options.map.biomes[4]).toEqual(getDefaultBiomes()[4]);
});

it("gives the cells of a removed biome to the other rules, and leaves the rest as painted", () => {
  place("ET");
  Object.assign(pack.cells, {
    h: [30, 30, 10],
    g: [0, 0, 0],
    c: [[], [], []],
    f: [0, 0, 0],
    r: [0, 0, 0],
    biome: Uint8Array.from([9, 4, 0])
  });
  Biomes.remove(9);
  expect([...pack.cells.biome]).toEqual([10, 4, 0]);

  Biomes.remove(10); // no rule is left for the class: the first land biome
  expect([...pack.cells.biome]).toEqual([1, 4, 0]);
});

it("drops the rules of a removed biome", () => {
  place("ET");
  const custom = addBiome();
  Biomes.setRules(custom, [{ koppen: ["ET"] }]);
  expect(biomeAt(30)).toBe(custom);

  Biomes.remove(custom);

  expect(biomeAt(30)).toBe(10);
});

it("restores the default biomes and rules, and the cells they cover", () => {
  place("ET");
  const cells = { h: [30], g: [0], biome: new Uint8Array(1) };
  vi.stubGlobal("pack", { cells });
  Biomes.rename(4, "Steppe");
  Biomes.setRules(addBiome(), [{ koppen: ["ET"] }]);
  Biomes.define();
  expect(pack.cells.biome[0]).toBe(13);

  Biomes.restore();

  expect(options.map.biomes).toEqual(getDefaultBiomes());
  expect(pack.cells.biome[0]).toBe(10);
});

it("gives water a water biome by its rules, and asks a biome's types", () => {
  place("Af");
  const reef = addBiome();
  Biomes.setTypes(reef, ["water"]);
  Biomes.setRules(reef, [{ height: [15, null] }]);

  expect(biomeAt(18)).toBe(reef);
  expect(biomeAt(5)).toBe(0);
  expect(biomeAt(30)).toBe(5);
  expect(Biomes.is(reef, "water")).toBe(true);
  expect(Biomes.is(5, "forest")).toBe(true);
  expect(() => Biomes.setTypes(reef, ["lava" as never])).toThrow();
});

it("keeps a biome for the water and one for the land", () => {
  expect(() => Biomes.setTypes(0, [])).toThrow();
  expect(() => Biomes.remove(0)).toThrow();
});

it("gives a rule that asks for water the cells that touch any of it", () => {
  place("Cfb");
  const floodplain = addBiome();
  Biomes.setRules(floodplain, [{ koppen: ["Cfb"], water: ["ocean", "river"] }]);
  // land by the ocean, land by a lake, land with a river, dry land, ocean, lake
  const cells = {
    h: [30, 30, 30, 30, 10, 10],
    g: [0, 0, 0, 0, 0, 0],
    c: [[4], [5], [3], [2], [0], [1]],
    f: [1, 1, 1, 1, 2, 3],
    r: [0, 0, 7, 0, 0, 0]
  };
  vi.stubGlobal("pack", { cells, features: [0, { type: "island" }, { type: "ocean" }, { type: "lake" }] });

  Biomes.define();

  expect([...pack.cells.biome]).toEqual([floodplain, 6, floodplain, 6, 0, 0]);
  expect(() => Biomes.setRules(4, [{ water: ["swamp" as never] }])).toThrow();
});
