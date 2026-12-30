import { mean, sum } from "d3";
import { Pack } from "@/model/graph/pack-generator";
import { MIN_FLUX_TO_FORM_RIVER } from "@/model/physical/river-generator";
import { Burgs } from "@/model/political/burgs-generator";
import { Cultures } from "@/model/society/cultures-generator";
import { Development } from "@/model/society/development-generator";
import type { Burg } from "@/types/burg";
import { isWater } from "@/utils/height-utils";
import { rn } from "@/utils/number-utils";

const RIVER_SCORE = 25; // suitability bonus of the smallest river
const GOOD_SCORE = 4; // suitability bonus per doubling of a deposit's value
const MAX_GOOD_SCORE = 20; // a deposit attracts no more than this however valuable
const MIN_GOOD_LAND = 0.25; // share of the deposit bonus on the least habitable land

// suitability bonus (or penalty) for a coastal cell, by what it is coastal to
const COAST_SCORES: Record<string, number> = {
  estuary: 15,
  ocean_coast: 5,
  save_harbor: 20,
  freshwater: 30,
  salt: 10,
  frozen: 1,
  dry: -5,
  sinkhole: -5,
  lava: -30
};

class PopulationModule {
  /** assess cells suitability to calculate population and rank cells for culture center and burgs placement */
  rankCells(): void {
    const { cells, features } = pack;
    const biomes = options.map.biomes;
    cells.s = new Int16Array(cells.i.length); // cell suitability array

    const goodScores: number[] = [];
    for (const { i, value } of options.map.goods)
      goodScores[i] = Math.min(GOOD_SCORE * Math.log2(1 + Math.max(value, 0)), MAX_GOOD_SCORE);
    const getGoodScore = (i: number) => (cells.good?.[i] ? (goodScores[cells.good[i]] ?? 0) : 0);

    for (const i of cells.i) {
      if (isWater(i, pack)) continue; // no population in water
      let score = biomes[cells.biome[i]].habitability; // base suitability derived from biome habitability
      if (!score) continue; // uninhabitable biomes has 0 suitability

      if (cells.r[i]) score += RIVER_SCORE + Math.log2(1 + (cells.fl[i] + cells.conf[i]) / MIN_FLUX_TO_FORM_RIVER) * 12; // every river is valued, big ones and confluences more
      score -= (cells.h[i] - 50) / 5; // low elevation is valued, high is not;

      if (cells.t[i] === 1) {
        if (cells.r[i]) score += COAST_SCORES.estuary;
        const feature = features[cells.f[cells.haven[i]]];
        if (feature.type === "lake") {
          score += COAST_SCORES[feature.subtype] || 0;
        } else {
          score += COAST_SCORES.ocean_coast;
          if (cells.harbor[i] === 1) score += COAST_SCORES.save_harbor;
        }
      }

      cells.s[i] = score / 5; // general population rate

      // add bonus for goods around, less on poor land
      if (cells.good && (cells.good[i] || cells.c[i].some(c => cells.good[c]))) {
        const goods = getGoodScore(i) + mean(cells.c[i].map(c => getGoodScore(c)))!;
        const land = MIN_GOOD_LAND + (1 - MIN_GOOD_LAND) * Math.min(biomes[cells.biome[i]].habitability / 100, 1);
        cells.s[i] += goods * land;
      }
    }
  }

  /** assign population to cells based on suitability and scaled for area **/
  populateCells(): void {
    const { cells } = pack;
    const meanArea = mean(cells.area)!; // to adjust population by cell area
    cells.pop = new Float32Array(cells.i.length); // cell population array

    for (const i of cells.i) {
      // cell rural population is suitability adjusted by cell area, culture, and development
      const baseline = cells.s[i] > 0 ? (cells.s[i] * cells.area[i]) / meanArea : 0;
      const culture_factor = Cultures.getPopFactor(cells.culture[i]);
      const development_factor = Development.getPopFactor(cells.development[i]);
      cells.pop[i] = baseline * culture_factor * development_factor;
    }
  }

  /** recalculate rural and urban population, keeping locked burgs */
  regenerate(): void {
    const wasPeopled = Array.from(pack.cells.i, cell => Development.isPeopled(cell));
    this.rankCells();
    Development.resettle(wasPeopled);
    this.populateCells();

    for (const burg of pack.burgs) if (burg.i && !burg.removed && !burg.lock) Burgs.definePopulation(burg);
  }

  /** Land cells passing a test */
  landCells(test: (cell: number) => boolean): number[] {
    const { i, h } = pack.cells;
    return Array.from(i).filter(cell => h[cell] >= 20 && test(cell));
  }

  /** Ids of the living burgs passing a test */
  burgIds(test: (burg: Burg) => boolean): number[] {
    return pack.burgs.filter(burg => burg?.i && !burg.removed && test(burg)).map(burg => burg.i);
  }

  /** Set an area's population in people: its cells' rural population scales to `rural`, its burgs' to `urban`; an area with none spreads it evenly */
  setArea(cellIds: number[], burgIds: number[], rural: number, urban: number): void {
    for (const [label, value] of [
      ["rural", rural],
      ["urban", urban]
    ] as const) {
      if (typeof value !== "number" || !(value >= 0 && Number.isFinite(value)))
        throw new Error(`The ${label} population must be a non-negative number`);
    }
    if (rural && !cellIds.length) throw new Error("The area has no land cells to hold a rural population");
    if (urban && !burgIds.length) throw new Error("The area has no burgs to hold an urban population");

    const { cells, burgs } = pack;
    const { scale, urbanization } = options.map.units.population;
    const ruralPoints = rural / scale;
    const ruralNow = sum(cellIds, cell => cells.pop[cell]);
    for (const cell of cellIds)
      cells.pop[cell] = ruralNow ? cells.pop[cell] * (ruralPoints / ruralNow) : ruralPoints / cellIds.length;

    const urbanPoints = urban / scale / urbanization.rate;
    const urbanNow = sum(burgIds, burg => burgs[burg].population ?? 0);
    for (const burg of burgIds) {
      burgs[burg].population = rn(
        urbanNow ? (burgs[burg].population ?? 0) * (urbanPoints / urbanNow) : urbanPoints / burgIds.length,
        4
      );
    }
    Pack.markChanged();
  }
}

export const Population = new PopulationModule();
