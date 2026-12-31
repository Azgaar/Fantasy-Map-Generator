// Likely plates of a map known by its heights only. Fronts spread from the plate middles, slow down on ranges and
// at sea, and meet there; the drifts are the best fit to what every border looks like
import type { GridGraph } from "@/types/grid-graph";
import { FlatQueue } from "@/utils/flat-queue";
import { SEA_LEVEL } from "@/utils/height-utils";
import { ease } from "@/utils/number-utils";
import { bell, createNoise } from "./noise";
import { findBorders, findMiddles, getCellSize, getMapUnit } from "./plate-borders";
import type { PlateDrift, PlateMap } from "./plates";

const FIRST_PLATES = 18; // more than a map keeps, so that every range gets a border
const PLATES = 10;
const COST = { lowland: 0.6, sea: 2.2, range: 14 }; // of spreading over a map unit
const RANGE_EDGE = 0.15; // how much of a range a cell is, at most, to be a plate middle
const SETTLING_ROUNDS = 3;

export function estimatePlates(graph: GridGraph, seed: string): PlateMap {
  return new PlateEstimator(graph, seed).estimate();
}

class PlateEstimator {
  private readonly count: number;
  private readonly cellSize: number;
  private readonly heights: Uint8Array;
  private readonly neighbors: number[][];
  private readonly land: Float32Array; // 1 on land, 0 at sea
  private readonly ranges: Float32Array; // how much of a mountain range a cell is, 0-1
  private readonly costs: Float32Array;
  private readonly distances: Float32Array;
  private readonly plateOf: Uint8Array;
  private readonly queue = new FlatQueue<number>();

  constructor(
    private readonly graph: GridGraph,
    seed: string
  ) {
    this.count = graph.points.length;
    this.cellSize = getCellSize(graph);
    this.heights = graph.cells.h;
    this.neighbors = graph.cells.c;
    this.distances = new Float32Array(this.count);
    this.plateOf = new Uint8Array(this.count);
    this.land = Float32Array.from(this.heights, height => (height >= SEA_LEVEL ? 1 : 0));
    this.ranges = this.findRanges();
    this.costs = this.getCosts(seed);
  }

  estimate(): PlateMap {
    const firstPlates = this.placePlates();
    for (let round = 0; round < SETTLING_ROUNDS; round++) this.settle(firstPlates);
    const plates = this.joinCalmest(firstPlates);
    return { plateOf: this.plateOf, plates: this.fitDrifts(plates) };
  }

  private findRanges(): Float32Array {
    const ground = Float32Array.from(this.heights, height => Math.max(height, SEA_LEVEL));
    const local = this.blur(ground, 1.2);
    const around = this.blur(ground, 6);
    return local.map((height, cell) => 0.6 * ease(height - around[cell], 2, 14) + 0.4 * ease(height, 38, 65));
  }

  private getCosts(seed: string): Float32Array {
    const noise = createNoise(`${seed}-plates`); // borders wind where nothing else leads them
    const unit = getMapUnit(this.graph);
    return this.ranges.map((range, cell) => {
      const [x, y] = this.graph.points[cell];
      const cost = (this.land[cell] ? COST.lowland : COST.sea) + COST.range * range;
      return Math.max(0.2, cost * (1 + 0.9 * noise.fbm(x / unit / 9, y / unit / 9, 3)));
    });
  }

  /** the first middle is deep inland, each next one is the calm cell hardest to reach from the others */
  private placePlates(): number {
    const inland = this.blur(this.land, 8);
    let next = 0;
    for (let cell = 1; cell < this.count; cell++) {
      if (inland[cell] - this.ranges[cell] > inland[next] - this.ranges[next]) next = cell;
    }

    let plates = 0;
    this.distances.fill(Infinity);
    while (next >= 0 && plates < FIRST_PLATES) {
      this.start(next, plates++);
      this.spread();

      next = -1;
      let farthest = 0;
      for (let cell = 0; cell < this.count; cell++) {
        if (this.ranges[cell] >= RANGE_EDGE || this.distances[cell] <= farthest) continue;
        farthest = this.distances[cell];
        next = cell;
      }
    }
    return plates;
  }

  /** move every middle to the centre of what it holds, and share the map out again */
  private settle(plates: number): void {
    const middles = findMiddles(this.graph, this.plateOf, plates, cell => 1 + 4 * this.ranges[cell]);
    this.distances.fill(Infinity);
    middles.forEach((cell, plate) => {
      this.start(cell, plate);
    });
    this.spread();
  }

  private start(cell: number, plate: number): void {
    this.distances[cell] = 0;
    this.plateOf[cell] = plate;
    this.queue.push(cell, 0);
  }

  private spread(): void {
    const { queue, distances, costs, plateOf, neighbors } = this;
    while (queue.length) {
      const reached = queue.peekValue()!;
      const cell = queue.pop();
      if (reached > distances[cell] + 1e-4) continue;
      for (const neighbor of neighbors[cell]) {
        const distance = reached + (this.cellSize * (costs[cell] + costs[neighbor])) / 2;
        if (distance >= distances[neighbor] - 1e-4) continue;
        distances[neighbor] = distance;
        plateOf[neighbor] = plateOf[cell];
        queue.push(neighbor, distance);
      }
    }
  }

