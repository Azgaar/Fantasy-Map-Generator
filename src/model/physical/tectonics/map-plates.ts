// The plates of the current map and what they do to it. They are kept with the grid, and estimated from the heights
// on the first need when the map has none. Cells are grid cells, lengths are in map units: see `plate-borders`
import type { GridGraph } from "@/types/grid-graph";
import { SEA_LEVEL } from "@/utils/height-utils";
import { ease } from "@/utils/number-utils";
import { type Activity, findActivity } from "./plate-activity";
import { type BorderType, getBorderType } from "./plate-borders";
import { estimatePlates } from "./plate-estimator";
import type { PlateDrift, PlateMap } from "./plates";

const REWORKED_SHARE = 0.1; // of cells: a heightmap edited more than that gets new plates
const REWORKED_HEIGHT = 10;
const FAULT_WIDTH = 1.2;

/** a plate and what it holds */
export interface PlateStats extends PlateDrift {
  cells: number;
  landCells: number;
  borders: Record<BorderType, number>; // cells along its borders
}

/** the plates on screen and the heights they go with */
interface ShownPlates extends PlateMap {
  heights: ArrayLike<number>;
}

class PlatesModule {
  private readonly activities = new WeakMap<PlateDrift[], Activity>(); // by `plates`: every change makes a new list
  private draft: ShownPlates | null = null;

  get(): PlateMap {
    if (!grid.plates || !grid.cells.plate) this.set(grid, estimatePlates(grid, options.map.seed));
    return { plateOf: grid.cells.plate!, plates: grid.plates! };
  }

  /** the plates on screen: those being edited, else the map's own */
  getShown(): ShownPlates {
    return this.draft ?? { ...this.get(), heights: grid.cells.h };
  }

  /** show plates being edited in place of the map's own, null when the editing is over */
  showDraft(draft: ShownPlates | null): void {
    this.draft = draft;
  }

  set(graph: GridGraph, { plateOf, plates }: PlateMap): void {
    graph.cells.plate = plateOf;
    graph.plates = plates.map(({ angle, speed }) => ({ angle, speed }));
  }

  clear(graph: GridGraph = grid): void {
    delete graph.cells.plate;
    delete graph.plates;
  }

  /** forget the plates if the heightmap was reworked: a small edit leaves what lies under the land */
  clearIfReworked(previousHeights: Uint8Array): void {
    const { h } = grid.cells;
    let changed = 0;
    for (let cell = 0; cell < h.length; cell++) {
      const isCoastMoved = h[cell] >= SEA_LEVEL !== previousHeights[cell] >= SEA_LEVEL;
      if (isCoastMoved || Math.abs(h[cell] - previousHeights[cell]) >= REWORKED_HEIGHT) changed++;
    }
    if (changed > h.length * REWORKED_SHARE) this.clear();
  }

  /** take the plates of the grid the map is resampled from, if it has them; the map may be turned or mirrored */
  carryOver(parent: GridGraph, parentCells: Uint32Array, projection: (x: number, y: number) => [number, number]): void {
    const { plate } = parent.cells;
    if (!plate || !parent.plates) return;
    const [originX, originY] = projection(0, 0);
    const plates = parent.plates.map(({ angle, speed }) => {
      const [x, y] = projection(Math.cos(angle), Math.sin(angle));
      return { angle: Math.atan2(y - originY, x - originX), speed };
    });
    const left = [...new Set(parentCells.map(cell => plate[cell]))].sort((a, b) => a - b); // a part of the map has fewer
    this.set(grid, {
      plateOf: Uint8Array.from(parentCells, cell => left.indexOf(plate[cell])),
      plates: left.map(i => plates[i])
    });
  }

  /** what the shown plates do at the border closest to a cell */
  getBorderType(cell: number): BorderType {
    return getBorderType(this.getActivity(this.getShown()).closing[cell]);
  }

  /** the shown plates in their order */
  getStats(): PlateStats[] {
    const { plateOf, plates, heights } = this.getShown();
    const { distance, closing } = this.getActivity({ plateOf, plates });
    const stats = plates.map(
      (drift): PlateStats => ({ ...drift, cells: 0, landCells: 0, borders: { colliding: 0, parting: 0, sliding: 0 } })
    );
    for (let cell = 0; cell < plateOf.length; cell++) {
      const plate = stats[plateOf[cell]];
      plate.cells++;
      if (heights[cell] >= SEA_LEVEL) plate.landCells++;
      if (distance[cell] === 0) plate.borders[getBorderType(closing[cell])]++;
    }
    return stats;
  }

  /** how likely a volcano is, 0-1: over a sinking plate or in a rift */
  getVolcanism(cell: number): number {
    const { distance, closing } = this.activity;
    const arc = ease(closing[cell], 0.1, 0.5) * (1 - ease(distance[cell], 4, 10));
    const rift = 0.7 * ease(-closing[cell], 0.15, 0.6) * (1 - ease(distance[cell], 1, 5));
    return Math.max(arc, rift);
  }

  /** how hard the ground shakes, 0-1: at any border with much movement */
  getSeismicity(cell: number): number {
    const { distance, closing, sliding } = this.activity;
    const movement = Math.max(closing[cell], sliding[cell], -0.5 * closing[cell]);
    return ease(movement, 0.1, 0.8) * (1 - ease(distance[cell], 2, 10));
  }

  /** how likely a tsunami is at a coast, 0-1: a plate sinking nearby raises the waves */
  getTsunamiRisk(cell: number): number {
    const { distance, closing } = this.activity;
    return ease(closing[cell], 0.1, 0.6) * (1 - ease(distance[cell], 4, 16));
  }

  isOnFault(cell: number): boolean {
    return this.activity.distance[cell] < FAULT_WIDTH;
  }

  private get activity(): Activity {
    return this.getActivity(this.get());
  }

  private getActivity(map: PlateMap): Activity {
    let activity = this.activities.get(map.plates);
    if (!activity) {
      activity = findActivity(grid, map);
      this.activities.set(map.plates, activity);
    }
    return activity;
  }
}

export const Plates = new PlatesModule();
