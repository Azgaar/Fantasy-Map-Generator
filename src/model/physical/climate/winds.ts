// Winds: the prevailing flow of the planet, the flow that monsoons raise, and the terrain in its way

import type { Flow, PlacedInput, PrevailingWind, Raster, WindInputs } from "@/types/climate";
import { minmax, rn } from "@/utils/number-utils";
import { Heat } from "./heat";
import { PLANET, RASTER, WINDS } from "./parameters";
import { ClimateRaster } from "./raster";

export const DEFAULT_WINDS: PrevailingWind[] = [
  { latitude: 80, direction: 240 },
  { latitude: 45, direction: 65 },
  { latitude: 15, direction: 240 },
  { latitude: -15, direction: 300 },
  { latitude: -45, direction: 115 },
  { latitude: -80, direction: 300 }
];

const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
const BELT_SLOTS = 720; // a quarter of a degree each
const CENTRE_SLOPE = 0.65; // the steepest slope of a hill of height 1 and radius 1
const HALF_BUMP = 0.54; // the share of its radius at which such a hill is half as high

class WindsModule {
  private readonly turns = new WeakMap<Raster, { landTurn: number; turnFade: number; turn: Float64Array }>();

  /** the prevailing flow at a latitude, [east, south]: interpolated between the two winds around it */
  getPrevailing(winds: PrevailingWind[], latitude: number): [number, number] {
    const vector = ({ direction }: PrevailingWind): [number, number] => {
      const angle = (direction * Math.PI) / 180;
      return [Math.sin(angle), -Math.cos(angle)];
    };

    const south = winds.findIndex(wind => wind.latitude <= latitude); // winds are sorted north to south
    if (south === 0) return vector(winds[0]);
    if (south === -1) return vector(winds[winds.length - 1]);

    const [a, b] = [winds[south - 1], winds[south]];
    // eased: a wind holds around its own latitude, and the winds meet or part in a belt between two of them
    const linear = (a.latitude - latitude) / (a.latitude - b.latitude || 1);
    const share = linear * linear * (3 - 2 * linear);
    const [ax, ay] = vector(a);
    const [bx, by] = vector(b);
    return [ax + (bx - ax) * share, ay + (by - ay) * share];
  }

  /**
   * wind of a season, `phase` 1 in July and -1 in January: `wind` with the air a climb holds back gone round the
   * high ground, `meeting`, the wind as it meets the ground before that, which lifts the air, and `replaced`, the
   * share of the prevailing wind that monsoons replace with their own; `round` false leaves the way round out
   * when only `meeting` is wanted
   */
  solve(raster: Raster, inputs: WindInputs, phase: number, inland: Float32Array, round = true) {
    const { nx, ny, deg, lat, land } = raster;
    const u = new Float32Array(nx * ny);
    const v = new Float32Array(nx * ny);
    const winds = inputs.winds.toSorted((a, b) => b.latitude - a.latitude);
    const belts = new Float32Array((BELT_SLOTS + 1) * 2); // the prevailing flow by latitude, north to south
    for (let slot = 0; slot <= BELT_SLOTS; slot++) belts.set(this.getPrevailing(winds, 90 - slot / 4), slot * 2);

    const { pressure, replaced } = this.getPressure(raster, inputs.monsoons, phase);
    const even = !inputs.monsoons.length; // no pressure to follow

    for (let j = 0, k = 0; j < ny; j++) {
      const coriolis = PLANET.coriolis * Math.sin((lat[j] * Math.PI) / 180);
      const balance = 1 / (1 + coriolis * coriolis);
      for (let i = 0; i < nx; i++, k++) {
        // the belts follow the sun, further over land
        const shift = phase * (WINDS.shiftSea + (WINDS.shiftLand - WINDS.shiftSea) * inland[k]);
        const slot = Math.max(0, Math.min(BELT_SLOTS, Math.round((90 - lat[j] + shift) * 4))) | 0;

        let pEast = 0;
        let pNorth = 0;
        if (!even) {
          const west = i > 0 ? k - 1 : k;
          const east = i < nx - 1 ? k + 1 : k;
          const north = j > 0 ? k - nx : k;
          const south = j < ny - 1 ? k + nx : k;
          pEast = (pressure[east] - pressure[west]) / ((east - west) * deg);
          pNorth = (pressure[north] - pressure[south]) / (((south - north) / nx) * deg);
        }

        // pressure against friction and the turn of the planet
        const slow = land[k] ? WINDS.landSlow : 1;
        const prevails = 1 - replaced[k];
        u[k] = (belts[slot * 2] * prevails - (pEast + coriolis * pNorth) * balance) * slow;
        v[k] = (belts[slot * 2 + 1] * prevails + (pNorth - coriolis * pEast) * balance) * slow;
      }
    }

    const strength = this.cross(raster, u, v);
    const detour = round ? this.divert(raster, u, v, strength) : null;
    for (let k = 0; k < nx * ny; k++) {
      u[k] *= strength[k];
      v[k] *= strength[k];
    }
    const meeting = { east: u.slice(), south: v.slice() };
    if (detour) {
      for (let k = 0; k < nx * ny; k++) {
        u[k] += detour.east[k];
        v[k] += detour.south[k];
      }
    }
    const wind = { east: u, south: v };
    this.alongSlopes(raster, detour ? [wind, meeting] : [wind]);
    return { wind, meeting: detour ? meeting : wind, replaced };
  }

