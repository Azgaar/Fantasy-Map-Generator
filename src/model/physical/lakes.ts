import { mean, min } from "d3";
import { unique } from "@/utils/array-utils";
import { isLand } from "@/utils/height-utils";
import { rn } from "@/utils/number-utils";
import type { Feature } from "./features-generator";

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

  defineClimateData(heights: number[] | Uint8Array) {
    const { cells, features } = pack;
    const lakeOutCells = new Uint16Array(cells.i.length);

    const getFlux = (lake: Feature) => {
      return lake.shoreline.reduce((acc, c) => acc + grid.cells.prec[cells.g[c]], 0);
    };

    const getLakeTemp = (lake: Feature) => {
      if (lake.cells < 6) return grid.cells.temp[cells.g[lake.firstCell]];
      return rn(mean(lake.shoreline.map(c => grid.cells.temp[cells.g[c]])) as number, 1);
    };

    const getLakeEvaporation = (lake: Feature) => {
      const height = (lake.height - 18) ** options.map.units.height.exponent; // height in meters
      const evaporation = (35 * (lake.temp + 0.006 * height) + 187.5) / (80 - lake.temp); // based on Penman formula, 100 mm a year
      return rn(Math.max(evaporation, 0) * lake.cells);
    };

    const getLowestShoreCell = (lake: Feature) => {
      return lake.shoreline.reduce((minCell, c) => (heights[c] < heights[minCell] ? c : minCell));
    };

    features.forEach(feature => {
      if (feature.type !== "lake") return;
      feature.flux = getFlux(feature);
      feature.temp = getLakeTemp(feature);
      feature.evaporation = getLakeEvaporation(feature);
      if (feature.closed) return; // no outlet for lakes in depressed areas

      feature.outCell = getLowestShoreCell(feature);
      lakeOutCells[feature.outCell as number] = feature.i;
    });

    return lakeOutCells;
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
