// Where plates meet, told from their cells alone. Lengths are in map units: 1% of the square root of the map area
import type { GridGraph } from "@/types/grid-graph";

interface PlateBorders {
  cells: number[]; // grid cells next to another plate
  others: Int16Array; // by grid cell: the plate across the border, -1 off the borders
  normalX: Float32Array; // by grid cell: unit vector across the border
  normalY: Float32Array;
}

/** what two plates do at their border */
export type BorderType = "colliding" | "parting" | "sliding";

const SLIDING_SPEED = 0.15; // plates closing in or parting slower than this slide past each other
const SMOOTHING = 4; // map units the course of a border is averaged over: cells make it jagged

/** `closing` is how fast the plates close in, negative when they part */
export function getBorderType(closing: number): BorderType {
  if (closing > SLIDING_SPEED) return "colliding";
  return closing < -SLIDING_SPEED ? "parting" : "sliding";
}

/** cell size in map units */
export const getCellSize = (graph: GridGraph): number => 100 / Math.sqrt(graph.points.length);

/** a map unit in pixels */
export const getMapUnit = (graph: GridGraph): number => graph.spacing / getCellSize(graph);

export function findBorders(graph: GridGraph, plateOf: Uint8Array): PlateBorders {
  const { points, cells } = graph;
  const count = points.length;
  const borders: number[] = [];
  const others = new Int16Array(count).fill(-1);
  let normalX = new Float32Array(count);
  let normalY = new Float32Array(count);

  for (let cell = 0; cell < count; cell++) {
    for (const neighbor of cells.c[cell]) {
      if (plateOf[neighbor] === plateOf[cell]) continue;
      others[cell] = plateOf[neighbor];
      normalX[cell] += points[neighbor][0] - points[cell][0];
      normalY[cell] += points[neighbor][1] - points[cell][1];
    }
    if (others[cell] >= 0) borders.push(cell);
  }

  // cells along the same border agree on its course; across it they look the other way
  const rounds = 1 + Math.max(1, Math.round(SMOOTHING / getCellSize(graph)));
  let nextX = new Float32Array(count);
  let nextY = new Float32Array(count);
  for (let round = 0; round < rounds; round++) {
    for (const cell of borders) {
      let x = normalX[cell];
      let y = normalY[cell];
      for (const neighbor of cells.c[cell]) {
        const isSameSide = plateOf[neighbor] === plateOf[cell] && others[neighbor] === others[cell];
        const isAcross = plateOf[neighbor] === others[cell] && others[neighbor] === plateOf[cell];
        if (!isSameSide && !isAcross) continue;
        x += isSameSide ? normalX[neighbor] : -normalX[neighbor];
        y += isSameSide ? normalY[neighbor] : -normalY[neighbor];
      }
      const length = Math.hypot(x, y) || 1;
      nextX[cell] = x / length;
      nextY[cell] = y / length;
    }
    [normalX, nextX] = [nextX, normalX];
    [normalY, nextY] = [nextY, normalY];
  }

  return { cells: borders, others, normalX, normalY };
}

/** give the parts cut off from a plate to the plate around them; `share` of its largest part is the most a part may hold */
export function mergeScraps(graph: GridGraph, plateOf: Uint8Array, share = 1): number[] {
  const neighbors = graph.cells.c;
  const seen = new Uint8Array(plateOf.length);
  const largest: number[][] = [];
  const parts: number[][] = [];

  for (let start = 0; start < plateOf.length; start++) {
    if (seen[start]) continue;
    const plate = plateOf[start];
    const part = [start];
    seen[start] = 1;
    for (const cell of part) {
      for (const neighbor of neighbors[cell]) {
        if (seen[neighbor] || plateOf[neighbor] !== plate) continue;
        seen[neighbor] = 1;
        part.push(neighbor);
      }
    }
    const known = largest[plate] ?? [];
    const smaller = part.length > known.length ? known : part;
    if (smaller !== part) largest[plate] = part;
    if (smaller.length) parts.push(smaller);
  }

  const limits = largest.map(part => part.length * share);
  const merged: number[] = [];
  for (const scrap of parts) {
    const own = plateOf[scrap[0]];
    if (scrap.length > limits[own]) continue;
    const around = scrap.flatMap(cell => neighbors[cell]).find(cell => plateOf[cell] !== own);
    if (around === undefined) continue;
    for (const cell of scrap) plateOf[cell] = plateOf[around];
    merged.push(...scrap);
  }
  return merged;
}

/** by cell: the closest of the given cells and the distance to it in map units */
export function findNearest(graph: GridGraph, from: number[]): { distance: Float32Array; nearest: Uint32Array } {
  const { points, cells } = graph;
  const unit = getMapUnit(graph);
  const distance = new Float32Array(points.length).fill(Infinity);
  const nearest = Uint32Array.from(points.keys());
  for (const cell of from) distance[cell] = 0;

  // ring by ring, every cell takes the closest one its neighbors know of
  const queue = [...from];
  for (const cell of queue) {
    const source = nearest[cell];
    const [x, y] = points[source];
    for (const neighbor of cells.c[cell]) {
      // rounded as it is stored, or a cell would seem to get closer again and again
      const reach = Math.fround(Math.hypot(points[neighbor][0] - x, points[neighbor][1] - y) / unit);
      if (reach >= distance[neighbor]) continue;
      distance[neighbor] = reach;
      nearest[neighbor] = source;
      queue.push(neighbor);
    }
  }
  return { distance, nearest };
}

/** the cell in the middle of every plate: the closest to the mean of its cells, -1 for a plate with none */
export function findMiddles(
  { points }: GridGraph,
  plateOf: Uint8Array,
  plates: number,
  getPenalty: (cell: number) => number = () => 1 // times the squared distance
): number[] {
  const sums = Array.from({ length: plates }, () => ({ x: 0, y: 0, cells: 0 }));
  for (let cell = 0; cell < points.length; cell++) {
    const sum = sums[plateOf[cell]];
    sum.x += points[cell][0];
    sum.y += points[cell][1];
    sum.cells++;
  }

  const middles = sums.map(() => -1);
  const closest = sums.map(() => Infinity);
  for (let cell = 0; cell < points.length; cell++) {
    const plate = plateOf[cell];
    const { x, y, cells } = sums[plate];
    const distance = (points[cell][0] - x / cells) ** 2 + (points[cell][1] - y / cells) ** 2;
    const rank = distance * getPenalty(cell);
    if (rank >= closest[plate]) continue;
    closest[plate] = rank;
    middles[plate] = cell;
  }
  return middles;
}
