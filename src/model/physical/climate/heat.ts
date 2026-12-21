// Temperature: the latitude profile, its swing with the seasons, and the air that carries it

import type { Flow, Raster, Temperatures } from "@/types/climate";
import { minmax } from "@/utils/number-utils";
import { HEAT } from "./parameters";
import { ClimateRaster } from "./raster";

class HeatModule {
  /** annual temperature at sea level: straight lines through the three options, flatter in the tropics */
  getAnnual(latitude: number, { equator, northPole, southPole }: Temperatures): number {
    const [north, south] = HEAT.tropics;
    if (latitude <= north && latitude >= south) return equator - Math.abs(latitude) * HEAT.tropicalGradient;

    const atNorthTropic = equator - north * HEAT.tropicalGradient;
    const atSouthTropic = equator + south * HEAT.tropicalGradient;
    return latitude > 0
      ? atNorthTropic - ((latitude - north) * (atNorthTropic - northPole)) / (90 - north)
      : atSouthTropic + ((latitude - south) * (atSouthTropic - southPole)) / (90 + south);
  }

  /** how far midsummer stands above the annual mean; negative south of the equator, where July is winter */
  getSwing(latitude: number, inland: number): number {
    const share = Math.max(-1, Math.min(1, latitude / HEAT.swingLatitude));
    return share * (HEAT.seaSwing + (HEAT.landSwing - HEAT.seaSwing) * inland);
  }

  /** how far air or water goes with what it came with, against the high latitudes: a strong sun makes it the place's own sooner */
  getKeeping(latitude: number, least: number): number {
    return Math.max(least, Math.min(1, Math.abs(latitude) / HEAT.swingLatitude));
  }

  /** how far the year of deep inland stands off the sea's: hotter in the subtropics, colder towards the poles */
  getContinental(latitude: number): number {
    const steps = HEAT.continental;
    const at = Math.abs(latitude);
    for (let n = 1; n < steps.length; n++) {
      const [from, low] = steps[n - 1];
      const [to, high] = steps[n];
      if (at <= to) return low + ((high - low) * (at - from)) / (to - from);
    }
    return steps[steps.length - 1][1];
  }

  /** share of land around every sample: 0 on open sea, 1 deep inland */
  getInland(raster: Raster): Float32Array {
    return ClimateRaster.getBlurred(raster, "land", HEAT.inlandRadius / raster.deg);
  }

  /** sea-level temperature of a season before anything moves heat: `phase` is 1 in July and -1 in January */
  getBaseline(raster: Raster, temperatures: Temperatures, phase: number, inland: Float32Array): Float32Array {
    const { nx, ny, lat, land } = raster;
    const baseline = new Float32Array(nx * ny);
    for (let j = 0, k = 0; j < ny; j++) {
      const annual = this.getAnnual(lat[j], temperatures);
      const continental = this.getContinental(lat[j]);
      const overSea = annual + phase * this.getSwing(lat[j], 0);
      for (let i = 0; i < nx; i++, k++) {
        baseline[k] = land[k] ? annual + continental * inland[k] + phase * this.getSwing(lat[j], inland[k]) : overSea;
      }
    }
    return baseline;
  }

  /** °C a sea shut in by land is above the open one in its summer: a thin layer of it warms, but all its depth cools */
  getEnclosed(raster: Raster, phase: number): Float32Array {
    const { nx, ny, deg, lat, sea } = raster;
    const around = ClimateRaster.getBlurred(raster, "land", HEAT.enclosedRadius / deg);
    const warmer = new Float32Array(nx * ny);
    for (let j = 0, k = 0; j < ny; j++) {
      const summer = minmax((phase * lat[j]) / HEAT.enclosedFrom, 0, 1);
      for (let i = 0; i < nx; i++, k++) {
        if (sea[k]) warmer[k] = HEAT.enclosed * summer * Math.max(0, 2 * around[k] - 1); // a straight coast has half of land around
      }
    }
    return warmer;
  }

