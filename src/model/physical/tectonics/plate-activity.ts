// How plates move against each other at the border closest to every cell. Lengths are in map units
import type { GridGraph } from "@/types/grid-graph";
import { findBorders, findNearest } from "./plate-borders";
import { getVelocity, type PlateMap } from "./plates";

/** by cell */
export interface Activity {
  distance: Float32Array; // to the closest plate border
  border: Uint32Array; // the cell of its plate at that border
  others: Int16Array; // at the borders: the plate across, -1 off them
  closing: Float32Array; // how fast the plates close in there, negative when they part
  sliding: Float32Array; // how fast they slide past each other
}

export function findActivity(graph: GridGraph, { plateOf, plates }: PlateMap): Activity {
  const { cells, others, normalX, normalY } = findBorders(graph, plateOf);
  const { distance, nearest: border } = findNearest(graph, cells);
  const velocities = plates.map(getVelocity);
  const closing = new Float32Array(plateOf.length);
  const sliding = new Float32Array(plateOf.length);

  for (const cell of cells) {
    const own = velocities[plateOf[cell]];
    const other = velocities[others[cell]];
    const x = own.x - other.x;
    const y = own.y - other.y;
    closing[cell] = x * normalX[cell] + y * normalY[cell];
    sliding[cell] = Math.abs(y * normalX[cell] - x * normalY[cell]);
  }
  for (let cell = 0; cell < plateOf.length; cell++) {
    closing[cell] = closing[border[cell]];
    sliding[cell] = sliding[border[cell]];
  }
  return { distance, border, others, closing, sliding };
}