  /** the flow that carries the heat: `aloft` and the winds high above it, which run along the latitudes */
  getCarrying(raster: Raster, winds: PrevailingWind[], phase: number, aloft: Flow): Flow {
    const { nx, ny, lat, metres } = raster;
    const sorted = winds.toSorted((a, b) => b.latitude - a.latitude);
    const [from, full] = WINDS.aloftFrom;
    const east = aloft.east.slice();
    for (let j = 0, k = 0; j < ny; j++) {
      const share = minmax((Math.abs(lat[j]) - from) / (full - from), 0, 1);
      const speed = WINDS.aloft * share * (1 - WINDS.aloftSeason * phase * Math.sign(lat[j]));
      const carried = speed * this.getPrevailing(sorted, lat[j] * WINDS.aloftLean)[0];
      for (let i = 0; i < nx; i++, k++) east[k] += carried * (metres[k] ? Math.exp(-metres[k] / WINDS.barrier) : 1); // high ground stands in them
    }
    return { east, south: aloft.south };
  }

  /**
   * the pressure of the monsoons, a low in their summer and a high in their winter, and the share of the
   * prevailing wind they replace with their own in their summer
   */
  private getPressure(raster: Raster, monsoons: PlacedInput[], phase: number) {
    const { nx, ny, deg, lat } = raster;
    const pressure = new Float32Array(nx * ny);
    const replaced = new Float32Array(nx * ny);
    if (!monsoons.length) return { pressure, replaced };

    for (const monsoon of monsoons) {
      const ci = monsoon.x / raster.stepX - 0.5 + raster.ox;
      const cj = monsoon.y / raster.stepY - 0.5 + raster.oy;
      const tall = Math.max(1, monsoon.reach / raster.stepX);
      const wide = Math.max(1, (monsoon.span ?? monsoon.reach) / raster.stepX);
      const summer = phase * (lat[0] - cj * deg < 0 ? -1 : 1); // 1 in the summer of its hemisphere, -1 in the winter
      const low = (monsoon.strength / 100) * summer;
      const drive = -low * WINDS.drive * Math.min(wide, tall) * deg * CENTRE_SLOPE; // the steepest slope does not depend on size
      ClimateRaster.eachOfHill(raster, [ci, cj], [wide, tall], (k, height) => {
        pressure[k] += drive * height;
        replaced[k] += low * height;
      });
    }

    const [full, none] = WINDS.monsoon;
    for (let j = 0, k = 0; j < ny; j++) {
      const trades = Math.max(0, Math.min(1, (none - Math.abs(lat[j])) / (none - full)));
      for (let i = 0; i < nx; i++, k++) replaced[k] = Math.max(0, Math.min(1, WINDS.replaces * replaced[k])) * trades;
    }
    return { pressure, replaced };
  }

