import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getDefaultBiomeSet, getDefaultMatrix } from "@/data/biomes";
import { Biomes } from "./biomes-generator";

beforeEach(() => {
  vi.stubGlobal("options", { map: { biomes: getDefaultBiomeSet() } });
  vi.stubGlobal("pack", { cells: { biome: new Uint8Array(4) } });
});
const addBiome = () => Biomes.add("Fungal forest", "#aa66cc", 20);
afterEach(() => vi.unstubAllGlobals());

// moisture 12 is band 2, temperature 10 is band 10
const biomeAt = (moisture: number, temperature: number) => Biomes.getId(moisture, temperature, 30, false);

it("places land by the matrix of the map, one entry at a time", () => {
  const was = biomeAt(12, 10);
  const neighbour = biomeAt(12, 9);
  const other = options.map.biomes.list.find(biome => biome.i && biome.i !== was && biome.i !== neighbour)!.i;

  Biomes.setMatrix(2, 10, other);

  expect(biomeAt(12, 10)).toBe(other);
  expect(biomeAt(12, 9)).toBe(neighbour);
});

it("refuses a matrix entry that names water, a removed biome or a band that does not exist", () => {
  const custom = addBiome();
  Biomes.remove(custom);

  expect(() => Biomes.setMatrix(2, 10, 0)).toThrow();
  expect(() => Biomes.setMatrix(2, 10, custom)).toThrow();
  expect(() => Biomes.setMatrix(5, 10, 4)).toThrow();
  expect(() => Biomes.setMatrix(2, 26, 4)).toThrow();
  expect(options.map.biomes.matrix).toEqual(getDefaultMatrix());
});

it("gives the land of a removed biome back to the default one", () => {
  const custom = addBiome();
  Biomes.setMatrix(2, 10, custom);

  Biomes.remove(custom);

  expect(biomeAt(12, 10)).toBe(getDefaultMatrix()[2][10]);
});

it("restores the default biomes and matrix, and the cells they cover", () => {
  const cells = { i: [0], h: [30], fl: [0], r: [0], c: [[]], g: [0], biome: new Uint8Array(1) };
  vi.stubGlobal("pack", { cells });
  vi.stubGlobal("grid", { cells: { temp: [10], prec: [8] } }); // 4 is added to the moisture of a land cell
  Biomes.rename(4, "Steppe");
  Biomes.setMatrix(2, 10, addBiome());
  Biomes.define();
  expect(cells.biome[0]).toBe(13);

  Biomes.restore();

  expect(options.map.biomes).toEqual(getDefaultBiomeSet());
  expect(pack.cells.biome[0]).toBe(getDefaultMatrix()[2][10]);
});
