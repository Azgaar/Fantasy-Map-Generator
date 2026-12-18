// The climate raster: a regular grid of samples over the Map and a padding around it

import type { Frame, Raster } from "@/types/climate";
import { RASTER } from "./parameters";

class ClimateRasterModule {
  private readonly blurred = new WeakMap<Raster, Map<string, Float32Array>>();

  /** lay the raster over the Map: `metresAt` answers for Map coordinates, 0 for water */
  build(frame: Frame, metresAt: (x: number, y: number) => number, coarse = false): Raster {
    const longer = Math.max(frame.width, frame.height);
    const samples = Math.max(8, Math.min(RASTER.maxSamples, Math.round(longer / frame.spacing)) >> (coarse ? 1 : 0));
    const cols = Math.max(2, Math.round((frame.width / longer) * samples));
    const rows = Math.max(2, Math.round((frame.height / longer) * samples));
    const deg = frame.latT / rows;

    // the padding stops at the poles: there is nothing beyond them
    const pad = Math.ceil(RASTER.padding * samples);
    const oy = Math.max(0, Math.min(pad, Math.floor((90 - frame.latN) / deg)));
    const padSouth = Math.max(0, Math.min(pad, Math.floor((90 + frame.latN - frame.latT) / deg)));
    const ox = pad;
    const nx = cols + 2 * ox;
    const ny = rows + oy + padSouth;

    const stepX = frame.width / cols;
    const stepY = frame.height / rows;
    const lat = new Float32Array(ny);
    for (let j = 0; j < ny; j++) lat[j] = Math.max(-90, Math.min(90, frame.latN - (j - oy + 0.5) * deg));

    const inside = new Float32Array(cols * rows);
    for (let j = 0, k = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++, k++) inside[k] = metresAt((i + 0.5) * stepX, (j + 0.5) * stepY);
    }

    // beyond the Map the sea goes on and the land continues at its edge height
    const metres = new Float32Array(nx * ny);
    const land = new Uint8Array(nx * ny);
    for (let j = 0, k = 0; j < ny; j++) {
      const row = Math.max(0, Math.min(rows - 1, j - oy)) * cols;
      for (let i = 0; i < nx; i++, k++) {
        metres[k] = inside[row + Math.max(0, Math.min(cols - 1, i - ox))];
        land[k] = metres[k] > 0 ? 1 : 0;
      }
    }

