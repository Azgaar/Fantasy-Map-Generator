// Plates being edited and the land they would give. Land moves with its plate, and the borders gain or lose the relief
// the Tectonics generator gives them: what was not touched stays as it is. Lengths are in map units, shifts in pixels.
// A plate is made of pieces: splitting cuts them, merging hands them over, and each remembers how far it has moved
import { Grid } from "@/model/graph/grid-generator";
import type { Point } from "@/types/global";
import type { GridGraph } from "@/types/grid-graph";
import { FlatQueue } from "@/utils/flat-queue";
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
const MAX_PIECES = 255; // ids are bytes
const OUTSIDE_COST = 20; // of a cut leaving the plate it divides

/** where a cell's ground comes from */
interface Origin {
  cell: number;
  gap: number; // how far the plate has parted from it, 0 on the old ground
}

interface Reach {
  distance: Float32Array; // to the piece's old border
  deepest: number; // of the piece's own cells
  nearest: Uint32Array;
}

export class PlateDraft {
  plates: PlateDrift[]; // a new list on every change
  plateOf: Uint8Array;
  private isDivided = false; // plates were split or merged
  private pieces: Uint8Array; // by cell, before any move
  private pieceOf: Uint8Array; // by cell, as moved
  private owners: number[]; // piece → plate
  private shifts: Point[]; // by piece
  private readonly noise: Noise;
  private readonly unit: number;
  private reaches: Reach[] | null = null; // by piece, found on the first move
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
    this.pieces = this.pieceOf = original.plateOf;
    this.owners = this.plates.map((_, plate) => plate);
    this.shifts = this.plates.map(() => [0, 0]);
    this.noise = createNoise(`${seed}-relief`);
    this.unit = getMapUnit(graph);
  }

  get isChanged(): boolean {
    const isTurned = ({ angle, speed }: PlateDrift, plate: number) =>
      angle !== this.original.plates[plate].angle || speed !== this.original.plates[plate].speed;
    return this.isDivided || this.shifts.some(([x, y]) => x || y) || this.plates.some(isTurned);
  }

  /** whether it was made for the graph as it is now */
  isFor(graph: GridGraph): boolean {
    return graph === this.graph && graph.cells.h === this.heights;
  }

  /** move a plate with the pointer; it stops where another plate would be left with nothing */
  move(plate: number, dx: number, dy: number): void {
    const { shifts } = this;
    const count = new Set(this.plateOf).size;
    this.shifts = shifts.map(([x, y], piece) => (this.owners[piece] === plate ? [x + dx, y + dy] : [x, y]));
    this.layPieces();
    if (new Set(this.plateOf).size < count) {
      this.shifts = shifts;
      this.layPieces();
    }
    this.plates = [...this.plates];
  }

  /** cut a plate in two across its length; the halves drift alike, so the land stays until one of them is changed */
  split(plate: number): void {
    const { owners, shifts } = this;
    const cut = owners.flatMap((owner, piece) => (owner === plate ? [piece] : []));
    if (owners.length + cut.length > MAX_PIECES) return;

    const isFarHalf = this.findFarHalf(plate);
    this.pieces = this.pieces.map((piece, cell) => {
      const index = cut.indexOf(piece);
      if (index < 0) return piece;
      const [x, y] = this.graph.points[cell];
      const [shiftX, shiftY] = shifts[piece];
      return isFarHalf[this.findCell(x + shiftX, y + shiftY)] ? owners.length + index : piece;
    });
    // the new plate comes next to the old one: of two plates alike, the first in the list rides on top
    this.owners = [...owners.map(owner => (owner > plate ? owner + 1 : owner)), ...cut.map(() => plate + 1)];
    this.shifts = [...shifts, ...cut.map((piece): Point => [...shifts[piece]])];
    this.plates = this.plates.toSpliced(plate + 1, 0, { ...this.plates[plate] });
    this.reaches = null;
    this.isDivided = true;
    this.layPieces();
  }

  /** join a plate to the one it has the longest border with, which keeps its drift */
  merge(plate: number): void {
    const borders = this.plates.map(() => 0);
    this.plateOf.forEach((own, cell) => {
      if (own !== plate) return;
      for (const neighbor of this.graph.cells.c[cell]) borders[this.plateOf[neighbor]]++;
    });
    borders[plate] = -1;
    const kept = borders.indexOf(Math.max(...borders));
    if (kept === plate) return;

    this.owners = this.owners
      .map(owner => (owner === plate ? kept : owner))
      .map(owner => (owner > plate ? owner - 1 : owner));
    this.plates = this.plates.toSpliced(plate, 1);
    this.isDivided = true;
    this.layPieces();
  }

  setDrift(plate: number, drift: Partial<PlateDrift>): void {
    this.plates = this.plates.map((own, i) => (i === plate ? { ...own, ...drift } : own));
  }

  /** the heights of the map with these plates */
  getHeights(): Uint8Array {
    if (!this.isChanged) return this.heights.slice();
    const { graph, plates, heights } = this;
    const plateOf = joinAlike({ plateOf: this.plateOf, plates });
    const original = { plateOf: joinAlike(this.original), plates: this.original.plates };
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

  private layPieces(): void {
    this.pieceOf = this.placePieces();
    this.plateOf = this.pieceOf.map(piece => this.owners[piece]);
  }

  /** every cell goes to the piece it lies deepest in for its size, or the least far from: small ones hold their ground */
  private placePieces(): Uint8Array {
    const { graph, pieces, shifts } = this;
    if (shifts.every(([x, y]) => !x && !y)) return pieces;
    this.reaches ??= this.findReaches();
    const known = new Set(pieces);
    const depth = new Float32Array(graph.points.length).fill(-Infinity);
    const pieceOf = new Uint8Array(graph.points.length);
    shifts.forEach((shift, piece) => {
      if (!known.has(piece)) return;
      const { distance, deepest } = this.reaches![piece];
      const isMoved = shift[0] !== 0 || shift[1] !== 0;
      for (let cell = 0; cell < pieceOf.length; cell++) {
        const source = isMoved ? this.findSource(cell, piece) : cell;
        const inside = pieces[source] === piece ? distance[source] / deepest : -distance[source];
        if (inside <= depth[cell]) continue;
        depth[cell] = inside;
        pieceOf[cell] = piece;
      }
    });
    mergeScraps(graph, pieceOf, SCRAP);
    return pieceOf;
  }

  /** by cell: 1 if it is closer to the far end of the plate. Fronts from both ends meet along a winding line */
  private findFarHalf(plate: number): Uint8Array {
    const { graph, plateOf, noise, unit } = this;
    const costs = Float32Array.from(graph.points, ([x, y], cell) => {
      const winding = 1 + 0.9 * noise.fbm(x / unit / 9, y / unit / 9, 3);
      return Math.max(0.2, winding) * (plateOf[cell] === plate ? 1 : OUTSIDE_COST);
    });
    const spread = (starts: number[]) => {
      const distance = new Float64Array(plateOf.length).fill(Infinity);
      const front = new Uint8Array(plateOf.length);
      const queue = new FlatQueue<number>();
      starts.forEach((cell, i) => {
        distance[cell] = 0;
        front[cell] = i;
        queue.push(cell, 0);
      });
      while (queue.length) {
        const reached = queue.peekValue()!;
        const cell = queue.pop();
        if (reached > distance[cell]) continue;
        for (const neighbor of graph.cells.c[cell]) {
          const next = reached + costs[cell] + costs[neighbor];
          if (next >= distance[neighbor]) continue;
          distance[neighbor] = next;
          front[neighbor] = front[cell];
          queue.push(neighbor, next);
        }
      }
      return { distance, front };
    };
    const findEnd = (from: number) => {
      const { distance } = spread([from]);
      return plateOf.reduce((end, own, cell) => (own === plate && distance[cell] > distance[end] ? cell : end), from);
    };
    const end = findEnd(plateOf.indexOf(plate));
    return spread([end, findEnd(end)]).front;
  }

  private findReaches(): Reach[] {
    const { graph, pieces } = this;
    const edges: number[][] = this.owners.map(() => []);
    pieces.forEach((piece, cell) => {
      if (graph.cells.c[cell].some(neighbor => pieces[neighbor] !== piece)) edges[piece].push(cell);
    });
    return edges.map((cells, piece) => {
      const reach = findNearest(graph, cells);
      const deepest = reach.distance.reduce(
        (max, distance, cell) => (pieces[cell] === piece ? Math.max(max, distance) : max),
        1
      );
      return { ...reach, deepest };
    });
  }

  /** the cell that was here before the piece moved; what comes from off the map mirrors its edge */
  private findSource(cell: number, piece: number): number {
    const [shiftX, shiftY] = this.shifts[piece];
    if (!shiftX && !shiftY) return cell;
    const mirror = (value: number, max: number) =>
      minmax(value < 0 ? -value : value > max ? 2 * max - value : value, 0, max);
    const [x, y] = this.graph.points[cell];
    return this.findCell(mirror(x - shiftX, this.size.width), mirror(y - shiftY, this.size.height));
  }

  private findCell(x: number, y: number): number {
    return Grid.findCell(minmax(x, 0, this.size.width), minmax(y, 0, this.size.height), this.graph);
  }

  private findOrigin(cell: number): Origin {
    const piece = this.pieceOf[cell];
    const source = this.findSource(cell, piece);
    if (this.pieces[source] === piece) return { cell: source, gap: 0 };
    const { distance, nearest } = this.reaches![piece];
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

/** plates of the same drift act on the land as one: nothing happens at the border between them */
function joinAlike({ plateOf, plates }: PlateMap): Uint8Array {
  const first = plates.map(({ angle, speed }) =>
    plates.findIndex(other => other.angle === angle && other.speed === speed)
  );
  return plateOf.map(plate => first[plate]);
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
