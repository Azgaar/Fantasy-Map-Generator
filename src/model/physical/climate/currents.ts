// Ocean currents: gyres that turn the sea, pressed against the western coast (Stommel, 1948), and the heat they carry

import { extent, least } from "d3";
import type { Flow, PlacedInput, PrevailingWind, Raster } from "@/types/climate";
import { rn } from "@/utils/number-utils";
import { Heat } from "./heat";
import { CURRENTS, PLANET, RASTER } from "./parameters";
import { ClimateRaster } from "./raster";

class CurrentsModule {
  /** surface currents of the gyres: positive strength turns clockwise; zero off the sea */
  solve(raster: Raster, gyres: PlacedInput[]): Flow {
    const { nx, ny, deg } = raster;
    const open = this.getOpenSea(raster);

    // the turning force on the water: each gyre is a hill of it
    const curl = new Float32Array(nx * ny);
    for (const gyre of gyres) {
      const { wide, tall } = this.getSize(raster, gyre);
      // a sea twice as wide runs slower in its middle and faster along its western coast
      const amount = ((gyre.strength / 100) * CURRENTS.drive) / (Math.sqrt(wide * tall) * deg);
      this.forWater(raster, gyre, (k, hill) => {
        curl[k] -= amount * hill;
      });
    }

    // the stream function: zero on land, so the flow follows the coasts and never crosses them
    const stream = this.solveStommel(raster, open, curl);

    const u = new Float32Array(nx * ny);
    const v = new Float32Array(nx * ny);
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1, k = j * nx + 1; i < nx - 1; i++, k++) {
        if (!raster.sea[k]) continue;
        u[k] = (stream[k + nx] - stream[k - nx]) / (2 * deg);
        v[k] = -(stream[k + 1] - stream[k - 1]) / (2 * deg);
      }
    }
    return { east: u, south: v };
  }

  /** the current to show: the gyres' and the drift the wind raises everywhere, turned along the coasts it meets */
  getSurface(raster: Raster, current: Flow, winds: Flow[]): Flow {
    const { nx, ny, sea } = raster;
    const east = Float32Array.from(current.east);
    const south = Float32Array.from(current.south);
    const shore = ClimateRaster.blur(Float32Array.from(raster.land), nx, ny, 2);
    for (let j = 0, k = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++, k++) {
        if (!sea[k]) continue;
        let u = 0;
        let v = 0;
        for (const wind of winds) {
          u += (CURRENTS.windDrift * wind.east[k]) / winds.length;
          v += (CURRENTS.windDrift * wind.south[k]) / winds.length;
        }
        const landEast = shore[i < nx - 1 ? k + 1 : k] - shore[i > 0 ? k - 1 : k];
        const landSouth = shore[j < ny - 1 ? k + nx : k] - shore[j > 0 ? k - nx : k];
        const steep = landEast ** 2 + landSouth ** 2;
        const landward = u * landEast + v * landSouth;
        if (landward > 0) {
          const turned = (Math.min(1, 2 * shore[k]) * landward) / steep; // in full at the coast itself
          u -= turned * landEast;
          v -= turned * landSouth;
        }
        east[k] += u;
        south[k] += v;
      }
    }
    return { east, south };
  }

  /**
   * what a gyre does to the water it carries, °C per unit of time: warmer on its way to the pole, colder on its
   * way back, by its strength and not by its size or its latitude.
   * A lake is too small to add any: its current only carries what its water has
   */
  getHeating(raster: Raster, gyres: PlacedInput[], current: Flow): Float32Array {
    const { nx, ny, deg, lat, lakes } = raster;
    const rate = new Float32Array(nx * ny); // °C per degree towards the pole
    for (const gyre of gyres) {
      const { tall } = this.getSize(raster, gyre);
      const amount = ((Math.abs(gyre.strength) / 100) * CURRENTS.heat) / (tall * deg);
      this.forWater(raster, gyre, (k, hill) => {
        if (hill && !lakes[k]) rate[k] += amount; // all of its round alike
      });
    }

    for (let j = 0, k = 0; j < ny; j++) {
      const north = Math.max(-1, Math.min(1, lat[j] / CURRENTS.turns)); // which way the pole is
      for (let i = 0; i < nx; i++, k++) rate[k] *= -current.south[k] * north;
    }
    return rate;
  }

  /**
   * the gyres the model places itself: in every sea between two prevailing winds that turn it, at their size
   * on the globe, so a small Map shows a part of one and a whole world many
   */
  getOwnGyres(raster: Raster, winds: PrevailingWind[]): PlacedInput[] {
    const { nx, ny, ox, oy, cols, rows, deg, lat, lakes } = raster;
    const open = this.getOpenSea(raster).map((water, k) => (lakes[k] ? 0 : water)); // lakes have their own
    const sorted = winds.toSorted((a, b) => b.latitude - a.latitude);
    const blowsEast = ({ direction }: PrevailingWind) => Math.sin((direction * Math.PI) / 180);
    const smallest = CURRENTS.ownSmallest / deg;
    const beyond = CURRENTS.ownBeyond / deg; // a sea that leaves the raster goes on
    const inset = Math.min(cols, rows) * RASTER.ownInset; // its symbol is whole on the Map
    const gyres: PlacedInput[] = [];

    for (let n = 1; n < sorted.length; n++) {
      const [north, south] = [sorted[n - 1], sorted[n]];
      const strength = Math.round((CURRENTS.ownStrength * (blowsEast(north) - blowsEast(south))) / 2);
      if (Math.abs(strength) < CURRENTS.ownWeakest) continue;

      // its middle is kept on the Map: what is left of a gyre that lies further off is smaller
      const middle = (lat[0] - (north.latitude + south.latitude) / 2) / deg + 0.5; // in samples from the top
      const cj = Math.max(oy + inset, Math.min(oy + rows - inset, middle));
      const left = (north.latitude - south.latitude) / 2 / deg - Math.abs(middle - cj);
      if (left < smallest / 2) continue;
      const tall = Math.max(smallest, left);

      // its sea: the columns that are open water over most of its height, whatever lies on its middle
      const [top, bottom] = [Math.max(0, Math.floor(cj - tall)), Math.min(ny - 1, Math.ceil(cj + tall))];
      const isSea = (i: number) => {
        let water = 0;
        for (let j = top; j <= bottom; j++) water += open[j * nx + i];
        return water * 2 > bottom - top + 1;
      };
      for (let i = 0; i < nx; i++) {
        if (!isSea(i)) continue;
        let west = i;
        while (i + 1 < nx && isSea(i + 1)) i++;
        let east = i + 1;
        if (west === 0) west -= beyond;
        if (east === nx) east += beyond;

        // a sea too wide for one gyre has several side by side
        const parts = Math.ceil(((east - west) * deg) / (2 * CURRENTS.ownWidest));
        const half = (east - west) / parts / 2;
        for (let part = 0; part < parts; part++) {
          const centre = west + (2 * part + 1) * half;
          const ci = Math.max(ox + inset, Math.min(ox + cols - inset, centre));
          const kept = half - Math.abs(centre - ci);
          if (kept < smallest / 2) continue;
          const wide = Math.max(smallest, kept);
          gyres.push({
            x: rn((ci - ox) * raster.stepX, 1),
            y: rn((cj - oy) * raster.stepY, 1),
            reach: rn(Math.min(tall, wide) * raster.stepX, 1),
            ...(wide > tall && { span: rn(wide * raster.stepX, 1) }), // as wide as its sea
            strength
          });
        }
      }
    }
    return [...gyres, ...this.getLakeGyres(raster)];
  }

  /** a weak gyre as large as the lake in every giant one: counter-clockwise in the north, as in the Caspian */
  private getLakeGyres(raster: Raster): PlacedInput[] {
    const { nx, ox, oy, stepX, stepY, lat, lakes } = raster;
    const gyres: PlacedInput[] = [];
    for (let lake = 1; lakes.includes(lake); lake++) {
      const samples = Array.from(lakes.keys()).filter(k => lakes[k] === lake);
      const [west, east] = extent(samples, k => k % nx) as [number, number];
      const [north, south] = extent(samples, k => Math.floor(k / nx)) as [number, number];
      const [ci, cj] = [(west + east) / 2, (north + south) / 2];
      const middle = least(samples, k => Math.hypot((k % nx) - ci, Math.floor(k / nx) - cj))!; // in the water
      const row = Math.floor(middle / nx);
      const reach = rn(((south - north + 1) / 2) * stepY, 1);
      const span = rn(((east - west + 1) / 2) * stepX, 1);
      gyres.push({
        x: rn(((middle % nx) - ox + 0.5) * stepX, 1),
        y: rn((row - oy + 0.5) * stepY, 1),
        reach,
        ...(span !== reach && { span }),
        strength: lat[row] < 0 ? CURRENTS.lakeStrength : -CURRENTS.lakeStrength
      });
    }
    return gyres;
  }

  /** half the size of a gyre in samples */
  private getSize(raster: Raster, { reach, span = reach }: PlacedInput): { wide: number; tall: number } {
    return { wide: Math.max(2, span / raster.stepX), tall: Math.max(2, reach / raster.stepX) };
  }

  /** every sample a gyre turns: a gyre in a giant lake turns that lake alone, any other none of them */
  private forWater(raster: Raster, gyre: PlacedInput, visit: (k: number, hill: number) => void): void {
    const { nx, ny, lakes } = raster;
    const { wide, tall } = this.getSize(raster, gyre);
    const ci = gyre.x / raster.stepX - 0.5 + raster.ox;
    const cj = gyre.y / raster.stepY - 0.5 + raster.oy;
    const lake = lakes[Math.round(cj) * nx + Math.round(ci)] ?? 0;
    for (let j = Math.max(0, Math.floor(cj - tall)); j <= Math.min(ny - 1, Math.ceil(cj + tall)); j++) {
      for (let i = Math.max(0, Math.floor(ci - wide)); i <= Math.min(nx - 1, Math.ceil(ci + wide)); i++) {
        const k = j * nx + i;
        if (lakes[k] === lake) visit(k, ClimateRaster.hill(i - ci, j - cj, wide, tall));
      }
    }
  }

  /** the sea the currents run in: islets too small to stop them count as water */
  private getOpenSea(raster: Raster): Uint8Array {
    const { nx, ny, land, sea, deg } = raster;
    const open = Uint8Array.from(sea);
    const minSize = CURRENTS.minIsland / (deg * deg);
    const seen = new Uint8Array(nx * ny);
    const queue = new Int32Array(nx * ny);

    for (let start = 0; start < nx * ny; start++) {
      if (!land[start] || seen[start]) continue;
      const size = ClimateRaster.flood(start, land, 1, nx, ny, seen, queue);
      if (size < minSize) for (let n = 0; n < size; n++) open[queue[n]] = 1;
    }
    return open;
  }

  /** friction * laplacian(stream) + beta * d(stream)/dx = curl, solved coarse first and then refined */
  private solveStommel(raster: Raster, open: Uint8Array, curl: Float32Array): Float32Array {
    const { nx, ny, deg, lat } = raster;
    const factor = Math.max(1, Math.ceil(Math.max(nx, ny) / 64));

    const coarseX = Math.ceil(nx / factor);
    const coarseY = Math.ceil(ny / factor);
    const coarseOpen = new Uint8Array(coarseX * coarseY);
    const coarseCurl = new Float32Array(coarseX * coarseY);
    const coarseLat = new Float32Array(coarseY);
    for (let j = 0; j < coarseY; j++) {
      const fineJ = Math.min(ny - 1, j * factor + (factor >> 1));
      coarseLat[j] = lat[fineJ];
      for (let i = 0; i < coarseX; i++) {
        const fine = fineJ * nx + Math.min(nx - 1, i * factor + (factor >> 1));
        coarseOpen[j * coarseX + i] = open[fine];
        coarseCurl[j * coarseX + i] = curl[fine];
      }
    }

    const coarse = new Float32Array(coarseX * coarseY);
    this.relax(
      coarse,
      coarseX,
      coarseY,
      deg * factor,
      coarseLat,
      coarseOpen,
      coarseCurl,
      3 * Math.max(coarseX, coarseY)
    );
    if (factor === 1) return coarse;

    const stream = new Float32Array(nx * ny);
    for (let j = 0, k = 0; j < ny; j++) {
      const fy = Math.max(0, Math.min(coarseY - 1.001, (j - (factor >> 1)) / factor));
      const cj = Math.floor(fy);
      for (let i = 0; i < nx; i++, k++) {
        if (!open[k]) continue;
        const fx = Math.max(0, Math.min(coarseX - 1.001, (i - (factor >> 1)) / factor));
        const ci = Math.floor(fx);
        const c = cj * coarseX + ci;
        const top = coarse[c] + (coarse[c + 1] - coarse[c]) * (fx - ci);
        const bottom = coarse[c + coarseX] + (coarse[c + coarseX + 1] - coarse[c + coarseX]) * (fx - ci);
        stream[k] = top + (bottom - top) * (fy - cj);
      }
    }
    this.relax(stream, nx, ny, deg, lat, open, curl, 30);
    return stream;
  }

  private relax(
    stream: Float32Array,
    nx: number,
    ny: number,
    deg: number,
    lat: Float32Array,
    open: Uint8Array,
    curl: Float32Array,
    iterations: number
  ): void {
    const friction = (PLANET.beta * Math.max(CURRENTS.boundaryWidth, deg)) / (deg * deg);
    const over = 1.7;
    for (let iteration = 0; iteration < iterations; iteration++) {
      for (let j = 1; j < ny - 1; j++) {
        const beta = (PLANET.beta * Math.cos((lat[j] * Math.PI) / 180)) / (2 * deg);
        for (let i = 1, k = j * nx + 1; i < nx - 1; i++, k++) {
          if (!open[k]) continue;
          const next =
            (friction * (stream[k - 1] + stream[k + 1] + stream[k - nx] + stream[k + nx]) +
              beta * (stream[k + 1] - stream[k - 1]) -
              curl[k]) /
            (4 * friction);
          stream[k] += over * (next - stream[k]);
        }
      }
    }
  }

  /**
   * sea temperature of a season: water keeps the temperature of where it came from and takes its latitude's
   * slowly; where it is turned away from a coast, cold water rises in its place
   */
  getSeaTemperature(
    raster: Raster,
    baseline: Float32Array,
    current: Flow,
    wind: Flow,
    heating: Float32Array
  ): Float32Array {
    const { nx, ny, deg, sea } = raster;
    // the wind drags the surface along: what a current brought goes on downwind
    const u = current.east.map((speed, k) => speed + CURRENTS.windDrift * wind.east[k]);
    const v = current.south.map((speed, k) => speed + CURRENTS.windDrift * wind.south[k]);
    const own = baseline.map(degrees => Math.max(degrees, CURRENTS.freezes)); // under the ice the water is no colder
    const water = Float32Array.from(own);
    const mixing = CURRENTS.mixing / deg; // against what the current carries, the same on any raster
    const rises = this.getUpwelling(raster, u, v);
    const forgets = raster.lat.map(latitude => 1 / (CURRENTS.memory * Heat.getKeeping(latitude, CURRENTS.sunShare)));

    for (let sweep = 0; sweep < 32; sweep++) {
      const backX = sweep & 1;
      const backY = sweep & 2;
      for (let jj = 1; jj < ny - 1; jj++) {
        const j = backY ? ny - 1 - jj : jj;
        const settles = forgets[j];
        for (let ii = 1; ii < nx - 1; ii++) {
          const i = backX ? nx - 1 - ii : ii;
          const k = j * nx + i;
          if (!sea[k]) continue;
          const ax = Math.abs(u[k]) / deg;
          const ay = Math.abs(v[k]) / deg;

          let mixed = 0;
          let neighbours = 0;
          if (sea[k - 1]) {
            mixed += water[k - 1];
            neighbours++;
          }
          if (sea[k + 1]) {
            mixed += water[k + 1];
            neighbours++;
          }
          if (sea[k - nx]) {
            mixed += water[k - nx];
            neighbours++;
          }
          if (sea[k + nx]) {
            mixed += water[k + nx];
            neighbours++;
          }

          // a share of what arrives, of the latitude's own and of the deep: never beyond what the water has passed
          const fromX = sea[u[k] > 0 ? k - 1 : k + 1] ? (u[k] > 0 ? k - 1 : k + 1) : k;
          const fromY = sea[v[k] > 0 ? k - nx : k + nx] ? (v[k] > 0 ? k - nx : k + nx) : k;
          const deep = own[k] - CURRENTS.deep * Math.max(0, own[k] - CURRENTS.abyss);
          water[k] =
            (ax * water[fromX] + ay * water[fromY] + mixing * mixed + settles * own[k] + rises[k] * deep + heating[k]) /
            (ax + ay + mixing * neighbours + settles + rises[k]);
        }
      }
    }
    return water.map((degrees, k) => Math.max(degrees, CURRENTS.freezes) + baseline[k] - own[k]);
  }

  /** how fast deep water rises: the turning globe pushes surface water to the right of its way in the north, to
   * the left in the south, and where that is away from a coast the deep fills in */
  private getUpwelling(raster: Raster, u: Float32Array, v: Float32Array): Float32Array {
    const { nx, ny, deg, sea, lat } = raster;
    const shore = ClimateRaster.blur(Float32Array.from(raster.land), nx, ny, CURRENTS.shelf / deg);
    const rises = new Float32Array(nx * ny);
    for (let j = 1; j < ny - 1; j++) {
      const turn = Math.max(-1, Math.min(1, lat[j] / CURRENTS.turns));
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        if (!sea[k]) continue;
        const landward = [(shore[k + 1] - shore[k - 1]) / (2 * deg), (shore[k + nx] - shore[k - nx]) / (2 * deg)];
        // a stream running to the pole is too deep and too fast for the deep to come up through it
        const towards = turn > 0 ? Math.max(0, v[k]) : Math.min(0, v[k]);
        const pushed = [-turn * towards, turn * u[k]];
        rises[k] = CURRENTS.upwelling * Math.max(0, -(pushed[0] * landward[0] + pushed[1] * landward[1]));
      }
    }
    return rises;
  }
}

export const Currents = new CurrentsModule();
