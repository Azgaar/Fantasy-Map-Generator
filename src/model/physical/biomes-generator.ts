import { mean } from "d3";
import {
  type Biome,
  getDefaultBiomeSet,
  getDefaultBiomes,
  getDefaultMatrix,
  MOISTURE_BANDS,
  TEMPERATURE_BANDS
} from "@/data/biomes";
import { Options } from "@/model/options/options-model";
import { requireColor } from "@/utils/color-utils";
import { rn } from "@/utils/number-utils";
import { requireName } from "@/utils/validation-utils";

export type { Biome } from "@/data/biomes";

class BiomesGenerator {
  private MIN_LAND_HEIGHT = 20;

  getDefault(): Biome[] {
    return getDefaultBiomes();
  }

  /** define the biome of every cell; the set itself is the user's and is filled only when it is empty */
  generate(): void {
    this.define();
  }

  /** Give every land cell the biome the matrix names for its moisture and temperature; painted cells are overwritten */
  define(): void {
    if (!options.map.biomes.list.length) options.map.biomes = getDefaultBiomeSet();

    const { fl: flux, r: riverIds, h: heights, c: neighbors, g: gridReference } = pack.cells;
    const { temp, prec } = grid.cells;
    pack.cells.biome = new Uint8Array(pack.cells.i.length); // biomes array

    const calculateMoisture = (cellId: number) => {
      let moisture = prec[gridReference[cellId]];
      if (riverIds[cellId]) moisture += Math.max(flux[cellId] / 10, 2);

      const moistAround = neighbors[cellId]
        .filter((neibCellId: number) => heights[neibCellId] >= this.MIN_LAND_HEIGHT)
        .map((c: number) => prec[gridReference[c]])
        .concat([moisture]);
      return rn(4 + (mean(moistAround) as number));
    };

    for (let cellId = 0; cellId < heights.length; cellId++) {
      const height = heights[cellId];
      const moisture = height < this.MIN_LAND_HEIGHT ? 0 : calculateMoisture(cellId);
      const temperature = temp[gridReference[cellId]];
      pack.cells.biome[cellId] = this.getId(moisture, temperature, height, Boolean(riverIds[cellId]));
    }
  }

  /** Rename a biome */
  rename(biomeId: number, name: string): void {
    this.living(biomeId).name = requireName(name);
    Options.save();
  }

  /** Set a biome's color */
  recolor(biomeId: number, color: string): void {
    this.living(biomeId).color = requireColor(color);
    Options.save();
  }

  /** Set a biome's habitability, in percent */
  setHabitability(biomeId: number, percent: number): void {
    if (!Number.isFinite(percent) || percent < 0) throw new Error("The habitability must be a non-negative number");
    this.living(biomeId).habitability = percent;
    Options.save();
  }

  /** Set what a biome adds to its people's development, a whole number of points from -50 to 50, negative for harsh lands; takes effect when development is regenerated */
  setDevelopment(biomeId: number, development: number): void {
    if (!Number.isInteger(development) || development < -50 || development > 50)
      throw new Error("The development must be a whole number from -50 to 50");
    this.living(biomeId).development = development;
    Options.save();
  }

  /** Add a custom biome for painting; returns its id. There can be at most 255 biomes */
  add(name: string, color: string, habitability: number): number {
    const biomes = options.map.biomes.list;
    if (biomes.length > 254) throw new Error("There can be at most 255 biomes");
    if (!Number.isFinite(habitability) || habitability < 0)
      throw new Error("The habitability must be a non-negative number");
    const i = biomes.length;
    biomes.push({
      i,
      name: requireName(name),
      color: requireColor(color),
      habitability,
      development: 0,
      iconsDensity: 0,
      icons: {},
      cost: 50
    });
    Options.save();
    return i;
  }

