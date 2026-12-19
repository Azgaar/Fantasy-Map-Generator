// Storms and calms. The model solves the mean of a season, in which storms cancel out, so they are told from what
// feeds them. They make the wind force shown to people and the risk of disasters, and drive nothing in the climate

import type { ClimateFields, Raster, SeasonStorms } from "@/types/climate";
import { ease, minmax } from "@/utils/number-utils";
import { Heat } from "./heat";
import { STORMS, WIND_SPEED, WINDS } from "./parameters";
import { ClimateRaster } from "./raster";

class StormsModule {
  /** `phase` is 1 in July and -1 in January */
  solve(raster: Raster, season: Pick<ClimateFields, "wind" | "air" | "sea">, phase: number): SeasonStorms {
    const { land } = raster;
    const { prevailing, restless, still, coast, inland } = WIND_SPEED;
    const deep = Heat.getInland(raster);
    const fronts = this.getFronts(raster, season.air, phase);
    const hurricanes = this.getHurricanes(raster, season.sea);
    const speed = this.getLull(raster, season);

    const { east, south } = season.wind;
    for (let k = 0; k < speed.length; k++) {
      const rough = Math.fround(land[k] ? coast + (inland - coast) * minmax(2 * deep[k] - 1, 0, 1) : 1);
      fronts[k] *= rough;
      hurricanes[k] *= rough;
      const left = 1 - still * speed[k];
      const mean = Math.sqrt(east[k] ** 2 + south[k] ** 2) * prevailing * left;
      speed[k] = Math.sqrt(mean ** 2 + (restless * left * rough) ** 2 + fronts[k] ** 2 + hurricanes[k] ** 2);
    }
    return { fronts, hurricanes, speed };
  }

  /** the storms of the middle latitudes: the harder, the sharper warm air turns to cold */
  private getFronts({ nx, ny, deg, lat }: Raster, air: Float32Array, phase: number): Float32Array {
    const { fronts, front, sharpest, season, from, fade, polar } = STORMS;
    const radius = Math.max(1, STORMS.reach / deg);
    const warmth = ClimateRaster.blur(air.slice(), nx, ny, radius);
    const storms = new Float32Array(nx * ny);
    for (let j = 0, k = 0; j < ny; j++) {
      const latitude = Math.abs(lat[j]);
      const belt = ease(latitude, from[0], from[1]) * (1 - (1 - polar) * ease(latitude, fade[0], fade[1]));
      const most = fronts * belt * (1 - season * phase * Math.sign(lat[j]));
      for (let i = 0; i < nx; i++, k++) {
        const west = i > 0 ? k - 1 : k;
        const east = i < nx - 1 ? k + 1 : k;
        const north = j > 0 ? k - nx : k;
        const south = j < ny - 1 ? k + nx : k;
        const across = (warmth[east] - warmth[west]) / ((east - west) * deg);
        const down = (warmth[south] - warmth[north]) / (((south - north) / nx) * deg);
        storms[k] = most * Math.min(sharpest, (across ** 2 + down ** 2) / front ** 2);
      }
    }
    return ClimateRaster.blur(storms, nx, ny, radius);
  }

  /** the storms a warm open sea raises off the equator, which die over land; a gulf is too small for them */
  private getHurricanes(raster: Raster, warmth: Float32Array): Float32Array {
    const { nx, ny, deg, lat, sea } = raster;
    const { hurricanes, warm, turns, hurricanesEnd, fetch, open, landfall } = STORMS;
    const around = ClimateRaster.getBlurred(raster, "sea", fetch / deg);
    const storms = new Float32Array(nx * ny);
    for (let j = 0, k = 0; j < ny; j++) {
      const latitude = Math.abs(lat[j]);
      const belt = ease(latitude, turns[0], turns[1]) * (1 - ease(latitude, hurricanesEnd[0], hurricanesEnd[1]));
      for (let i = 0; i < nx; i++, k++) {
        if (sea[k])
          storms[k] = hurricanes * belt * ease(warmth[k], warm[0], warm[1]) * ease(around[k], open[0], open[1]);
      }
    }
    const radius = Math.max(1, landfall / deg);
    const water = ClimateRaster.getBlurred(raster, "sea", radius);
    // in full up to a straight coast, with half of sea around, and less and less behind it
    ClimateRaster.blur(storms, nx, ny, radius);
    for (let k = 0; k < storms.length; k++) storms[k] /= Math.max(0.5, water[k]);
    return storms;
  }

  /** 1 where winds meet or part, so the air rises or sinks and hardly blows, and 0 where they run on */
  private getLull({ nx, ny, deg, land }: Raster, { wind }: Pick<ClimateFields, "wind">): Float32Array {
    const { lull, lullReach } = WIND_SPEED;
    // a coast only slows it
    const open = (flow: Float32Array) => {
      const speeds = flow.slice();
      for (let k = 0; k < speeds.length; k++) if (land[k]) speeds[k] /= WINDS.landSlow;
      return speeds;
    };
    const [east, south] = [open(wind.east), open(wind.south)];
    const parting = new Float32Array(nx * ny);
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1, k = j * nx + 1; i < nx - 1; i++, k++)
        parting[k] = (east[k + 1] - east[k - 1] + south[k + nx] - south[k - nx]) / (2 * deg);
    }
    ClimateRaster.blur(parting, nx, ny, Math.max(1, lullReach / deg));
    for (let k = 0; k < parting.length; k++) parting[k] = ease(Math.abs(parting[k]), lull[0], lull[1]);
    return parting;
  }
}

export const Storms = new StormsModule();
