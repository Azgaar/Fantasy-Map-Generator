import { type Biome, type BiomeRule, getDefaultBiomes, UNCLAIMED_BIOME } from "@/data/biomes";
import { KOPPEN_CODES, type KoppenClass } from "@/data/koppen";
import { Options } from "@/model/options/options-model";
import { Koppen } from "@/model/physical/climate/koppen";
import { requireColor } from "@/utils/color-utils";
import { requireName } from "@/utils/validation-utils";

export type { Biome, BiomeRule } from "@/data/biomes";

const RANGES = ["height", "temp", "prec"] as const;

class BiomesGenerator {
  private MIN_LAND_HEIGHT = 20;

  getDefault(): Biome[] {
    return getDefaultBiomes();
  }

  /** define the biome of every cell; the set itself is the user's and is filled only when it is empty */
  generate(): void {
    this.define();
  }

  /** Give every cell the biome whose rules it meets; painted cells are overwritten */
  define(): void {
    if (!options.map.biomes.length) options.map.biomes = getDefaultBiomes();

    const { h: heights, g: gridReference } = pack.cells;
    pack.cells.biome = Uint8Array.from(heights, (height, cellId) => this.getId(gridReference[cellId], height));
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

  /** Add a custom biome; returns its id. It is painted, or generated once it is given rules. There can be at most 255 biomes */
  add(name: string, color: string, habitability: number): number {
    const biomes = options.map.biomes;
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
    const biome = options.map.biomes[biomeId];
    biome.removed = true;
    delete biome.rules;
    Options.save();
  }

  /** Set the land a biome is given when biomes are generated: a list of rules, or null for a biome that is only painted. A rule holds when all it names holds: `koppen`, Köppen codes such as "Csa"; `height`, 20 to 100; `temp`, °C of the year; `prec`, mm a year; each of the three a `[min, max]` with null for an open bound. Land takes the biome of the rule that names the most, the later one of equals. Cells follow when biomes are regenerated */
  setRules(biomeId: number, rules: BiomeRule[] | null): void {
    const biome = this.living(biomeId);
    if (!biomeId) throw new Error("Biome 0 is the water biome; land cannot take it");
    if (rules !== null && !Array.isArray(rules)) throw new Error("Rules are a list: [{ koppen, prec }, …]");

    const kept = (rules ?? []).map(rule => this.readRule(rule)).filter(rule => Object.keys(rule).length);
    if (kept.length) biome.rules = kept;
    else delete biome.rules;
    Options.save();
  }

  /** Put the default rules of the generated biomes back; custom biomes lose theirs. Cells follow when biomes are regenerated */
  restoreRules(): void {
    const defaults = getDefaultBiomes();
    for (const biome of options.map.biomes) {
      const rules = defaults[biome.i]?.rules;
      if (rules) biome.rules = rules;
      else delete biome.rules;
    }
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

  /** Restore the generated biomes: their default names, colors, habitability and rules, and the cells they cover. Custom biomes are removed */
  restore(): void {
    options.map.biomes = getDefaultBiomes();
    Options.save();
    this.define();
  }

  private living(biomeId: number): Biome {
    const biome = options.map.biomes[biomeId];
    if (!biome || biome.removed) throw new Error(`Biome ${biomeId} does not exist`);
    return biome;
  }

  /** the biome of a grid cell at a height: the one whose rule names the most of those the cell meets, the later of equals; water is marine */
  getId(gridCell: number, height: number): number {
    if (height < this.MIN_LAND_HEIGHT) return 0;
    const values = { height, temp: grid.cells.temp[gridCell], prec: grid.cells.prec[gridCell] * 100 };
    let koppen: KoppenClass | undefined;
    const meets = (rule: BiomeRule) => {
      for (const name of RANGES) {
        const range = rule[name];
        if (range && (values[name] < (range[0] ?? -Infinity) || values[name] > (range[1] ?? Infinity))) return false;
      }
      if (!rule.koppen) return true;
      koppen ??= Koppen.getGridClass(gridCell); // told only when a rule asks
      return rule.koppen.includes(koppen);
    };

    let id = UNCLAIMED_BIOME;
    let most = 0;
    for (const { i, rules, removed } of options.map.biomes) {
      if (!rules || removed) continue;
      for (const rule of rules) {
        const count = Object.keys(rule).length;
        if (count < most || !meets(rule)) continue;
        id = i;
        most = count;
      }
    }
    return id;
  }

  /** a rule with only what says something */
  private readRule(rule: BiomeRule): BiomeRule {
    const unknownKey = Object.keys(rule).find(
      key => key !== "koppen" && !RANGES.includes(key as (typeof RANGES)[number])
    );
    if (unknownKey) throw new Error(`A rule names koppen, ${RANGES.join(", ")}; not "${unknownKey}"`);
    const unknown = rule.koppen?.find(code => !KOPPEN_CODES.includes(code));
    if (unknown) throw new Error(`"${unknown}" is not a Köppen class. Classes: ${KOPPEN_CODES.join(", ")}`);

    const kept: BiomeRule = rule.koppen?.length ? { koppen: [...rule.koppen] } : {};
    for (const name of RANGES) {
      const range = rule[name];
      if (range === undefined || range === null) continue;
      const isRange = Array.isArray(range) && range.length === 2 && range.every(v => v === null || Number.isFinite(v));
      if (!isRange) throw new Error(`The ${name} needs [min, max]: numbers, null for an open bound`);
      const [min, max] = range;
      if (min !== null && max !== null && min > max) throw new Error(`The ${name} must not start above its end`);
      if (min !== null || max !== null) kept[name] = [min, max];
    }
    return kept;
  }
}

export const Biomes = new BiomesGenerator();