  /** Remove a custom biome that no cell uses; the generated biomes stay */
  remove(biomeId: number): void {
    this.living(biomeId);
    if (biomeId <= 12) throw new Error(`Biome ${biomeId} is a generated biome and cannot be removed`);
    if (pack.cells.biome.includes(biomeId)) throw new Error(`Biome ${biomeId} still has cells; paint them over first`);
    options.map.biomes.list[biomeId].removed = true;

    // the matrix must not place a removed biome: its entries go back to the default
    const { matrix } = options.map.biomes;
    const defaults = getDefaultMatrix();
    matrix.forEach((row, band) => {
      row.forEach((id, column) => {
        if (id === biomeId) row[column] = defaults[band][column];
      });
    });
    Options.save();
  }

  /** Set the biome the matrix gives to a moisture band, 0 dry to 4 wet, and a temperature band, 0 hot to 25 cold; cells follow when biomes are regenerated */
  setMatrix(moistureBand: number, temperatureBand: number, biomeId: number): void {
    if (!Number.isInteger(moistureBand) || moistureBand < 0 || moistureBand >= MOISTURE_BANDS)
      throw new Error(`The moisture band must be a whole number from 0 to ${MOISTURE_BANDS - 1}`);
    if (!Number.isInteger(temperatureBand) || temperatureBand < 0 || temperatureBand >= TEMPERATURE_BANDS)
      throw new Error(`The temperature band must be a whole number from 0 to ${TEMPERATURE_BANDS - 1}`);
    this.living(biomeId);
    if (!biomeId) throw new Error("Biome 0 is the water biome; land cannot take it");
    options.map.biomes.matrix[moistureBand][temperatureBand] = biomeId;
    Options.save();
  }

  /** Put the default matrix back; cells follow when biomes are regenerated */
  restoreMatrix(): void {
    options.map.biomes.matrix = getDefaultMatrix();
    Options.save();
  }

  /** Paint land cells with a biome; a cell's rural population does not follow until population is regenerated */
  setCells(biomeId: number, cellIds: number[]): void {
    this.living(biomeId);
    if (!biomeId) throw new Error("Biome 0 is the water biome; land cannot take it");
    const { cells } = pack;
    if (!Array.isArray(cellIds) || !cellIds.length) throw new Error("Name at least one cell");
    for (const cell of cellIds) {
      if (!Number.isInteger(cell) || cell < 0 || cell >= cells.i.length) throw new Error(`Cell ${cell} does not exist`);
      if (cells.h[cell] < this.MIN_LAND_HEIGHT) throw new Error(`Cell ${cell} is water; biomes are painted on land`);
    }
    for (const cell of cellIds) cells.biome[cell] = biomeId;
  }

  /** Restore the generated biomes: their default names, colors, habitability and matrix, and the cells they cover. Custom biomes are removed */
  restore(): void {
    options.map.biomes = getDefaultBiomeSet();
    Options.save();
    this.define();
  }

  private living(biomeId: number): Biome {
    const biome = options.map.biomes.list[biomeId];
    if (!biome || biome.removed) throw new Error(`Biome ${biomeId} does not exist`);
    return biome;
  }

  getId(moisture: number, temperature: number, height: number, hasRiver: boolean) {
    if (height < 20) return 0; // all water cells: marine biome
    if (temperature < -5) return 11; // too cold: permafrost biome
    if (temperature >= 25 && !hasRiver && moisture < 8) return 1; // too hot and dry: hot desert biome
    if (this.isWetland(moisture, temperature, height)) return 12; // too wet: wetland biome

    const moistureBand = Math.min((moisture / 5) | 0, MOISTURE_BANDS - 1);
    const temperatureBand = Math.min(Math.max(20 - temperature, 0), TEMPERATURE_BANDS - 1);
    return options.map.biomes.matrix[moistureBand][temperatureBand];
  }

  private isWetland(moisture: number, temperature: number, height: number) {
    if (temperature <= -2) return false; // too cold
    if (moisture > 50 && height < 25) return true; // near coast
    if (moisture > 32 && height > 24 && height < 60) return true; // off coast
    return false;
  }
}

export const Biomes = new BiomesGenerator();
