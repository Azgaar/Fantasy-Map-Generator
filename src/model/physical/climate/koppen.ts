// Köppen–Geiger climate classes by the definitions of Beck et al. (2023), table 1, https://doi.org/10.1038/s41597-023-02549-6,
// which are those of Peel, Finlayson and McMahon (2007) with every boundary settled.
// A standard, not a setting: nothing here is the user's to change
import { KOPPEN_CLASSES, KOPPEN_CODES, KOPPEN_GROUPS, type KoppenClass } from "@/data/koppen";
import { SEA_LEVEL } from "@/utils/height-utils";
import { Climate } from "./climate";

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

const APRIL_TO_SEPTEMBER = [3, 4, 5, 6, 7, 8]; // month indexes
const OCTOBER_TO_MARCH = [9, 10, 11, 0, 1, 2];

class KoppenModule {
  readonly codes = KOPPEN_CODES;
  // by grid cell, 0: not told yet; of the climate arrays, which every change of the climate replaces
  private kept: {
    temp: ArrayLike<number>;
    prec: ArrayLike<number>;
    classes: Uint8Array;
    getMonths: ReturnType<typeof Climate.getMonthsReader>;
  } | null = null;

  /** class of a packed land cell: derived from its twelve months, never stored */
  getClass(cellId: number): KoppenClass {
    return this.getGridClass(pack.cells.g[cellId]);
  }

  /** class of a grid cell, kept until the climate changes */
  getGridClass(gridCell: number): KoppenClass {
    if (this.kept?.temp !== grid.cells.temp || this.kept.prec !== grid.cells.prec) {
      const classes = new Uint8Array(grid.points.length);
      this.kept = { temp: grid.cells.temp, prec: grid.cells.prec, classes, getMonths: Climate.getMonthsReader() };
    }
    const { classes, getMonths } = this.kept;
    if (!classes[gridCell]) {
      const { temperature, precipitation } = getMonths(gridCell);
      classes[gridCell] = KOPPEN_CODES.indexOf(this.classify(temperature, precipitation)) + 1;
    }
    return KOPPEN_CODES[classes[gridCell] - 1];
  }

  /** Whether a packed cell's class is one of the codes or of their groups: "BW" is both deserts, "C" every temperate class */
  is(cellId: number, ...codes: string[]): boolean {
    const code = this.getClass(cellId);
    return codes.some(group => code.startsWith(group));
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

  /** "Tropical (A)" for a group, the class's name for a class */
  getName(name: string): string {
    if (name in KOPPEN_CLASSES) return KOPPEN_CLASSES[name as KoppenClass].name;
    return name in KOPPEN_GROUPS ? `${KOPPEN_GROUPS[name]} (${name})` : name;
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
  classify(temperature: ArrayLike<number>, precipitation: ArrayLike<number>): KoppenClass {
    let [hottest, coldest, warmth, annual, driest, warmMonths] = [-Infinity, Infinity, 0, 0, Infinity, 0];
    for (let month = 0; month < 12; month++) {
      hottest = Math.max(hottest, temperature[month]);
      coldest = Math.min(coldest, temperature[month]);
      warmth += temperature[month];
      annual += precipitation[month];
      driest = Math.min(driest, precipitation[month]);
      if (temperature[month] > 10) warmMonths++;
    }
    const meanTemperature = warmth / 12;

    // summer is the warmer of the two half-years, whatever the hemisphere
    const [april, october] = [APRIL_TO_SEPTEMBER, OCTOBER_TO_MARCH].map(half => {
      const of = { warmth: 0, rain: 0, driest: Infinity, wettest: -Infinity };
      for (const month of half) {
        of.warmth += temperature[month];
        of.rain += precipitation[month];
        of.driest = Math.min(of.driest, precipitation[month]);
        of.wettest = Math.max(of.wettest, precipitation[month]);
      }
      return of;
    });
    const [summer, winter] = april.warmth >= october.warmth ? [april, october] : [october, april];

    // arid comes first, as a dry place meets the test of another group too; the threshold depends on when the rain falls
    const summerShare = annual ? summer.rain / annual : 0.5;
    const threshold = 2 * meanTemperature + (summerShare > 0.7 ? 28 : summerShare < 0.3 ? 0 : 14);
    if (annual < 10 * threshold) {
      const kind = annual < 5 * threshold ? "BW" : "BS";
      return `${kind}${meanTemperature >= 18 ? "h" : "k"}` as KoppenClass;
    }

    if (hottest <= 0) return "EF";
    if (hottest <= 10) return "ET";

    if (coldest >= 18) {
      if (driest >= 60) return "Af";
      return driest >= 100 - annual / 25 ? "Am" : "Aw";
    }

    const drySummer = summer.driest < 40 && summer.driest < winter.wettest / 3;
    const dryWinter = winter.driest < summer.wettest / 10;
    const isWinterWetter = winter.rain > summer.rain; // settles a place dry in both halves
    const season = drySummer && (!dryWinter || isWinterWetter) ? "s" : dryWinter ? "w" : "f";

    const group = coldest > 0 ? "C" : "D";
    const heat = hottest >= 22 ? "a" : warmMonths >= 4 ? "b" : group === "D" && coldest < -38 ? "d" : "c";
    return `${group}${season}${heat}` as KoppenClass;
  }

  private lowerFirst(name: string): string {
    return `${name[0].toLowerCase()}${name.slice(1)}`;
  }
}

export const Koppen = new KoppenModule();
