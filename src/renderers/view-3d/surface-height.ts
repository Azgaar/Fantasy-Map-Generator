import type { BufferGeometry } from "three";

/** Reads the terrain height at a map point from the mesh vertices: a raycast scans every triangle per point */
export function getSurfaceHeight(geometry: BufferGeometry, width: number, height: number, cols: number, rows: number) {
  const vertices = geometry.getAttribute("position");
  const heights = new Float32Array(cols * rows);
  const stepX = width / (cols - 1);
  const stepY = height / (rows - 1);

  for (let i = 0; i < vertices.count; i++) {
    const x = (vertices.getX(i) + width / 2) / stepX;
    const y = (height / 2 - vertices.getY(i)) / stepY;
    const col = Math.round(x);
    const row = Math.round(y);
    // smoothing adds a few border vertices between the steps
    if (Math.abs(x - col) < 0.01 && Math.abs(y - row) < 0.01) heights[row * cols + col] = vertices.getZ(i);
  }

  return (mapX: number, mapY: number): number => {
    const x = Math.min(Math.max(mapX / stepX, 0), cols - 1);
    const y = Math.min(Math.max(mapY / stepY, 0), rows - 1);
    const col = Math.min(Math.floor(x), cols - 2);
    const row = Math.min(Math.floor(y), rows - 2);
    const [dx, dy] = [x - col, y - row];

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
}