  /**
   * where the winds meet and the air rises, per degree, and below zero where they part and dry air sinks.
   * The winds of a monsoon are too shallow to rise, under it no air sinks in its summer,
   * and the air a climb holds back rises over it before the rest finds its way round.
   * `lifting` and `replaced` are of the wind solved with the monsoons
   */
  getRising(
    raster: Raster,
    inputs: WindInputs,
    phase: number,
    inland: Float32Array,
    lifting: Flow,
    replaced: Float32Array
  ): Float32Array {
    const { nx, ny, deg } = raster;
    const { east, south } = inputs.monsoons.length
      ? this.getSurface(raster, this.solve(raster, { ...inputs, monsoons: [] }, phase, inland, false).meeting)
      : lifting;
    const rising = new Float32Array(nx * ny);
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1, k = j * nx + 1; i < nx - 1; i++, k++) {
        const meeting = -(east[k + 1] - east[k - 1] + south[k + nx] - south[k - nx]) / (2 * deg);
        rising[k] = meeting < 0 ? meeting * (1 - replaced[k]) : meeting;
      }
    }
    return rising;
  }

  /** the monsoons the model places itself: one over every land large enough to heat and cool on its own, where the trade winds give way */
  getOwnMonsoons(raster: Raster, inland: Float32Array): PlacedInput[] {
    const { nx, ny, ox, oy, cols, rows, deg, lat, land } = raster;

    // how far the land's seasons stand off the sea's, and more so hot land: its heat draws a monsoon
    const contrast = new Float32Array(nx * ny);
    for (let j = 0, k = 0; j < ny; j++) {
      const hotter = Heat.getContinental(lat[j]);
      for (let i = 0; i < nx; i++, k++) {
        if (!land[k]) continue;
        const swings = Math.abs(Heat.getSwing(lat[j], inland[k]) - Heat.getSwing(lat[j], 0));
        contrast[k] = swings + WINDS.heatLow * Math.max(0, hotter) * inland[k];
      }
    }
    ClimateRaster.blur(contrast, nx, ny, WINDS.pressureRadius / deg);

    const inset = Math.round(Math.min(cols, rows) * RASTER.ownInset); // its symbol is whole on the Map
    const monsoons: PlacedInput[] = [];
    while (monsoons.length < WINDS.ownMonsoons) {
      let peak = 0;
      let at = -1;
      for (let j = oy + inset; j < oy + rows - inset; j++) {
        for (let i = ox + inset, k = j * nx + i; i < ox + cols - inset; i++, k++) {
          if (contrast[k] <= peak) continue;
          peak = contrast[k];
          at = k;
        }
      }
      if (peak < WINDS.ownContrast) break;

      // as wide and as tall as the land's heat: to where the contrast falls to a half
      const ci = at % nx;
      const cj = (at - ci) / nx;
      const half = (di: number, dj: number, most: number) => {
        let steps = 1;
        for (; steps * deg < most; steps++) {
          const [i, j] = [ci + di * steps, cj + dj * steps];
          if (i < 0 || j < 0 || i >= nx || j >= ny || contrast[j * nx + i] < peak / 2) break;
        }
        return steps;
      };
      const sized = (steps: number, most: number) =>
        Math.max(WINDS.ownReach[0], Math.min(most, (steps * deg) / HALF_BUMP)) / deg;
      const wide = sized((half(1, 0, WINDS.ownSpan) + half(-1, 0, WINDS.ownSpan)) / 2, WINDS.ownSpan);
      const tall = sized((half(0, 1, WINDS.ownReach[1]) + half(0, -1, WINDS.ownReach[1])) / 2, WINDS.ownReach[1]);

      ClimateRaster.eachOfHill(raster, [ci, cj], [wide, tall], (k, height) => {
        contrast[k] -= peak * height;
      });
      if (Math.abs(lat[cj]) >= WINDS.monsoon[1]) continue; // the westerlies do not give way: it would bring no rain

      const [reach, span] = [rn(tall * raster.stepX, 1), rn(wide * raster.stepX, 1)];
      monsoons.push({
        x: rn((ci - ox + 0.5) * raster.stepX, 1),
        y: rn((cj - oy + 0.5) * raster.stepY, 1),
        reach,
        ...(span !== reach && { span }),
        strength: Math.round(Math.min(1, peak / WINDS.ownFull) * 100)
      });
    }
    return monsoons;
  }

  /** the terrain in the way: a climb takes the wind's strength, which comes back over open ground behind it */
  private cross(raster: Raster, u: Float32Array, v: Float32Array): Float32Array {
    const { nx, ny, deg, metres } = raster;
    const size = nx * ny;
    const strength = new Float32Array(size).fill(1);
    const recovery = deg / WINDS.recovery; // the share of its strength a wind gets back over a sample

    // what does not change from sweep to sweep: the shares of the wind that arrives each way and of the air above
    const shareX = new Float64Array(size);
    const shareY = new Float64Array(size);
    const fromX = new Int32Array(size); // -1: the edge of the raster sends the wind in at full strength
    const fromY = new Int32Array(size);
    const back = new Float64Array(size); // 0: no wind to cross anything
    for (let j = 0, k = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++, k++) {
        const ax = Math.abs(u[k]) / deg;
        const ay = Math.abs(v[k]) / deg;
        if (ax + ay === 0) continue;
        fromX[k] = u[k] > 0 ? (i > 0 ? k - 1 : -1) : i < nx - 1 ? k + 1 : -1;
        fromY[k] = v[k] > 0 ? (j > 0 ? k - nx : -1) : j < ny - 1 ? k + nx : -1;
        const climbX = fromX[k] < 0 ? 0 : Math.max(0, metres[k] - metres[fromX[k]]);
        const climbY = fromY[k] < 0 ? 0 : Math.max(0, metres[k] - metres[fromY[k]]);
        const climb = ax * climbX + ay * climbY;
        // it comes back from the air above, which high ground stands in
        const above = (ax + ay) * recovery * (metres[k] ? Math.exp(-metres[k] / WINDS.barrier) : 1);
        // what the climb leaves of the wind, of all that arrives
        const left = (climb ? Math.exp(-climb / ((ax + ay) * WINDS.barrier)) : 1) / (ax + ay + above);
        shareX[k] = ax * left;
        shareY[k] = ay * left;
        back[k] = above * left;
      }
    }

    // a row at a time: a short function called often is compiled long before one long loop is
    const sweepRow = (row: number, backwards: number) => {
      for (let ii = 0; ii < nx; ii++) {
        const k = row + (backwards ? nx - 1 - ii : ii);
        if (!back[k]) continue;
        strength[k] =
          shareX[k] * (fromX[k] < 0 ? 1 : strength[fromX[k]]) +
          shareY[k] * (fromY[k] < 0 ? 1 : strength[fromY[k]]) +
          back[k];
      }
    };
    for (let sweep = 0; sweep < 4; sweep++) {
      for (let jj = 0; jj < ny; jj++) sweepRow((sweep & 2 ? ny - 1 - jj : jj) * nx, sweep & 1);
    }

    return strength;
  }

  /** what is left of a wind runs along a steep slope rather than up it */
  private alongSlopes(raster: Raster, flows: Flow[]): void {
    const { nx, ny, deg, metres } = raster;
    const terrain = ClimateRaster.getBlurred(raster, "metres", Math.max(1, 1 / deg));
    for (let j = 0, k = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++, k++) {
        if (!metres[k]) continue;

        const west = i > 0 ? k - 1 : k;
        const east = i < nx - 1 ? k + 1 : k;
        const north = j > 0 ? k - nx : k;
        const south = j < ny - 1 ? k + nx : k;
        const slopeEast = (terrain[east] - terrain[west]) / ((east - west) * deg);
        const slopeSouth = (terrain[south] - terrain[north]) / (((south - north) / nx) * deg);
        const slope = Math.sqrt(slopeEast ** 2 + slopeSouth ** 2);
        if (!slope) continue;
        for (const { east: u, south: v } of flows) {
          const uphill = (u[k] * slopeEast + v[k] * slopeSouth) / slope;
          if (uphill <= 0) continue;
          const turned = (WINDS.slopeTurn * Math.min(1, slope / WINDS.steepSlope) * uphill) / slope;
          u[k] -= turned * slopeEast;
          v[k] -= turned * slopeSouth;
        }
      }
    }
  }

  /**
   * the way round the high ground for the air a climb holds back, `strength` being what the climb leaves of the
   * wind: the flow keeps the divergence it had before the climb, and the air that makes up for it takes the low ways
   */
  private divert(raster: Raster, u: Float32Array, v: Float32Array, strength: Float32Array): Flow | null {
    if (!WINDS.diverts) return null;
    const { nx, ny, metres } = raster;
    const size = nx * ny;
    const heldX = new Float32Array(size);
    const heldY = new Float32Array(size);
    for (let k = 0; k < size; k++) {
      heldX[k] = (strength[k] - 1) * u[k];
      heldY[k] = (strength[k] - 1) * v[k];
    }

    // the divergence the climb made, by the flux through the sides of every sample
    const made = new Float32Array(size);
    for (let j = 0, k = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++, k++) {
        const east = i < nx - 1 ? (heldX[k] + heldX[k + 1]) / 2 : heldX[k];
        const west = i > 0 ? (heldX[k] + heldX[k - 1]) / 2 : heldX[k];
        const south = j < ny - 1 ? (heldY[k] + heldY[k + nx]) / 2 : heldY[k];
        const north = j > 0 ? (heldY[k] + heldY[k - nx]) / 2 : heldY[k];
        made[k] = (east - west + south - north) * WINDS.diverts;
      }
    }
    const open = new Float32Array(size);
    for (let k = 0; k < size; k++) open[k] = metres[k] ? Math.max(WINDS.seeps, Math.exp(-metres[k] / WINDS.detour)) : 1;

    // the way round: a flow down the gradient of `potential`, easier over low ground, that undoes the divergence
    const potential = Poisson.solve(made, open, nx, ny);
    const east = new Float32Array(size);
    const south = new Float32Array(size);
    for (let j = 0, k = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++, k++) {
        const here = potential[k];
        const toEast = i < nx - 1 ? Poisson.face(open[k], open[k + 1]) * (potential[k + 1] - here) : -open[k] * here;
        const toWest = i > 0 ? Poisson.face(open[k], open[k - 1]) * (here - potential[k - 1]) : open[k] * here;
        const toSouth = j < ny - 1 ? Poisson.face(open[k], open[k + nx]) * (potential[k + nx] - here) : -open[k] * here;
        const toNorth = j > 0 ? Poisson.face(open[k], open[k - nx]) * (here - potential[k - nx]) : open[k] * here;
        east[k] = -(toEast + toWest) / 2;
        south[k] = -(toSouth + toNorth) / 2;
      }
    }
    return { east, south };
  }

  /**
   * the wind at the ground: rough land turns it further towards low pressure, to the left of its way north of
   * the equator. The flow above, out of the ground's reach, carries the heat
   */
  getSurface(raster: Raster, wind: Flow): Flow {
    const u = wind.east.slice();
    const v = wind.south.slice();
    if (!WINDS.landTurn) return { east: u, south: v };
    const turn = this.getTurn(raster);
    for (let k = 0; k < u.length; k++) {
      const [cos, sin] = [turn[2 * k], turn[2 * k + 1]];
      if (!sin) continue;
      const east = u[k];
      u[k] = east * cos + v[k] * sin;
      v[k] = v[k] * cos - east * sin;
    }
    return { east: u, south: v };
  }

  /** the cosine and sine, one after the other, of the angle the land turns the wind by at every sample */
  private getTurn(raster: Raster): Float64Array {
    const { nx, ny, deg, lat } = raster;
    let kept = this.turns.get(raster);
    if (kept?.landTurn === WINDS.landTurn && kept.turnFade === WINDS.turnFade) return kept.turn;

    const rough = ClimateRaster.getBlurred(raster, "land", Math.max(1, 1 / deg));
    const turn = new Float64Array(nx * ny * 2);
    for (let j = 0, k = 0; j < ny; j++) {
      const hemisphere = Math.sign(lat[j]) * Math.min(1, Math.abs(lat[j]) / WINDS.turnFade);
      for (let i = 0; i < nx; i++, k++) {
        const angle = (WINDS.landTurn * Math.PI * rough[k] * hemisphere) / 180;
        turn[2 * k] = Math.cos(angle);
        turn[2 * k + 1] = Math.sin(angle);
      }
    }
    kept = { landTurn: WINDS.landTurn, turnFade: WINDS.turnFade, turn };
    this.turns.set(raster, kept);
    return turn;
  }

  /** the Beaufort force of a speed in m/s, not rounded */
  getForce(speed: number): number {
    return Math.min(12, (speed / 0.836) ** (2 / 3));
  }

  /** where a wind comes from, the way winds are named: it blows the other way */
  getCompass(direction: number): string {
    return COMPASS[Math.round(((((direction + 180) % 360) + 360) % 360) / 22.5) % 16];
  }
}

