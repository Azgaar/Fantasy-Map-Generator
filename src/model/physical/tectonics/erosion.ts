// Rivers cut the rising land into branching ridges and valleys
import type { GridGraph } from "@/types/grid-graph";
import { FlatQueue } from "@/utils/flat-queue";
import type { Noise } from "./noise";

const ROUNDS = 14;
const STEP = 1.1; // time a round covers
const CARVE = 0.62; // how fast flowing water lowers the ground
const OUT_TO_SEA = -1;

interface Terrain {
  graph: GridGraph;
  unit: number; // pixels in a map unit
  land: Float64Array; // height over the sea in crust units, negative at sea
  uplift: Float64Array;
  age: number;
  noise: Noise;
}

/**
 * Raise the land and let its rivers lower it, round by round. In each round water finds its way to the
 * sea, then every cell is cut by the flow it carries: implicit stream power, stable at any step
 */
export function erode({ graph, unit, land, uplift, age, noise }: Terrain): Float64Array {
  const { points, cells } = graph;
  const count = points.length;
  const cellArea = 1e4 / count;
  const cellWidth = Math.sqrt(cellArea);

  const heights = new Float64Array(count);
  const rise = new Float64Array(count);
  const coast: number[] = [];
  for (let i = 0; i < count; i++) {
    if (land[i] < 0) continue;
    const x = points[i][0] / unit;
    const y = points[i][1] / unit;
    rise[i] = uplift[i] * (0.75 + 0.6 * noise.ridged(x / 5, y / 5, 2));
    const bumps = 0.25 * (noise.fbm(x / 4, y / 4, 3) + 0.5); // gives the first rivers a way to choose
    heights[i] = 0.05 + rise[i] * 2 + Math.min(0.4, land[i] * 0.3) + bumps;
    if (cells.c[i].some(neighbor => land[neighbor] < 0)) coast.push(i);
  }

  const flow = new Float64Array(count);
  const outlet = new Int32Array(count);
  const order = new Int32Array(count);
  const seen = new Uint8Array(count);
  const queue = new FlatQueue<number>();

  // cells in the order the sea would flood them, each filled to drain into the one it was reached from
  const drain = (): number => {
    let drained = 0;
    seen.fill(0);
    queue.clear();
    for (const i of coast) {
      seen[i] = 1;
      outlet[i] = OUT_TO_SEA;
      queue.push(i, heights[i]);
    }
    while (queue.length) {
      const i = queue.pop();
      order[drained++] = i;
      for (const neighbor of cells.c[i]) {
        if (seen[neighbor] || land[neighbor] < 0) continue;
        seen[neighbor] = 1;
        outlet[neighbor] = i;
        if (heights[neighbor] <= heights[i]) heights[neighbor] = heights[i] + 1e-4;
        queue.push(neighbor, heights[neighbor]);
      }
    }
    return drained;
  };

  const distance = (a: number, b: number) => Math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1]);
  const findSteepest = (i: number): number => {
    let steepest = outlet[i];
    let max = 0;
    for (const neighbor of cells.c[i]) {
      if (land[neighbor] < 0) continue;
      const slope = (heights[i] - heights[neighbor]) / distance(i, neighbor);
      if (slope <= max) continue;
      max = slope;
      steepest = neighbor;
    }
    return steepest;
  };

  for (let round = 0; round < ROUNDS; round++) {
    const drained = drain();
    for (let k = 0; k < drained; k++) {
      const i = order[k];
      flow[i] = cellArea;
      if (outlet[i] !== OUT_TO_SEA) outlet[i] = findSteepest(i);
    }
    for (let k = drained - 1; k >= 0; k--) {
      const i = order[k];
      if (outlet[i] !== OUT_TO_SEA) flow[outlet[i]] += flow[i];
    }

    const isRising = round < ROUNDS * (1 - age * 0.28); // old land stops rising, its rivers go on
    for (let k = 0; k < drained; k++) {
      const i = order[k];
      const to = outlet[i];
      const length = to === OUT_TO_SEA ? cellWidth : Math.max(0.3 * cellWidth, distance(i, to) / unit);
      const cut = (CARVE * STEP * Math.sqrt(flow[i])) / length;
      const base = to === OUT_TO_SEA ? 0 : heights[to];
      heights[i] = (heights[i] + (isRising ? STEP * rise[i] : 0) + cut * base) / (1 + cut);
    }
  }
  return heights;
}
