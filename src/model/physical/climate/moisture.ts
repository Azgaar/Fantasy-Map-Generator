// Precipitation: moisture rises from the sea, is carried by the winds and mixed by storms, and falls
// where the air is forced up, cools or converges

import type { Flow, Raster } from "@/types/climate";
import { MOISTURE, PLANET } from "./parameters";
import { ClimateRaster } from "./raster";

class MoistureModule {
  /** precipitation rate of a season per sample, in model units, and how full of water the air is; `air` is at sea level */
  getPrecipitation(
    raster: Raster,
    air: Float32Array,
    sea: Float32Array,
    wind: Flow,
    lifting: Flow, // the wind as it meets the ground, before it goes round what it climbs: it lifts the air
    converging: Float32Array, // winds that meet and rise, below zero the winds that part
    warmth: Float32Array, // °C the currents take the sea off its latitude
    phase: number // 1 in July and -1 in January
  ): { rain: Float32Array; humidity: Float32Array } {
    const { east: u, south: v } = wind;
    const { nx, ny, deg, lat, land, metres } = raster;
    const size = nx * ny;

    // what the air can hold where it is: colder with altitude
    const holds = new Float32Array(size);
    const gives = new Float32Array(size); // what the water under the air offers it
    const offered = new Float32Array(size);
    for (let k = 0; k < size; k++) {
      holds[k] = capacity(air[k] - (PLANET.lapseRate * metres[k]) / 1000);
      if (land[k]) continue;
      gives[k] = MOISTURE.evaporation * (raster.sea[k] ? 1 : MOISTURE.lake);
      // a warm current under cooler air steams, a cold one under warmer air gives little
      if (warmth[k]) gives[k] *= Math.exp(MOISTURE.steam * warmth[k]);
      offered[k] = gives[k] * capacity(sea[k]);
    }

    // rising air where winds converge, sinking air where they part
    const rising = ClimateRaster.blur(Float32Array.from(converging), nx, ny, Math.max(1, MOISTURE.liftRadius / deg));

    // the climb of the wind over the terrain, km per degree of travel: rain on the way up, dry air on the way down
    const terrain = ClimateRaster.getBlurred(raster, "metres", MOISTURE.slopeRadius / deg);
    const climb = new Float32Array(size);
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1, k = j * nx + 1; i < nx - 1; i++, k++) {
        if (!land[k]) continue;
        const [mu, mv] = [lifting.east[k], lifting.south[k]];
        const up = (mu * (terrain[k + 1] - terrain[k - 1]) + mv * (terrain[k + nx] - terrain[k - nx])) / (2000 * deg);
        climb[k] = Math.min(up, MOISTURE.steepest);
      }
    }

    // the storms of the middle latitudes, which the model does not draw: they mix the air and make it rain
    const stormy = new Float32Array(ny);
    const storms = new Float32Array(ny);
    for (let j = 0; j < ny; j++) {
      const from = MOISTURE.stormsFrom + MOISTURE.stormsShift * phase * Math.sign(lat[j]);
      stormy[j] = smooth((Math.abs(lat[j]) - from) / 20);
      storms[j] = MOISTURE.mixing * (MOISTURE.mixingTropics + (1 - MOISTURE.mixingTropics) * stormy[j]);
    }

    // what does not change from sweep to sweep
    const broughtX = new Float64Array(size); // wind per sample, from the sample the wind comes from
    const broughtY = new Float64Array(size);
    const fromX = new Int32Array(size);
    const fromY = new Int32Array(size);
    const fills = new Float64Array(size); // of what the air can hold, a unit of moisture
    const leaves = new Float32Array(size);
    const lifted = new Float32Array(size);
    const uphill = new Float32Array(size);
    const downhill = new Float32Array(size);
    for (let j = 0, k = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++, k++) {
        const [carriedX, carriedY] = [Math.abs(u[k]) / deg, Math.abs(v[k]) / deg];
        fromX[k] = u[k] > 0 ? (i > 0 ? k - 1 : k) : i < nx - 1 ? k + 1 : k;
        fromY[k] = v[k] > 0 ? (j > 0 ? k - nx : k) : j < ny - 1 ? k + nx : k;
        const carried = carriedX + carriedY;
        const meeting = rising[k] > 0 && carried ? 1 + rising[k] / carried : 1; // winds that meet bring the moisture of both sides
        broughtX[k] = carriedX * meeting;
        broughtY[k] = carriedY * meeting;
        fills[k] = 1 / holds[k];
        // lifted air gives up its water; where the winds part, dry air comes down between them
        lifted[k] = rising[k] > 0 ? MOISTURE.convergence * rising[k] : 0;
        leaves[k] = carried + (rising[k] < 0 ? -MOISTURE.subsidence * rising[k] : 0);
        uphill[k] = climb[k] > 0 ? MOISTURE.orographic * climb[k] : 0;
        downhill[k] = climb[k] < 0 ? 1 / (1 - MOISTURE.foehn * climb[k]) : 1; // air that comes down a slope holds its rain
      }
    }

    const moisture = new Float32Array(size);
    for (let k = 0; k < size; k++) moisture[k] = (land[k] ? 0.3 : 0.7) * holds[k];
    const rain = new Float32Array(size);
    const { dryAir, muggy, convection, condensation, recycling, potential } = MOISTURE;

    // a row at a time: a short function called often is compiled long before one long loop is
    const sweepRow = (j: number, back: number, region: Float32Array) => {
      const mixing = storms[j];
      const drizzle = MOISTURE.background + MOISTURE.storms * stormy[j];
      for (let ii = 0; ii < nx; ii++) {
        const k = j * nx + (back ? nx - 1 - ii : ii);
        const here = moisture[k];

        // share of the moisture that falls per unit of time
        const humidity = here * fills[k];
        const wet = humidity < dryAir ? humidity / dryAir : 1;
        let falls = drizzle * wet * wet * downhill[k] + uphill[k] * wet; // dry air seldom rains
        if (land[k] && here > muggy) falls += convection * smooth(here / muggy - 1) * downhill[k]; // warm moist air over land rains by itself
        if (humidity > 1) falls += condensation * (1 - 1 / humidity);
        falls += lifted[k];

        // what stays of the moisture brought is told first: the moisture waits for the sample just solved
        const out = leaves[k] + mixing;
        const stays = 1 / (land[k] ? out + falls * (1 - recycling) : out + falls + gives[k]);
        const brought = broughtX[k] * moisture[fromX[k]] + broughtY[k] * moisture[fromY[k]] + mixing * region[k];

        if (land[k]) {
          // land gives back a share of its rain, as far as the warmth allows
          const most = potential * holds[k];
          const kept = brought * stays;
          moisture[k] = recycling * falls * kept > most ? (brought + most) / (out + falls) : kept;
        } else moisture[k] = (brought + offered[k]) * stays; // the sea gives what the air can take
        rain[k] = falls * moisture[k];
      }
    };
    for (let round = 0; round < 3; round++) {
      const region = ClimateRaster.blur(Float32Array.from(moisture), nx, ny, MOISTURE.stormReach / deg); // what the storms mix the local air with
      for (let sweep = 0; sweep < 4; sweep++) {
        for (let jj = 0; jj < ny; jj++) sweepRow(sweep & 2 ? ny - 1 - jj : jj, sweep & 1, region);
      }
    }
    for (let k = 0; k < size; k++) moisture[k] *= fills[k];
    return { rain, humidity: moisture };
  }
}

export const Moisture = new MoistureModule();

/** 0 to 1 with an eased start and end */
function smooth(share: number): number {
  return share <= 0 ? 0 : share >= 1 ? 1 : share * share * (3 - 2 * share);
}

/** how much water air can hold against air at 25 °C: about 6.5% more per degree */
function capacity(temperature: number): number {
  return Math.exp(0.0625 * (temperature - 25));
}