  /** air at sea level: the sea's own over the sea, sea air carried inland and drifting to the land's own value */
  getAir(raster: Raster, baseline: Float32Array, sea: Float32Array, wind: Flow): Float32Array {
    const { nx, ny, deg } = raster;
    const size = nx * ny;
    const offset = new Float32Array(size); // how far the currents take the sea off its latitude
    for (let k = 0; k < size; k++) if (raster.sea[k]) offset[k] = sea[k] - baseline[k];
    // the air over a sea is that of the waters around: a coast feels the current that passes it at a distance
    const waters = ClimateRaster.getBlurred(raster, "sea", HEAT.seaFelt / deg);
    const felt = ClimateRaster.blur(offset, nx, ny, HEAT.seaFelt / deg);
    for (let k = 0; k < size; k++) felt[k] = raster.sea[k] ? felt[k] / waters[k] : 0;
    const { near, steps } = this.getNearest(raster, felt);
    // what a number of samples from the sea, counted from -1 for a Map with none, leaves of its warmth or cold
    const fade = (reach: number) =>
      Float64Array.from({ length: nx + ny + 1 }, (_, n) => Math.exp(-((n - 1.5) * deg) / reach));
    const [far, strip] = [fade(HEAT.coastReach), fade(HEAT.coastStrip)];
    const shore = new Float32Array(size);
    for (let k = 0; k < size; k++) shore[k] = near[k] * far[steps[k] + 1];

    // the two are carried apart: a warm current warms its coast whatever the wind, the seasons of the sea need the wind
    const air = this.carry(raster, wind, baseline, HEAT.airReach);
    const warmth = this.carry(raster, wind, shore, HEAT.warmthReach);
    for (let k = 0; k < size; k++) {
      // the coast has its sea's warmth or cold whatever the wind
      const coastal = raster.land[k] ? strip[steps[k] + 1] : 0;
      air[k] += warmth[k] + coastal * (near[k] - warmth[k]);
    }
    return air;
  }

  /** the warmth or cold of the nearest sea, and how many samples away it is */
  private getNearest(raster: Raster, offset: Float32Array): { near: Float32Array; steps: Int32Array } {
    const { nx } = raster;
    const size = nx * raster.ny;
    const near = Float32Array.from(offset);
    const inland = new Int32Array(size).fill(-1); // samples to the sea
    const queue = new Int32Array(size);
    let last = 0;
    for (let k = 0; k < size; k++) {
      if (!raster.sea[k]) continue;
      inland[k] = 0;
      queue[last++] = k;
    }

    const around = [0, 0, 0, 0];
    for (let first = 0; first < last; first++) {
      const k = queue[first];
      const i = k % nx;
      around[0] = i > 0 ? k - 1 : -1;
      around[1] = i < nx - 1 ? k + 1 : -1;
      around[2] = k >= nx ? k - nx : -1;
      around[3] = k < size - nx ? k + nx : -1;

      if (inland[k] > 0) {
        let sum = 0;
        let count = 0;
        for (const n of around) {
          if (n < 0 || inland[n] !== inland[k] - 1) continue;
          sum += near[n];
          count++;
        }
        near[k] = sum / count;
      }
      for (const n of around) {
        if (n < 0 || inland[n] >= 0) continue;
        inland[n] = inland[k] + 1;
        queue[last++] = n;
      }
    }
    return { near, steps: inland };
  }

  /** over land a value the wind brings drifts to the land's `own`, which it starts from */
  private carry(raster: Raster, wind: Flow, own: Float32Array, reach: number): Float32Array {
    const { east: u, south: v } = wind;
    const { nx, ny, deg, land, lat } = raster;
    const field = own.slice();
    const settles = lat.map(latitude => 1 / (reach * this.getKeeping(latitude, HEAT.sunShare)));

    // a row at a time: a short function called often is compiled long before one long loop is
    const sweepRow = (j: number, back: number) => {
      const drift = settles[j];
      for (let ii = 0; ii < nx; ii++) {
        const i = back ? nx - 1 - ii : ii;
        const k = j * nx + i;
        if (!land[k]) continue;
        const ax = Math.abs(u[k]) / deg;
        const ay = Math.abs(v[k]) / deg;
        const fromX = u[k] > 0 ? (i > 0 ? field[k - 1] : field[k]) : i < nx - 1 ? field[k + 1] : field[k];
        const fromY = v[k] > 0 ? (j > 0 ? field[k - nx] : field[k]) : j < ny - 1 ? field[k + nx] : field[k];
        field[k] = (ax * fromX + ay * fromY + drift * own[k]) / (ax + ay + drift);
      }
    };
    for (let sweep = 0; sweep < 8; sweep++) {
      for (let jj = 0; jj < ny; jj++) sweepRow(sweep & 2 ? ny - 1 - jj : jj, sweep & 1);
    }
    return field;
  }
}

export const Heat = new HeatModule();
