import type { BufferGeometry } from "three";

const SLACK = 1e-3;

/** The terrain mesh as a grid of heights, in map coordinates */
export interface Surface {
  cols: number;
  rows: number;
  stepX: number;
  stepY: number;
  heightAt(x: number, y: number): number;
}

/** Reads the terrain mesh into a grid of heights once: a raycast scans every triangle per point */
export function getSurface(geometry: BufferGeometry, width: number, height: number, cols: number, rows: number) {
  const vertices = geometry.getAttribute("position");
  const index = geometry.getIndex();
  const heights = new Float32Array(cols * rows);
  const stepX = width / (cols - 1);
  const stepY = height / (rows - 1);

  const corners = index?.count ?? vertices.count;
  const [x, y, z] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; // biome-ignore format: one line
  for (let i = 0; i < corners; i += 3) {
    for (let corner = 0; corner < 3; corner++) {
      const vertex = index ? index.getX(i + corner) : i + corner;
      x[corner] = (vertices.getX(vertex) + width / 2) / stepX;
      y[corner] = (height / 2 - vertices.getY(vertex)) / stepY;
      z[corner] = vertices.getZ(vertex);
    }
    const area = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]);
    if (!area) continue;

    // the grid points within the triangle
    const right = Math.min(Math.floor(Math.max(x[0], x[1], x[2]) + SLACK), cols - 1);
    const bottom = Math.min(Math.floor(Math.max(y[0], y[1], y[2]) + SLACK), rows - 1);
    for (let row = Math.max(Math.ceil(Math.min(y[0], y[1], y[2]) - SLACK), 0); row <= bottom; row++) {
      for (let col = Math.max(Math.ceil(Math.min(x[0], x[1], x[2]) - SLACK), 0); col <= right; col++) {
        const b = ((col - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (row - y[0])) / area;
        const c = ((x[1] - x[0]) * (row - y[0]) - (col - x[0]) * (y[1] - y[0])) / area;
        if (b < -SLACK || c < -SLACK || b + c > 1 + SLACK) continue;
        heights[row * cols + col] = z[0] + b * (z[1] - z[0]) + c * (z[2] - z[0]);
      }
    }
  }

  const heightAt = (mapX: number, mapY: number): number => {
    const x = Math.min(Math.max(mapX / stepX, 0), cols - 1);
    const y = Math.min(Math.max(mapY / stepY, 0), rows - 1);
    const col = Math.min(Math.floor(x), cols - 2);
    const row = Math.min(Math.floor(y), rows - 2);
    const dx = x - col;
    const dy = y - row;

    const corner = row * cols + col;
    const topRight = heights[corner + 1];
    const bottomLeft = heights[corner + cols];
    if (dx + dy < 1) {
      const topLeft = heights[corner];
      return topLeft + dx * (topRight - topLeft) + dy * (bottomLeft - topLeft);
    }
    const bottomRight = heights[corner + cols + 1];
    return bottomRight + (1 - dx) * (bottomLeft - bottomRight) + (1 - dy) * (topRight - bottomRight);
  };

  return { cols, rows, stepX, stepY, heightAt } satisfies Surface;
}
