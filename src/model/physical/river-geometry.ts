import type { Point } from "@/model/graph/voronoi";
import type { PackedGraph } from "@/types/packed-graph";
import { meander, projectToNearestEdge } from "@/utils/path-utils";
import type { River } from "./river-generator";

export interface RiverSource {
  cells: Pick<PackedGraph["cells"], "h" | "fl" | "r" | "p">;
  rivers: River[];
  graph: { width: number; height: number };
}

/** Identical course and width calculations for the live map and a worker snapshot. */
export class RiverGeometry {
  constructor(private readonly source: () => RiverSource) {}
  protected FLUX_FACTOR = 500;
  protected MAX_FLUX_WIDTH = 1;
  private LENGTH_FACTOR = 200;
  private LENGTH_STEP_WIDTH = 1 / this.LENGTH_FACTOR;
  private LENGTH_PROGRESSION = [1, 1, 2, 3, 5, 8, 13, 21, 34].map(n => n / this.LENGTH_FACTOR);
  /** meandered course with the index of each cell's anchor among the points */
  getCourse(riverCells: number[], riverPoints: Point[] | null = null) {
    const {
      cells: { h, p },
      graph
    } = this.source();
    return meander(riverCells, p, {
      anchors: riverPoints ?? undefined,
      meandering: 0.5,
      startStep: h[riverCells[0]] < 20 ? 1 : 10,
      isWaterCell: riverCells.map(c => c !== -1 && h[c] < 20),
      bounds: graph,
      endDirection: this.getJoinDirection(riverCells)
    });
  }

  // flow of the river passing through the land cell this one ends in
  getJoinDirection(riverCells: number[]): Point | undefined {
    const { cells, rivers } = this.source();
    const end = riverCells.at(-1)!;
    if (end < 0 || cells.h[end] < 20) return;

    const owner = rivers.find(river => river.i === cells.r[end]); // the river holding the cell, mostly
    const flow = owner && this.getFlowAt(owner, end);
    if (flow) return flow;
    for (const river of rivers) {
      const flow = this.getFlowAt(river, end);
      if (flow) return flow;
    }
  }

  private getFlowAt(river: River, cell: number): Point | undefined {
    const index = river.cells?.indexOf(cell) ?? -1; // old maps hold rivers without cells
    if (index === -1 || index === river.cells.length - 1) return;
    const anchors = this.getRiverPoints(river.cells, river.points);
    const [x0, y0] = anchors[Math.max(index - 1, 0)];
    const [x1, y1] = anchors[index + 1];
    return [x1 - x0, y1 - y0];
  }

  addMeandering(riverCells: number[], riverPoints: Point[] | null = null): [number, number, number][] {
    const { fl } = this.source().cells;
    const { points, anchorIndices } = this.getCourse(riverCells, riverPoints);

    const flux: number[] = new Array(points.length).fill(0);
    anchorIndices.forEach((pointIndex, anchorIndex) => {
      const cellId = riverCells[anchorIndex];
      const fluxCell = cellId === -1 ? riverCells[anchorIndex - 1] : cellId;
      flux[pointIndex] = fl[fluxCell] || 0;
    });

    return points.map(([x, y], idx) => [x, y, flux[idx]]);
  }

  // anchor positions per river cell (cell centers, or override anchors), with -1 cells resolved to the map edge
  getRiverPoints(riverCells: number[], riverPoints: Point[] | null = null): Point[] {
    if (riverPoints) return riverPoints;

    const {
      cells: { p },
      graph
    } = this.source();
    return riverCells.map((cell, i) => {
      if (cell === -1) return projectToNearestEdge(p[riverCells[i - 1]], graph.width, graph.height);
      return p[cell];
    });
  }

  getOffset({
    flux,
    pointIndex,
    widthFactor,
    startingWidth
  }: {
    flux: number;
    pointIndex: number;
    widthFactor: number;
    startingWidth: number;
  }) {
    if (pointIndex === 0) return startingWidth;

    const fluxWidth = Math.min(flux ** 0.7 / this.FLUX_FACTOR, this.MAX_FLUX_WIDTH);
    const lengthWidth =
      pointIndex * this.LENGTH_STEP_WIDTH +
      (this.LENGTH_PROGRESSION[pointIndex] || (this.LENGTH_PROGRESSION.at(-1) as number));
    return widthFactor * (lengthWidth + fluxWidth) + startingWidth;
  }

  getUnroundedWidth(offset: number) {
    return (offset / 1.5) ** 1.8;
  }
}