/** sum over the four sides of `open` × (neighbour − here) = `source`, zero beyond the edge: a cascade of halved grids */
const Poisson = {
  face: (a: number, b: number) => (2 * a * b) / (a + b),

  solve(source: Float32Array, open: Float32Array, nx: number, ny: number): Float32Array {
    if (nx <= 12 || ny <= 12) return this.relax(new Float32Array(nx * ny), source, open, nx, ny, 300);

    // the coarse grid: sides summed, openness averaged
    const cx = Math.ceil(nx / 2);
    const cy = Math.ceil(ny / 2);
    const coarseSource = new Float32Array(cx * cy);
    const coarseOpen = new Float32Array(cx * cy);
    const counts = new Uint8Array(cx * cy);
    for (let j = 0, k = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++, k++) {
        const c = (j >> 1) * cx + (i >> 1);
        coarseSource[c] += source[k];
        coarseOpen[c] += open[k];
        counts[c]++;
      }
    }
    for (let c = 0; c < cx * cy; c++) coarseOpen[c] /= counts[c];
    const coarse = this.solve(coarseSource, coarseOpen, cx, cy);

    const potential = new Float32Array(nx * ny);
    for (let j = 0, k = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++, k++) potential[k] = coarse[(j >> 1) * cx + (i >> 1)];
    }
    return this.relax(potential, source, open, nx, ny, 12);
  },

  /** red-black over-relaxation */
  relax(potential: Float32Array, source: Float32Array, open: Float32Array, nx: number, ny: number, sweeps: number) {
    // the openness of the east and south side of every sample, and of all four together; the edge keeps its own
    const east = new Float32Array(nx * ny);
    const south = new Float32Array(nx * ny);
    for (let j = 0, k = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++, k++) {
        east[k] = i < nx - 1 ? this.face(open[k], open[k + 1]) : 0;
        south[k] = j < ny - 1 ? this.face(open[k], open[k + nx]) : 0;
      }
    }
    const all = new Float32Array(nx * ny);
    for (let j = 0, k = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++, k++) {
        all[k] =
          (i < nx - 1 ? east[k] : open[k]) +
          (i > 0 ? east[k - 1] : open[k]) +
          (j < ny - 1 ? south[k] : open[k]) +
          (j > 0 ? south[k - nx] : open[k]);
      }
    }

    const over = 1.8;
    // a row at a time: a short function called often is compiled long before one long loop is
    const relaxRow = (j: number, colour: number) => {
      for (let i = (j + colour) & 1, k = j * nx + i; i < nx; i += 2, k += 2) {
        let around = east[k] * (i < nx - 1 ? potential[k + 1] : 0) + south[k] * (j < ny - 1 ? potential[k + nx] : 0);
        if (i > 0) around += east[k - 1] * potential[k - 1];
        if (j > 0) around += south[k - nx] * potential[k - nx];
        potential[k] += over * ((around - source[k]) / all[k] - potential[k]);
      }
    };
    for (let sweep = 0; sweep < sweeps * 2; sweep++) {
      for (let j = 0; j < ny; j++) relaxRow(j, sweep & 1);
    }
    return potential;
  }
};

export const Winds = new WindsModule();
