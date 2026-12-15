// Köppen–Geiger climate classes by the definitions of Peel, Finlayson and McMahon (2007)
import { SEA_LEVEL } from "@/utils/height-utils";
import { Climate } from "./climate";

export const KOPPEN_CLASSES = {
  Af: { name: "Tropical rainforest", color: "#0000fe" },
  Am: { name: "Tropical monsoon", color: "#0077ff" },
  Aw: { name: "Tropical savanna", color: "#46a9fa" },
  BWh: { name: "Hot desert", color: "#fe0000" },
  BWk: { name: "Cold desert", color: "#fe9695" },
  BSh: { name: "Hot semi-arid", color: "#f5a301" },
  BSk: { name: "Cold semi-arid", color: "#ffdb63" },
  Csa: { name: "Hot-summer Mediterranean", color: "#ffff00" },
  Csb: { name: "Warm-summer Mediterranean", color: "#c6c700" },
  Csc: { name: "Cold-summer Mediterranean", color: "#969600" },
  Cwa: { name: "Monsoon-influenced humid subtropical", color: "#96ff96" },
  Cwb: { name: "Subtropical highland", color: "#63c764" },
  Cwc: { name: "Cold subtropical highland", color: "#329633" },
  Cfa: { name: "Humid subtropical", color: "#c6ff4e" },
  Cfb: { name: "Temperate oceanic", color: "#66ff33" },
  Cfc: { name: "Subpolar oceanic", color: "#33c701" },
  Dsa: { name: "Hot dry-summer continental", color: "#ff00fe" },
  Dsb: { name: "Warm dry-summer continental", color: "#c600c7" },
  Dsc: { name: "Dry-summer subarctic", color: "#963295" },
  Dsd: { name: "Very cold dry-summer subarctic", color: "#966495" },
  Dwa: { name: "Monsoon-influenced hot-summer continental", color: "#abb1ff" },
  Dwb: { name: "Monsoon-influenced warm-summer continental", color: "#5a77db" },
  Dwc: { name: "Monsoon-influenced subarctic", color: "#4c51b5" },
  Dwd: { name: "Monsoon-influenced very cold subarctic", color: "#320087" },
  Dfa: { name: "Hot-summer humid continental", color: "#00ffff" },
  Dfb: { name: "Warm-summer humid continental", color: "#38c7ff" },
  Dfc: { name: "Subarctic", color: "#007e7d" },
  Dfd: { name: "Very cold subarctic", color: "#00455e" },
  ET: { name: "Tundra", color: "#b2b2b2" },
  EF: { name: "Ice cap", color: "#686868" }
} as const;

export type KoppenClass = keyof typeof KOPPEN_CLASSES;

// for a narrow place, where the full name is too long
const SHORT_NAMES: Partial<Record<KoppenClass, string>> = {
  Csa: "Hot Mediterranean",
  Csb: "Warm Mediterranean",
  Csc: "Cold Mediterranean",
  Cwa: "Monsoon subtropical",
  Cwc: "Cold highland",
  Dsa: "Dry continental",
  Dsb: "Dry continental",
  Dsc: "Dry subarctic",
  Dsd: "Very cold subarctic",
  Dwa: "Monsoon continental",
  Dwb: "Monsoon continental",
  Dwc: "Monsoon subarctic",
  Dwd: "Very cold subarctic",
  Dfa: "Hot continental",
  Dfb: "Warm continental"
};

const SUMMER_NORTH = [3, 4, 5, 6, 7, 8]; // April to September, month indexes
const SUMMER_SOUTH = [9, 10, 11, 0, 1, 2];

class KoppenModule {
  readonly codes = Object.keys(KOPPEN_CLASSES) as KoppenClass[];

  /** class of a packed land cell: derived from its twelve months, never stored */
  getClass(cellId: number): KoppenClass {
    const { latN, latT } = options.map.geography.coordinates;
    const latitude = latN - (pack.cells.p[cellId][1] / options.map.graph.height) * latT;
    const { temperature, precipitation } = Climate.getMonths(pack.cells.g[cellId]);
    return this.classify(temperature, precipitation, latitude);
  }

  /** the classes the Map's land has, largest first */
  getClasses(): KoppenClass[] {
    const { cells } = pack;
    const areas = new Map<KoppenClass, number>();
    for (const cellId of cells.i) {
      if (cells.h[cellId] < SEA_LEVEL) continue;
      const code = this.getClass(cellId);
      areas.set(code, (areas.get(code) ?? 0) + cells.area[cellId]);
    }
    return [...areas].sort((a, b) => b[1] - a[1]).map(([code]) => code);
  }

  /** "hot Mediterranean" */
  getShortName(code: KoppenClass): string {
    return this.lowerFirst(SHORT_NAMES[code] ?? KOPPEN_CLASSES[code].name);
  }

  /** "Csa, hot-summer Mediterranean" */
  getLabel(code: KoppenClass): string {
    return `${code}, ${this.lowerFirst(KOPPEN_CLASSES[code].name)}`;
  }

  /** class of a place from its twelve monthly temperatures, °C, and precipitations, mm */
  classify(temperature: ArrayLike<number>, precipitation: ArrayLike<number>, latitude: number): KoppenClass {
    const months = Array.from({ length: 12 }, (_, month) => month);
    const hottest = Math.max(...months.map(month => temperature[month]));
    const coldest = Math.min(...months.map(month => temperature[month]));
    const meanTemperature = months.reduce((sum, month) => sum + temperature[month], 0) / 12;
    const annual = months.reduce((sum, month) => sum + precipitation[month], 0);
    const driest = Math.min(...months.map(month => precipitation[month]));

    const [summer, winter] = latitude >= 0 ? [SUMMER_NORTH, SUMMER_SOUTH] : [SUMMER_SOUTH, SUMMER_NORTH];
    const of = (half: number[]) => half.map(month => precipitation[month]);
    const summerTotal = of(summer).reduce((a, b) => a + b, 0);
    const [summerDriest, summerWettest] = [Math.min(...of(summer)), Math.max(...of(summer))];
    const [winterDriest, winterWettest] = [Math.min(...of(winter)), Math.max(...of(winter))];

    if (hottest < 0) return "EF";
    if (hottest < 10) return "ET";

    // arid: the threshold depends on when the rain falls
    const winterShare = annual ? 1 - summerTotal / annual : 0;
    const threshold = 2 * meanTemperature + (winterShare >= 0.7 ? 0 : winterShare <= 0.3 ? 28 : 14);
    if (annual < 10 * threshold) {
      const kind = annual < 5 * threshold ? "BW" : "BS";
      return `${kind}${meanTemperature >= 18 ? "h" : "k"}` as KoppenClass;
    }

    if (coldest >= 18) {
      if (driest >= 60) return "Af";
      return driest >= 100 - annual / 25 ? "Am" : "Aw";
    }

    const warmMonths = months.filter(month => temperature[month] >= 10).length;
    const drySummer = summerDriest < 40 && summerDriest < winterWettest / 3;
    const dryWinter = winterDriest < summerWettest / 10;
    const group = coldest > 0 ? "C" : "D";
    const season = drySummer ? "s" : dryWinter ? "w" : "f";
    const heat = hottest >= 22 ? "a" : warmMonths >= 4 ? "b" : group === "D" && coldest < -38 ? "d" : "c";
    return `${group}${season}${heat}` as KoppenClass;
  }

  private lowerFirst(name: string): string {
    return `${name[0].toLowerCase()}${name.slice(1)}`;
  }
}

export const Koppen = new KoppenModule();
