// Plates being edited and the land they would give. Land moves with its plate, and the borders gain or lose the relief
// the Tectonics generator gives them: what was not touched stays as it is. Lengths are in map units, shifts in pixels
import { Grid } from "@/model/graph/grid-generator";
import type { Point } from "@/types/global";
import type { GridGraph } from "@/types/grid-graph";
import { SEA_LEVEL } from "@/utils/height-utils";
import { minmax } from "@/utils/number-utils";
import { getBorderRelief, getMovement } from "./border-relief";
import { createNoise, type Noise } from "./noise";
import { type Activity, findActivity } from "./plate-activity";
import { findNearest, getCellSize, getMapUnit, mergeScraps } from "./plate-borders";
import type { PlateDrift, PlateMap } from "./plates";

const UPLIFT_HEIGHT = 45; // height points the generator makes of an uplift of 1
const RANGE_LEFT = 0.35; // of the height a range keeps once nothing pushes it up
const LAND_CRUST = 0.35; // above the sea level: a deeper rift floods the land
const DEEPEST = 0.6; // crust below the sea level at height 4
const SCRAP = 0.1; // of a plate: less than that cut off by a move goes to the plate around

/** where a cell's ground comes from */
interface Origin {
  cell: number;
  gap: number; // how far the plate has parted from it, 0 on the old ground
}

interface Reach {
  distance: Float32Array; // to the plate's old border
  deepest: number; // of the plate's own cells
  nearest: Uint32Array;
}

export class PlateDraft {
  plates: PlateDrift[]; // a new list on every change
  plateOf: Uint8Array;
  private readonly shifts: Point[];
  private readonly noise: Noise;
  private readonly unit: number;
  private reaches: Reach[] | null = null; // by plate, found on the first move
  private oldRelief: { activity: Activity; land: Float32Array } | null = null;

  constructor(
    private readonly graph: GridGraph,
    private readonly original: PlateMap,
    private readonly heights: Uint8Array,
    seed: string,
    private readonly size: { width: number; height: number }
  ) {
    this.plates = structuredClone(original.plates);
    this.plateOf = original.plateOf;
    this.shifts = this.plates.map(() => [0, 0]);
    this.noise = createNoise(`${seed}-relief`);
    this.unit = getMapUnit(graph);
  }

  get isChanged(): boolean {
    const isTurned = ({ angle, speed }: PlateDrift, plate: number) =>
      angle !== this.original.plates[plate].angle || speed !== this.original.plates[plate].speed;
    return this.shifts.some(([x, y]) => x || y) || this.plates.some(isTurned);
  }

  /** whether it was made for the graph as it is now */
  isFor(graph: GridGraph): boolean {
    return graph === this.graph && graph.cells.h === this.heights;
  }

  /** move a plate with the pointer; it stops where another plate would be left with nothing */
  move(plate: number, dx: number, dy: number): void {
    const [x, y] = this.shifts[plate];
    this.shifts[plate] = [x + dx, y + dy];
    const plateOf = this.layPlates();
    const left = new Set(plateOf);
    if (this.original.plates.every((_, i) => left.has(i) || !this.hasCells(i))) this.plateOf = plateOf;
    else this.shifts[plate] = [x, y];
    this.plates = [...this.plates];
  }

  setDrift(plate: number, drift: Partial<PlateDrift>): void {
    this.plates = this.plates.map((own, i) => (i === plate ? { ...own, ...drift } : own));
  }

  /** the heights of the map with these plates */
  getHeights(): Uint8Array {
    if (!this.isChanged) return this.heights.slice();
    const { graph, plateOf, plates, heights, original } = this;
    const origins = Array.from(plateOf, (_, cell) => this.findOrigin(cell));
    const carried = Float32Array.from(origins, ({ cell, gap }) => (gap ? this.fillGap(cell, gap) : heights[cell]));

    this.oldRelief ??= { activity: findActivity(graph, original), land: this.spreadLand(original.plateOf, heights) };
    const relief = { activity: findActivity(graph, { plateOf, plates }), land: this.spreadLand(plateOf, carried) };
    return Uint8Array.from(carried, (height, cell) => {
      const origin = origins[cell];
      const after = this.getRelief(cell, plateOf, relief, origin.cell);
      const before = this.getRelief(origin.cell, original.plateOf, this.oldRelief!, origin.cell);
      return raise(
        height,
        after.uplift - (origin.gap ? 0 : before.uplift),
        after.crust - (origin.gap ? 0 : before.crust)
      );
    });
  }

  private hasCells(plate: number): boolean {
    return this.original.plateOf.includes(plate);
  }

  /** every cell goes to the plate it lies deepest in for its size, or the least far from: small plates hold their ground */
  private layPlates(): Uint8Array {
    if (this.shifts.every(([x, y]) => !x && !y)) return this.original.plateOf;
    const { graph, original, shifts } = this;
    this.reaches ??= this.findReaches();
    const depth = new Float32Array(graph.points.length).fill(-Infinity);
    const plateOf = new Uint8Array(graph.points.length);
    shifts.forEach((shift, plate) => {
      if (!this.hasCells(plate)) return;
      const { distance, deepest } = this.reaches![plate];
      const isMoved = shift[0] !== 0 || shift[1] !== 0;
      for (let cell = 0; cell < plateOf.length; cell++) {
        const source = isMoved ? this.findSource(cell, plate) : cell;
        const inside = original.plateOf[source] === plate ? distance[source] / deepest : -distance[source];
        if (inside <= depth[cell]) continue;
        depth[cell] = inside;
        plateOf[cell] = plate;
      }
    });
    mergeScraps(graph, plateOf, SCRAP);
    return plateOf;
  }

