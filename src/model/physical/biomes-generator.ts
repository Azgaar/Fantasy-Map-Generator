import {
  BIOME_TYPES,
  BIOME_WATERS,
  type Biome,
  type BiomeRule,
  type BiomeType,
  type BiomeWater,
  getDefaultBiomes
} from "@/data/biomes";
import { KOPPEN_CODES, type KoppenClass } from "@/data/koppen";
import { Options } from "@/model/options/options-model";
import { Koppen } from "@/model/physical/climate/koppen";
import { requireColor } from "@/utils/color-utils";
import { requireName } from "@/utils/validation-utils";

export type { Biome, BiomeRule, BiomeType } from "@/data/biomes";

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

    const getBiome = this.getDefiner();
    pack.cells.biome = Uint8Array.from(pack.cells.h, (_, cellId) => getBiome(cellId));
  }

  /** Whether a biome is of a type: "water", "forest"… What depends on a biome asks this, never its id or name */
  is(biomeId: number, type: BiomeType): boolean {
    return options.map.biomes[biomeId]?.types?.includes(type) ?? false;
  }

  /** Whether a biome is the only one of the land, or of the water: it cannot be removed */
  isOnly(biomeId: number): boolean {
    const isWater = this.is(biomeId, "water");
    return !options.map.biomes.some(({ i, removed }) => !removed && i !== biomeId && this.is(i, "water") === isWater);
  }

  /** Whether two biomes are the same ground to those who live there: one biome, or two of the same types */
  isAlike(biomeId: number, otherId: number): boolean {
    if (biomeId === otherId) return true;
    const [types, others] = [options.map.biomes[biomeId]?.types, options.map.biomes[otherId]?.types];
    return !!types?.length && types.length === others?.length && types.every(type => others.includes(type));
  }

  /** Set a biome's types, any of: water, desert, forest, wetland, ice, nomadic; none is plain land. A water biome is given to cells under the sea level, the others to land; cells follow when biomes are regenerated */
  setTypes(biomeId: number, types: BiomeType[]): void {
    const biome = this.living(biomeId);
    if (!Array.isArray(types)) throw new Error(`Types are a list of: ${BIOME_TYPES.join(", ")}`);
    const unknown = types.find(type => !BIOME_TYPES.includes(type));
    if (unknown) throw new Error(`"${unknown}" is not a biome type. Types: ${BIOME_TYPES.join(", ")}`);
    const kept = BIOME_TYPES.filter(type => types.includes(type));
    if (kept.includes("water") !== this.is(biomeId, "water")) this.requireAnother(biomeId);
    if (kept.length) biome.types = kept;
    else delete biome.types;
    Options.save();
  }

  /** the biome a cell takes when no rule claims it: the first one of the water, or of the land */
  getUnclaimed(isWater: boolean): number {
    for (const { i, removed, types } of options.map.biomes) {
      if (!removed && (types?.includes("water") ?? false) === isWater) return i;
    }
    return options.map.biomes.find(biome => !biome.removed)?.i ?? 0; // a set with no biome of the kind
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

  /** Remove a biome, unless it is the only land or the only water one. Its cells take the biomes the other rules give them; their rural population does not follow until population is regenerated */
  remove(biomeId: number): void {
    const biome = this.living(biomeId);
    this.requireAnother(biomeId);
    biome.removed = true;
    delete biome.rules;

    const { cells } = pack;
    const getBiome = this.getDefiner();
    cells.biome.forEach((id, cellId) => {
      if (id === biomeId) cells.biome[cellId] = getBiome(cellId);
    });
    Options.save();
  }

  /** Set the cells a biome is given when biomes are generated: a list of rules, or null for a biome that is only painted. A rule holds when all it names holds: `koppen`, Köppen codes such as "Csa"; `height`, 20 (the sea level) to 100, below 20 for a water biome; `temp`, °C of the year; `prec`, mm a year; each of the three a `[min, max]` with null for an open bound; `water`, any of "ocean", "lake", "river", for a cell that touches one of them. A cell takes the biome of the rule that names the most, the later one of equals: land a land biome, water a water one. Cells follow when biomes are regenerated */
  setRules(biomeId: number, rules: BiomeRule[] | null): void {
    const biome = this.living(biomeId);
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

  /** Paint cells with a biome: land with a land biome, water with a water one; a cell's rural population does not follow until population is regenerated */
  setCells(biomeId: number, cellIds: number[]): void {
    this.living(biomeId);
    const isWater = this.is(biomeId, "water");
    const { cells } = pack;
    if (!Array.isArray(cellIds) || !cellIds.length) throw new Error("Name at least one cell");
    for (const cell of cellIds) {
      if (!Number.isInteger(cell) || cell < 0 || cell >= cells.i.length) throw new Error(`Cell ${cell} does not exist`);
      if (cells.h[cell] < this.MIN_LAND_HEIGHT !== isWater)
        throw new Error(
          `Cell ${cell} is ${isWater ? "land" : "water"}; biome ${biomeId} is painted on ${isWater ? "water" : "land"}`
        );
    }
    for (const cell of cellIds) cells.biome[cell] = biomeId;
  }

  /** Restore the default biomes: their names, colors, habitability, types and rules, and the cells they cover. Custom biomes are removed, and the relief rules of them alone */
  restore(): void {
    options.map.biomes = getDefaultBiomes();
    const isKept = (biomeId: number) => biomeId < options.map.biomes.length;
    options.map.relief.rules = options.map.relief.rules.filter(
      rule => !rule.biomes?.length || rule.biomes.some(isKept)
    );
    for (const rule of options.map.relief.rules) if (rule.biomes) rule.biomes = rule.biomes.filter(isKept);
    Options.save();
    this.define();
  }

  private living(biomeId: number): Biome {
    const biome = options.map.biomes[biomeId];
    if (!biome || biome.removed) throw new Error(`Biome ${biomeId} does not exist`);
    return biome;
  }

  /** the biome of a cell by the rules: the one whose rule names the most of those the cell meets, the later of equals. Water takes a water biome, land another; a cell no rule claims the first of them */
  getId(cellId: number, claims = this.getClaims(pack.cells.h[cellId] < this.MIN_LAND_HEIGHT)): number {
    const height = pack.cells.h[cellId];
    const gridCell = pack.cells.g[cellId];
    const values = { height, temp: grid.cells.temp[gridCell], prec: grid.cells.prec[gridCell] * 100 };
    let koppen: KoppenClass | undefined;
    const meets = (rule: BiomeRule) => {
      for (const name of RANGES) {
        const range = rule[name];
        if (range && (values[name] < (range[0] ?? -Infinity) || values[name] > (range[1] ?? Infinity))) return false;
      }
      if (rule.water && !rule.water.some(water => this.touches(cellId, water))) return false;
      if (!rule.koppen) return true;
      koppen ??= Koppen.getGridClass(gridCell); // told only when a rule asks
      return rule.koppen.includes(koppen);
    };

    let id = -1;
    let most = 0;
    for (const { biomeId, rule, count } of claims) {
      if (count < most || !meets(rule)) continue;
      id = biomeId;
      most = count;
    }
    return id === -1 ? this.getUnclaimed(height < this.MIN_LAND_HEIGHT) : id;
  }

  /** an ocean or a lake holds the cell or lies beside it, a river flows through it */
  private touches(cellId: number, water: BiomeWater): boolean {
    const { c, f, r } = pack.cells;
    if (water === "river") return r[cellId] > 0;
    return [cellId, ...c[cellId]].some(cell => pack.features[f[cell]]?.type === water);
  }

  /** every rule of the water biomes, or of the land ones, in their order, with how much each names */
  private getClaims(isWater: boolean): { biomeId: number; rule: BiomeRule; count: number }[] {
    return options.map.biomes
      .filter(({ removed, types }) => !removed && (types?.includes("water") ?? false) === isWater)
      .flatMap(({ i, rules }) => (rules ?? []).map(rule => ({ biomeId: i, rule, count: Object.keys(rule).length })));
  }

  /** the biome of a cell by the rules, which are collected once for all cells */
  private getDefiner(): (cellId: number) => number {
    const [land, water] = [this.getClaims(false), this.getClaims(true)];
    return cellId => this.getId(cellId, pack.cells.h[cellId] < this.MIN_LAND_HEIGHT ? water : land);
  }

  /** the land and the water each keep a biome */
  private requireAnother(biomeId: number): void {
    if (this.isOnly(biomeId)) throw new Error(`This is the only ${this.is(biomeId, "water") ? "water" : "land"} biome`);
  }

  /** a rule with only what says something */
  private readRule(rule: BiomeRule): BiomeRule {
    const unknownKey = Object.keys(rule).find(
      key => key !== "koppen" && key !== "water" && !RANGES.includes(key as (typeof RANGES)[number])
    );
    if (unknownKey) throw new Error(`A rule names koppen, ${RANGES.join(", ")}, water; not "${unknownKey}"`);
    const unknown = rule.koppen?.find(code => !KOPPEN_CODES.includes(code));
    if (unknown) throw new Error(`"${unknown}" is not a Köppen class. Classes: ${KOPPEN_CODES.join(", ")}`);

    const unknownWater = rule.water?.find(water => !BIOME_WATERS.includes(water));
    if (unknownWater) throw new Error(`"${unknownWater}" is not a water. Waters: ${BIOME_WATERS.join(", ")}`);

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
    if (rule.water?.length) kept.water = [...rule.water];
    return kept;
  }
}

export const Biomes = new BiomesGenerator();