  /** join plates with no range between them, small ones first, until the map has as many as it keeps */
  private joinCalmest(count: number): number {
    const { plateOf, ranges, neighbors } = this;
    // of every two plates: how long their border is and how much of it runs along ranges
    const plates = Array.from({ length: count }, () => ({
      cells: 0,
      lengths: new Float64Array(count),
      heights: new Float64Array(count)
    }));
    for (let cell = 0; cell < this.count; cell++) {
      const plate = plates[plateOf[cell]];
      plate.cells++;
      for (const neighbor of neighbors[cell]) {
        const other = plateOf[neighbor];
        if (other === plateOf[cell]) continue;
        plate.lengths[other]++;
        plate.heights[other] += (ranges[cell] + ranges[neighbor]) / 2;
      }
    }

    const joinedTo = plates.map((_, plate) => plate);
    let left = joinedTo.slice();
    while (left.length > PLATES) {
      let calmest = Infinity;
      let kept = left[0];
      let joined = left[1];
      for (const plate of left) {
        const { cells, lengths, heights } = plates[plate];
        for (const other of left) {
          if (other <= plate || !lengths[other]) continue;
          const area = (cells + plates[other].cells) / this.count;
          const rank = (6 * heights[other]) / lengths[other] + 4 * area - (lengths[other] * this.cellSize) / 60;
          if (rank >= calmest) continue;
          calmest = rank;
          kept = plate;
          joined = other;
        }
      }

      left = left.filter(plate => plate !== joined);
      plates[kept].cells += plates[joined].cells;
      for (const other of left) {
        if (other === kept) continue;
        plates[kept].lengths[other] = plates[other].lengths[kept] += plates[joined].lengths[other];
        plates[kept].heights[other] = plates[other].heights[kept] += plates[joined].heights[other];
      }
      joinedTo.forEach((plate, i) => {
        if (plate === joined) joinedTo[i] = kept;
      });
    }

    for (let cell = 0; cell < this.count; cell++) plateOf[cell] = left.indexOf(joinedTo[plateOf[cell]]);
    return left.length;
  }

  /** least squares: every border cell asks for its two plates to close in or to part */
  private fitDrifts(plates: number): PlateDrift[] {
    const borders = findBorders(this.graph, this.plateOf);
    const ranges = this.blur(this.ranges, 2);
    const shores = this.blur(this.land, 5);
    const size = 2 * plates;
    const rows = Array.from({ length: size }, (_, i) => {
      const row = new Float64Array(size + 1);
      row[i] = Math.max(1, borders.cells.length * 0.01); // keeps drifts nothing asks for near zero
      return row;
    });

    for (const cell of borders.cells) {
      const range = ease(ranges[cell], 0.12, 0.45);
      let closing = 0; // lowland says nothing
      let weight = 0.8;
      if (range > 0.05) {
        closing = 0.9 * range;
        weight = 1 + 3 * range;
      } else if (!this.land[cell]) {
        closing = -0.35 - 0.25 * bell(1 - ease(shores[cell], 0.1, 0.6), 0.5, 0.4); // most in a sea between lands
        weight = 0.6;
      }

      const own = 2 * this.plateOf[cell];
      const other = 2 * borders.others[cell];
      const factors = [
        [own, borders.normalX[cell]],
        [own + 1, borders.normalY[cell]],
        [other, -borders.normalX[cell]],
        [other + 1, -borders.normalY[cell]]
      ];
      for (const [i, factor] of factors) {
        for (const [j, otherFactor] of factors) rows[i][j] += weight * factor * otherFactor;
        rows[i][size] += weight * factor * closing;
      }
    }

    const speeds = solve(rows);
    const drifts = Array.from({ length: plates }, (_, plate) => {
      const x = speeds[2 * plate];
      const y = speeds[2 * plate + 1];
      return { angle: Math.atan2(y, x), speed: Math.hypot(x, y) };
    });
    const fastest = Math.max(...drifts.map(({ speed }) => speed)) || 1;
    return drifts.map(({ angle, speed }) => ({ angle, speed: speed / fastest }));
  }

  /** mean over a square around each cell: cells lie in rows, so a sliding window needs one sweep each way */
  private blur(values: Float32Array, radius: number): Float32Array {
    const { cellsX } = this.graph;
    const cellsY = Math.floor(this.count / cellsX);
    const reach = Math.max(1, Math.round(radius / this.cellSize));
    const result = values.slice();
    const buffer = values.slice();
    for (let round = 0; round < 2; round++) {
      slide(result, buffer, { lines: cellsY, nextLine: cellsX, length: cellsX, next: 1 }, reach);
      slide(buffer, result, { lines: cellsX, nextLine: 1, length: cellsY, next: cellsX }, reach);
    }
    return result;
  }
}

interface Sweep {
  lines: number;
  nextLine: number; // index step between lines
  length: number;
  next: number; // index step along a line
}

function slide(from: Float32Array, to: Float32Array, { lines, nextLine, length, next }: Sweep, reach: number): void {
  for (let line = 0; line < lines; line++) {
    const start = line * nextLine;
    let sum = 0;
    let cells = 0;
    for (let i = -reach; i < length; i++) {
      if (i + reach < length) {
        sum += from[start + (i + reach) * next];
        cells++;
      }
      if (i - reach > 0) {
        sum -= from[start + (i - reach - 1) * next];
        cells--;
      }
      if (i >= 0) to[start + i * next] = sum / cells;
    }
  }
}

/** Gaussian elimination, the right side in the last column; the matrix is positive definite, so no pivoting */
function solve(rows: Float64Array[]): Float64Array {
  const size = rows.length;
  for (let i = 0; i < size; i++) {
    for (let j = i + 1; j < size; j++) {
      const factor = rows[j][i] / rows[i][i];
      if (factor) for (let k = i; k <= size; k++) rows[j][k] -= factor * rows[i][k];
    }
  }

  const result = new Float64Array(size);
  for (let i = size - 1; i >= 0; i--) {
    let value = rows[i][size];
    for (let j = i + 1; j < size; j++) value -= rows[i][j] * result[j];
    result[i] = value / rows[i][i];
  }
  return result;
}
