import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getDefaultBiomes, UNCLAIMED_BIOME } from "@/data/biomes";
import { KOPPEN_CODES, type KoppenClass } from "@/data/koppen";
import { Biomes } from "./biomes-generator";
import { Koppen } from "./climate/koppen";

// one grid cell: 10 °C and 800 mm a year, of the class a test names
const place = (koppen: KoppenClass, temp = 10, prec = 8) => {
  vi.stubGlobal("grid", { cells: { temp: [temp], prec: [prec] } });
  vi.spyOn(Koppen, "getGridClass").mockReturnValue(koppen);
};
const addBiome = () => Biomes.add("Fungal forest", "#aa66cc", 20);

beforeEach(() => {
  vi.stubGlobal("options", { map: { biomes: getDefaultBiomes() } });
  vi.stubGlobal("pack", { cells: { biome: new Uint8Array(4) } });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("gives every Köppen class a biome by the default rules", () => {
  for (const code of KOPPEN_CODES) {
    place(code);
    expect(getDefaultBiomes()[Biomes.getId(0, 30)].rules?.flatMap(rule => rule.koppen)).toContain(code);
  }
});

it("gives land the biome of the rule that asks the most, the later one of equals, and water none", () => {
  place("Cfb");
  expect(Biomes.getId(0, 30)).toBe(6);
  expect(Biomes.getId(0, 19)).toBe(0);

  place("Cfb", 10, 20); // 2000 mm
  expect(Biomes.getId(0, 30)).toBe(8); // its class and the rain: two rules against one
  expect(Biomes.getId(0, 21)).toBe(12); // low, wet and not frozen: three

  const custom = addBiome();
  Biomes.setRules(custom, [{ koppen: ["Af"] }, { koppen: ["Cfb"] }]);
  place("Cfb");
  expect(Biomes.getId(0, 30)).toBe(custom);
});

it("leaves land that meets no biome's rules to grassland, and a biome without rules to the brush", () => {
  place("ET");
  Biomes.setRules(10, null);

  expect(options.map.biomes[10]).not.toHaveProperty("rules");
  expect(Biomes.getId(0, 30)).toBe(UNCLAIMED_BIOME);
});

it("keeps only the rules that say something", () => {
  Biomes.setRules(7, [{ koppen: ["Af"], height: [null, null], temp: [20, null] }, {}]);

  expect(options.map.biomes[7].rules).toEqual([{ koppen: ["Af"], temp: [20, null] }]);
});

it("refuses rules for water or a removed biome, an unknown class and an inverted range", () => {
  const custom = addBiome();
  Biomes.remove(custom);

  expect(() => Biomes.setRules(0, [{ koppen: ["Af"] }])).toThrow();
  expect(() => Biomes.setRules(custom, [{ koppen: ["Af"] }])).toThrow();
  expect(() => Biomes.setRules(4, [{ koppen: ["Xx" as KoppenClass] }])).toThrow();
  expect(() => Biomes.setRules(4, [{ temp: [20, 10] }])).toThrow();
  expect(() => Biomes.setRules(4, [{ moisture: [20, 30] } as never])).toThrow();
  expect(options.map.biomes[4]).toEqual(getDefaultBiomes()[4]);
});

it("drops the rules of a removed biome", () => {
  place("ET");
  const custom = addBiome();
  Biomes.setRules(custom, [{ koppen: ["ET"] }]);
  expect(Biomes.getId(0, 30)).toBe(custom);

  Biomes.remove(custom);

  expect(Biomes.getId(0, 30)).toBe(10);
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
