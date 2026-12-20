import { mean, min, sum } from "d3";
import { unique } from "@/utils/array-utils";
import { isLand } from "@/utils/height-utils";
import { rn } from "@/utils/number-utils";
import type { Feature } from "./features-generator";

const RUNOFF_SHAPE = 2.6; // Fu's ω: its global mean

class LakesModule {
  private LAKE_ELEVATION_DELTA = 0.1;

  getHeight(feature: Feature) {
    const heights = pack.cells.h;
    const minShoreHeight = min(feature.shoreline.map(cellId => heights[cellId])) || 20;
    return rn(minShoreHeight - this.LAKE_ELEVATION_DELTA, 2);
  }

  // presets are applied before any map exists; custom groups live on the features, stock ones in the defaults
  ensureLakeGroupStyles(): void {
    const { groups } = styles.lakes;
    const template = groups.freshwater || Object.values(groups)[0];
    if (!template) return;
    for (const feature of pack.features ?? []) {
      if (feature?.type === "lake" && feature.group && !groups[feature.group])
        groups[feature.group] = structuredClone(template);
    }
  }

  cleanupLakeData = () => {
    const riverIds = new Set(pack.rivers.map(river => river.i));
    for (const feature of pack.features) {
      if (feature.type !== "lake") continue;
      delete feature.river;
      delete feature.enteringFlux;
      delete feature.outCell;
      delete feature.closed;
      feature.height = rn(feature.height, 3);

      const inlets = feature.inlets?.filter(r => riverIds.has(r));
      if (!inlets?.length) delete feature.inlets;
      else feature.inlets = inlets;

      if (!feature.outlet || !riverIds.has(feature.outlet)) delete feature.outlet;
    }
  };

  /** Potential evaporation in prec units (100 mm a year), Linacre's simplification of Penman */
  getEvaporation(temp: number, height: number) {
    const meters = Math.max(height - 18, 0) ** options.map.units.height.exponent;
    return Math.max((35 * (temp + 0.006 * meters) + 187.5) / (80 - temp), 0);
  }

  /** Rain of a land cell left after evaporation and plants take theirs: Fu's form of the Budyko curve */
  getRunoff(cell: number) {
    const { prec, temp } = grid.cells;
    const g = pack.cells.g[cell];
    if (!prec[g]) return 0;
    const aridity = this.getEvaporation(temp[g], pack.cells.h[cell]) / prec[g];
    return prec[g] * ((1 + aridity ** RUNOFF_SHAPE) ** (1 / RUNOFF_SHAPE) - aridity);
  }

  /** Each lake's supply (runoff from its shores and rain on it), temperature, evaporation and outlet cell.
   * Returns the outlet cells by lake and the water each lake gets in river flux units */
  defineClimateData(heights: number[] | Uint8Array) {
    const { cells, features } = pack;
    const outCells = new Uint16Array(cells.i.length);
    const water = new Float64Array(features.length);
    const rain = new Float64Array(features.length);
    for (const i of cells.i) if (features[cells.f[i]]?.type === "lake") rain[cells.f[i]] += grid.cells.prec[cells.g[i]];

    const getLakeTemp = (lake: Feature) => {
      if (lake.cells < 6) return grid.cells.temp[cells.g[lake.firstCell]];
      return rn(mean(lake.shoreline.map(c => grid.cells.temp[cells.g[c]])) as number, 1);
    };

    const getLowestShoreCell = (lake: Feature) => {
      return lake.shoreline.reduce((minCell, c) => (heights[c] < heights[minCell] ? c : minCell));
    };

    features.forEach(feature => {
      if (feature.type !== "lake") return;
      feature.flux = rain[feature.i] + sum(feature.shoreline, c => this.getRunoff(c));
      water[feature.i] = sum(feature.shoreline, c => grid.cells.prec[cells.g[c]]);
      feature.temp = getLakeTemp(feature);
      feature.evaporation = rn(this.getEvaporation(feature.temp, feature.height) * feature.cells);
      if (feature.closed) return; // no outlet for lakes in depressed areas

      feature.outCell = getLowestShoreCell(feature);
      outCells[feature.outCell as number] = feature.i;
    });

    return { outCells, water };
  }

  // check if lake can be potentially open (not in deep depression)
  detectCloseLakes(h: number[] | Uint8Array) {
    const { cells } = pack;
    const ELEVATION_LIMIT = options.generation.lakeElevationLimit;
    const checked = new Uint32Array(cells.i.length); // stamped with the lake id

    pack.features.forEach(feature => {
      if (feature.type !== "lake") return;
      delete feature.closed;

      const MAX_ELEVATION = feature.height + ELEVATION_LIMIT;
      if (MAX_ELEVATION > 99) {
        feature.closed = false;
        return;
      }

      let isDeep = true;
      const lowestShorelineCell = feature.shoreline.reduce((minCell, c) => (h[c] < h[minCell] ? c : minCell));
      const queue = [lowestShorelineCell];
      checked[lowestShorelineCell] = feature.i;

      while (queue.length && isDeep) {
        const cellId: number = queue.pop() as number;

        for (const neibCellId of cells.c[cellId]) {
          if (checked[neibCellId] === feature.i) continue;
          if (h[neibCellId] >= MAX_ELEVATION) continue;

          if (h[neibCellId] < 20) {
            const nFeature = pack.features[cells.f[neibCellId]];
            if (nFeature.type === "ocean" || feature.height > nFeature.height) isDeep = false;
          }

          checked[neibCellId] = feature.i;
          queue.push(neibCellId);
        }
      }

      feature.closed = isDeep;
    });
  }

  defineShoreline(feature: Feature) {
    return unique(
      feature.vertices.flatMap(vertexIndex => pack.vertices.c[vertexIndex].filter(index => isLand(index, pack)))
    );
  }
}

export const Lakes = new LakesModule();