  private findReaches(): Reach[] {
    const { graph, original } = this;
    const edges: number[][] = original.plates.map(() => []);
    original.plateOf.forEach((plate, cell) => {
      if (graph.cells.c[cell].some(neighbor => original.plateOf[neighbor] !== plate)) edges[plate].push(cell);
    });
    return edges.map((cells, plate) => {
      const reach = findNearest(graph, cells);
      const deepest = reach.distance.reduce(
        (max, distance, cell) => (original.plateOf[cell] === plate ? Math.max(max, distance) : max),
        1
      );
      return { ...reach, deepest };
    });
  }

  /** the cell that was here before the plate moved; what comes from off the map mirrors its edge */
  private findSource(cell: number, plate: number): number {
    const [shiftX, shiftY] = this.shifts[plate];
    if (!shiftX && !shiftY) return cell;
    const mirror = (value: number, max: number) =>
      minmax(value < 0 ? -value : value > max ? 2 * max - value : value, 0, max);
    const [x, y] = this.graph.points[cell];
    return Grid.findCell(mirror(x - shiftX, this.size.width), mirror(y - shiftY, this.size.height), this.graph);
  }

  private findOrigin(cell: number): Origin {
    const plate = this.plateOf[cell];
    const source = this.findSource(cell, plate);
    if (this.original.plateOf[source] === plate) return { cell: source, gap: 0 };
    const { distance, nearest } = this.reaches![plate];
    return { cell: nearest[source], gap: distance[source] };
  }

  /** new sea floor between parted plates, falling away from the old ground */
  private fillGap(from: number, gap: number): number {
    const [x, y] = this.graph.points[from];
    const rough = this.noise.fbm(x / this.unit / 6 + gap / 4, y / this.unit / 6, 3) * 0.35;
    const level = Math.max(getLevel(this.heights[from]) - 0.16 * gap + rough, -0.75 * DEEPEST);
    return level >= 0 ? Math.min(this.heights[from], SEA_LEVEL + 4) : getDepth(level);
  }

  /** by cell: how much of the plate around it is land, 0-1 */
  private spreadLand(plateOf: Uint8Array, heights: ArrayLike<number>): Float32Array {
    const { c } = this.graph.cells;
    let land = Float32Array.from(heights, height => (height >= SEA_LEVEL ? 1 : 0));
    const rounds = Math.max(1, Math.round(3 / getCellSize(this.graph)));
    for (let round = 0; round < rounds; round++) {
      land = land.map((own, cell) => {
        let sum = own;
        let count = 1;
        for (const neighbor of c[cell]) {
          if (plateOf[neighbor] !== plateOf[cell]) continue;
          sum += land[neighbor];
          count++;
        }
        return sum / count;
      });
    }
    return land;
  }

  /** `origin` places the cell in the noise, so that a range keeps its shape when it moves */
  private getRelief(
    cell: number,
    plateOf: Uint8Array,
    { activity, land }: { activity: Activity; land: Float32Array },
    origin: number
  ) {
    const { distance, border, others, closing, sliding } = activity;
    const movement = distance[cell] < 26 ? getMovement(closing[cell], sliding[cell]) : null;
    if (!movement) return { uplift: 0, crust: 0 };

    const edge = border[cell];
    const across = this.graph.cells.c[edge].find(neighbor => plateOf[neighbor] === others[edge]) ?? edge;
    const x = this.graph.points[origin][0] / this.unit;
    const y = this.graph.points[origin][1] / this.unit;
    const { noise } = this;
    const strength = minmax(0.95 + 0.9 * noise.fbm(x / 15 + 80, y / 15, 2), 0.35, 1.4);
    const relief = getBorderRelief(movement, {
      distance: distance[cell],
      here: land[edge],
      there: land[across],
      isOnTop: plateOf[cell] < others[edge],
      strength,
      sway: noise.fbm(x / 11, y / 11 + 30, 2) * 3,
      wide: 1.2
    });
    const crests = 0.6 + 0.8 * noise.ridged(x / 6, y / 6, 3);
    return { uplift: relief.uplift * strength * crests, crust: relief.crust };
  }
}

/** crust above the sea level at a height, negative below it */
const getLevel = (height: number): number =>
  height >= SEA_LEVEL ? LAND_CRUST : -DEEPEST * (Math.max(0, SEA_LEVEL - 1 - height) / 15) ** 1.25 - 0.01;

/** the height of a sea floor */
const getDepth = (level: number): number => Math.max(0, SEA_LEVEL - 1 - 15 * (-level / DEEPEST) ** 0.8);

function raise(height: number, uplift: number, crust: number): number {
  if (!uplift && !crust) return height;
  const level = getLevel(height) + crust;
  if (level < 0) return getDepth(level);
  const above = Math.max(0, height - SEA_LEVEL);
  const raised =
    uplift > 0 ? above + uplift * UPLIFT_HEIGHT * Math.max(0, 1 - above / 70) : above + uplift * UPLIFT_HEIGHT;
  return minmax(SEA_LEVEL + Math.max(raised, above * RANGE_LEFT), SEA_LEVEL, 100);
}