    const [sea, lakes] = [new Uint8Array(nx * ny), new Uint8Array(nx * ny)];
    const raster = { nx, ny, ox, oy, cols, rows, stepX, stepY, deg, lat, metres, land, sea, lakes };
    this.markSeas(raster);
    return raster;
  }

  /** water that reaches the edge of the raster or is large enough is sea, a giant lake among it; the rest are lakes */
  private markSeas(raster: Raster): void {
    const { nx, ny, land, sea, lakes, deg } = raster;
    const minSize = RASTER.seaArea / (deg * deg);
    const maxLake = RASTER.lakeArea / (deg * deg);
    let giants = 0;
    const seen = new Uint8Array(nx * ny);
    const queue = new Int32Array(nx * ny);

    for (let start = 0; start < nx * ny; start++) {
      if (land[start] || seen[start]) continue;
      let open = false;
      const size = this.flood(start, land, 0, nx, ny, seen, queue);
      for (let n = 0; n < size && !open; n++) {
        const i = queue[n] % nx;
        const j = (queue[n] - i) / nx;
        open = i === 0 || j === 0 || i === nx - 1 || j === ny - 1;
      }
      if (!open && size < minSize) continue;
      const lake = open || size > maxLake ? 0 : ++giants;
      for (let n = 0; n < size; n++) {
        sea[queue[n]] = 1;
        lakes[queue[n]] = lake;
      }
    }
  }

  /** value of a raster field at Map coordinates, by bilinear sampling */
  sample(field: ArrayLike<number>, raster: Raster, x: number, y: number): number {
    const { nx, ny } = raster;
    const fx = Math.max(0, Math.min(nx - 1.001, x / raster.stepX - 0.5 + raster.ox));
    const fy = Math.max(0, Math.min(ny - 1.001, y / raster.stepY - 0.5 + raster.oy));
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const tx = fx - i;
    const ty = fy - j;
    const k = j * nx + i;
    return (
      (field[k] * (1 - tx) + field[k + 1] * tx) * (1 - ty) + (field[k + nx] * (1 - tx) + field[k + nx + 1] * tx) * ty
    );
  }

  /** a field the raster holds itself, blurred by a radius in samples: kept with the raster, and not to be written to */
  getBlurred(raster: Raster, name: "land" | "sea" | "metres", radius: number): Float32Array {
    const kept = this.blurred.get(raster) ?? new Map<string, Float32Array>();
    this.blurred.set(raster, kept);
    const key = `${name} ${this.getBox(radius)}`;
    const field = kept.get(key) ?? this.blur(new Float32Array(raster[name]), raster.nx, raster.ny, radius);
    kept.set(key, field);
    return field;
  }

  /** blur a field in place by a radius in samples: three box passes, close to a gaussian */
  blur(field: Float32Array, nx: number, ny: number, radius: number): Float32Array {
    const r = this.getBox(radius);
    const rows = new Float32Array(nx * ny);
    const sums = new Float64Array(nx);
    for (let pass = 0; pass < 3; pass++) {
      this.boxRows(field, rows, nx, ny, r);
      this.boxColumns(rows, field, nx, ny, r, sums);
    }
    return field;
  }

  /** half the width of the box whose three passes make a blur of the radius */
  private getBox(radius: number): number {
    return Math.max(1, Math.round(radius / 2));
  }

  /** the mean of the samples within `r` along every row; the edge value goes on */
  private boxRows(from: Float32Array, to: Float32Array, nx: number, ny: number, r: number): void {
    const width = 2 * r + 1;
    for (let j = 0; j < ny; j++) {
      const row = j * nx;
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += from[row + Math.max(0, Math.min(nx - 1, i))];
      for (let i = 0; i < nx; i++) {
        to[row + i] = sum / width;
        sum += from[row + Math.min(nx - 1, i + r + 1)] - from[row + Math.max(0, i - r)];
      }
    }
  }

  /** the same down every column, all columns a row at a time */
  private boxColumns(from: Float32Array, to: Float32Array, nx: number, ny: number, r: number, sums: Float64Array) {
    const width = 2 * r + 1;
    sums.fill(0);
    for (let j = -r; j <= r; j++) {
      const row = Math.max(0, Math.min(ny - 1, j)) * nx;
      for (let i = 0; i < nx; i++) sums[i] += from[row + i];
    }
    for (let j = 0; j < ny; j++) {
      const row = j * nx;
      const below = Math.min(ny - 1, j + r + 1) * nx;
      const above = Math.max(0, j - r) * nx;
      for (let i = 0; i < nx; i++) {
        to[row + i] = sums[i] / width;
        sums[i] += from[below + i] - from[above + i];
      }
    }
  }

  /** collect into `queue` the samples joined to `start` whose mask has the value; returns how many */
  flood(
    start: number,
    mask: Uint8Array,
    value: number,
    nx: number,
    ny: number,
    seen: Uint8Array,
    queue: Int32Array
  ): number {
    let size = 0;
    const visit = (k: number) => {
      if (mask[k] !== value || seen[k]) return;
      seen[k] = 1;
      queue[size++] = k;
    };
    visit(start);
    for (let head = 0; head < size; head++) {
      const k = queue[head];
      const i = k % nx;
      if (i > 0) visit(k - 1);
      if (i < nx - 1) visit(k + 1);
      if (k >= nx) visit(k - nx);
      if (k < nx * (ny - 1)) visit(k + nx);
    }
    return size;
  }

  /** smooth hill of height 1 and radius 1: how a placed input fades to its reach */
  bump(distance: number): number {
    return distance >= 1 ? 0 : (1 - distance * distance) ** 2;
  }

  /**
   * every sample under the same hill for an input wider than tall, or taller than wide: flat along its middle,
   * round at its ends. Its centre and half sizes are in samples
   */
  eachOfHill(
    raster: Raster,
    [ci, cj]: [number, number],
    [wide, tall]: [number, number],
    visit: (k: number, height: number) => void
  ): void {
    const { nx, ny } = raster;
    const round = Math.min(wide, tall);
    for (let j = Math.max(0, Math.floor(cj - tall)); j <= Math.min(ny - 1, Math.ceil(cj + tall)); j++) {
      const y = Math.max(0, Math.abs(j - cj) - (tall - round)) / round;
      if (y >= 1) continue;
      for (let i = Math.max(0, Math.floor(ci - wide)); i <= Math.min(nx - 1, Math.ceil(ci + wide)); i++) {
        const x = Math.max(0, Math.abs(i - ci) - (wide - round)) / round;
        if (x >= 1) continue;
        const height = (1 - Math.min(1, x * x + y * y)) ** 2; // `bump` of the distance, without its root
        if (height) visit(j * nx + i, height);
      }
    }
  }
}

export const ClimateRaster = new ClimateRasterModule();
