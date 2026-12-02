// The simplest precipitation model: winds enter the map from each side and drop humidity as they pass the cells
import Alea from "alea";
import { mean, range } from "d3";
import { Grid } from "@/model/graph/grid-generator";
import { Lattice } from "@/model/graph/lattice";
import { SEA_LEVEL } from "@/utils/height-utils";
import { minmax } from "@/utils/number-utils";
import { rand } from "@/utils/probability-utils";

type WindBand = [number, number, number]; // [firstCellId, latitudeModifier, windTier]
type Winds = { westerly: WindBand[]; easterly: WindBand[]; northerly: number; southerly: number };

// precipitation modifier per 5° latitude band
// x4 = 0-5 latitude: wet through the year (rising zone)
// x2 = 5-20 latitude: wet summer (rising zone), dry winter (sinking zone)
// x1 = 20-30 latitude: dry all year (sinking zone)
// x2 = 30-50 latitude: wet winter (rising zone), dry summer (sinking zone)
// x3 = 50-60 latitude: wet all year (rising zone)
// x2 = 60-70 latitude: wet summer (rising zone), dry winter (sinking zone)
// x1 = 70-85 latitude: dry all year (sinking zone)
// x0.5 = 85-90 latitude: dry all year (sinking zone)
const LATITUDE_MODIFIER = [4, 2, 2, 2, 1, 1, 2, 2, 2, 2, 3, 3, 2, 2, 1, 1, 1, 0.5];

const MAX_PASSABLE_ELEVATION = 85;

class PrecipitationModule {
  /** pass every wind over the cells it reaches, filling `grid.cells.prec` on the way */
  generate(): void {
    grid.cells.prec = this.compute(grid.cells.h, grid.cells.temp);
  }

  /** precipitation of every grid cell for the given heights and temperatures, the grid itself stays untouched */
  compute(h: ArrayLike<number>, temp: ArrayLike<number>): Uint8Array {
    Math.random = Alea(options.map.seed); // the same winds for the same map, whoever rolled before
    const { cells, cellsX, cellsY, sampling, spacing } = grid;
    const prec = new Uint8Array(cells.i.length);
    const pour = (cell: number, amount: number) => {
      prec[cell] = Math.min(prec[cell] + amount, 255); // winds add up: a wrapped byte would leave the wettest cell dry
    };
    const { dx, dy } = Lattice.getSteps(sampling, spacing);

    const cellsNumberModifier = (Grid.getCellsDesired() / 10000) ** 0.25;
    const modifier = cellsNumberModifier * (options.map.climate.precipitation / 100);

    // `stepLength` is the distance to the next cell in spacings: humidity changes with the distance covered
    const getPrecipitation = (humidity: number, i: number, n: number, stepLength: number) => {
      const normalLoss = Math.max(humidity / (10 * modifier), 1) * stepLength; // precipitation in normal conditions
      const diff = Math.max(h[i + n] - h[i], 0); // difference in height
      const mod = (h[i + n] / 70) ** 2; // 50 stands for hills, 70 for mountains
      return minmax(normalLoss + diff * mod, stepLength, humidity);
    };

    const passWind = (
      sources: (number | WindBand)[],
      initialMaxPrec: number,
      next: number,
      steps: number,
      stepLength: number
    ) => {
      let maxPrec = initialMaxPrec;

      for (const source of sources) {
        let first: number;
        if (Array.isArray(source)) {
          if (!source[0]) continue; // legacy quirk: a band starting at cell 0 is skipped, fixing it changes every map
          maxPrec = Math.min(initialMaxPrec * source[1], 255);
          first = source[0];
        } else first = source;

        let humidity = maxPrec - h[first]; // initial water amount
        if (humidity <= 0) continue; // if first cell in row is too elevated consider wind dry

        for (let s = 0, current = first; s < steps; s++, current += next) {
          if (temp[current] < -5) continue; // no flux in permafrost
          const step = s < steps - 1 ? next : 0; // on the last cell the wind leaves the map: nothing lies ahead

          if (h[current] < SEA_LEVEL) {
            if (h[current + step] >= SEA_LEVEL) {
              pour(current + step, Math.max(humidity / rand(10, 20), 1)); // coastal precipitation
            } else {
              humidity = Math.min(humidity + 5 * modifier * stepLength, maxPrec); // wind gets more humidity passing water cell
              pour(current, 5 * modifier); // water cells precipitation (need to correctly pour water through lakes)
            }
            continue;
          }

          // land cell
          const isPassable = !step || h[current + step] <= MAX_PASSABLE_ELEVATION;
          const precipitation = isPassable ? getPrecipitation(humidity, current, step, stepLength) : humidity;
          pour(current, precipitation);
          const evaporation = precipitation > 1.5 * stepLength ? stepLength : 0; // some humidity evaporates back to the atmosphere
          humidity = isPassable ? minmax(humidity - precipitation + evaporation, 0, maxPrec) : 0;
        }
      }
    };

    const { westerly, easterly, northerly, southerly } = this.getWinds();

    if (westerly.length) passWind(westerly, 120 * modifier, 1, cellsX, dx / spacing);
    if (easterly.length) passWind(easterly, 120 * modifier, -1, cellsX, dx / spacing);

    const vertT = southerly + northerly;
    if (northerly) {
      const bandN = ((Math.abs(options.map.geography.coordinates.latN) - 1) / 5) | 0;
      const latModN =
        options.map.geography.coordinates.latT > 60 ? (mean(LATITUDE_MODIFIER) as number) : LATITUDE_MODIFIER[bandN];
      const maxPrecN = (northerly / vertT) * 60 * modifier * latModN;
      passWind(range(0, cellsX, 1), maxPrecN, cellsX, cellsY, dy / spacing);
    }

    if (southerly) {
      const bandS = ((Math.abs(options.map.geography.coordinates.latS) - 1) / 5) | 0;
      const latModS =
        options.map.geography.coordinates.latT > 60 ? (mean(LATITUDE_MODIFIER) as number) : LATITUDE_MODIFIER[bandS];
      const maxPrecS = (southerly / vertT) * 60 * modifier * latModS;
      passWind(range(cells.i.length - cellsX, cells.i.length, 1), maxPrecS, -cellsX, cellsY, dy / spacing);
    }

    return prec;
  }

  /**
   * rows and columns the prevailing winds enter the map through, derived from the map position and
   * the wind angles. Free of randomness, so the renderer can ask for them at any time
   */
  getWinds(): Winds {
    const { cells, cellsX, cellsY } = grid;
    const westerly: WindBand[] = [];
    const easterly: WindBand[] = [];
    let northerly = 0;
    let southerly = 0;

    range(0, cells.i.length, cellsX).forEach((cellId, rowId) => {
      const lat = options.map.geography.coordinates.latN - (rowId / cellsY) * options.map.geography.coordinates.latT;
      const latMod = LATITUDE_MODIFIER[((Math.abs(lat) - 1) / 5) | 0];
      const tier = (Math.abs(lat - 89) / 30) | 0; // 30° tiers from 0 to 5, north to south
      const angle = options.map.climate.winds[tier];

      if (angle > 40 && angle < 140) westerly.push([cellId, latMod, tier]);
      if (angle > 220 && angle < 320) easterly.push([cellId + cellsX - 1, latMod, tier]);
      if (angle > 100 && angle < 260) northerly++;
      if (angle > 280 || angle < 80) southerly++;
    });

    return { westerly, easterly, northerly, southerly };
  }
}

export const Precipitation = new PrecipitationModule();
