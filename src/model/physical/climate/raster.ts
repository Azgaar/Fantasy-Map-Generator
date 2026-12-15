// The climate raster: a regular grid of samples over the Map and a padding around it

import type { Frame, Raster } from "@/types/climate";
import { SEA_LEVEL } from "@/utils/height-utils";
import { RASTER } from "./parameters";

class ClimateRasterModule {
  /** lay the raster over the Map: `heightAt` answers for Map coordinates */
  build(frame: Frame, heightAt: (x: number, y: number) => number, coarse = false): Raster {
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
      for (let i = 0; i < cols; i++, k++) inside[k] = toMetres(heightAt((i + 0.5) * stepX, (j + 0.5) * stepY));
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

  /** blur a field in place by a radius in samples: three box passes, close to a gaussian */
  blur(field: Float32Array, nx: number, ny: number, radius: number): Float32Array {
    const r = Math.max(1, Math.round(radius / 2));
    const buffer = new Float32Array(Math.max(nx, ny));
    for (let pass = 0; pass < 3; pass++) {
      for (let j = 0; j < ny; j++) this.boxLine(field, j * nx, 1, nx, r, buffer);
      for (let i = 0; i < nx; i++) this.boxLine(field, i, nx, ny, r, buffer);
    }
    return field;
  }

  private boxLine(field: Float32Array, start: number, stride: number, n: number, r: number, buffer: Float32Array) {
    let sum = 0;
    const at = (index: number) => field[start + Math.max(0, Math.min(n - 1, index)) * stride]; // the edge value goes on
    for (let index = -r; index <= r; index++) sum += at(index);
    for (let index = 0; index < n; index++) {
      buffer[index] = sum / (2 * r + 1);
      sum += at(index + r + 1) - at(index - r);
    }
    for (let index = 0; index < n; index++) field[start + index * stride] = buffer[index];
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

  /** the same hill for an input wider than tall, or taller than wide: flat along its middle, round at its ends */
  hill(dx: number, dy: number, wide: number, tall: number): number {
    const round = Math.min(wide, tall);
    const x = Math.max(0, Math.abs(dx) - (wide - round)) / round;
    const y = Math.max(0, Math.abs(dy) - (tall - round)) / round;
    return this.bump(Math.hypot(x, y));
  }
}

export const ClimateRaster = new ClimateRasterModule();

/** altitude of a height, by the default height exponent */
function toMetres(height: number): number {
  return height < SEA_LEVEL ? 0 : (height - 18) ** 2;
}
