import Alea from "alea";
import { describe, expect, it } from "vitest";
import { Lattice } from "@/model/graph/lattice";
import { calculateVoronoi } from "@/model/graph/voronoi";
import { moveHeights } from "./move-heights";

const SIZE = 30; // slots per side
const settings = { sampling: "square", width: SIZE * 10, height: SIZE * 10, spacing: 10, jitter: 0.9 } as const;
const { points, boundary, cellsX, cellsY } = Lattice.placePoints(settings, Alea("move"));
const neighbors = calculateVoronoi(points, boundary).cells.c;
const graph = { sampling: settings.sampling, spacing: settings.spacing, cellsX, cellsY };

const cellAt = (col: number, row: number) => row * cellsX + col;
// a mountain on cols and rows 5–12 in a sea of 10, its foot at 30
const base = new Uint8Array(cellsX * cellsY).fill(10);
const sources: number[] = [];
for (let row = 5; row <= 12; row++) {
  for (let col = 5; col <= 12; col++) {
    base[cellAt(col, row)] = 30 + col + row;
    sources.push(cellAt(col, row));
  }
}
const shift = Lattice.snapShift(120, 80, graph);
const targets = sources.map(cell => Lattice.shiftSlot(cell, shift, graph));

describe("moveHeights", () => {
  it("cuts heights cell-exact at feather 0 and fills the vacated area from around it", () => {
    const heights = moveHeights(base, neighbors, sources, targets, { feather: 0, copy: false });
    sources.forEach((cell, i) => {
      expect(heights[targets[i]]).toBe(base[cell]);
    });
    const covered = new Set(targets);
    for (const cell of sources) if (!covered.has(cell)) expect(heights[cell]).toBe(10);
  });

  it("leaves the source in place on copy", () => {
    const heights = moveHeights(base, neighbors, sources, targets, { feather: 2, copy: true });
    const covered = new Set(targets);
    for (const cell of sources) if (!covered.has(cell)) expect(heights[cell]).toBe(base[cell]);
  });

  it("blends the pasted edge into the ground under it", () => {
    const heights = moveHeights(base, neighbors, sources, targets, { feather: 2, copy: false });
    const edge = targets[0]; // the moved mountain's corner, now in the sea
    expect(heights[edge]).toBeGreaterThan(10);
    expect(heights[edge]).toBeLessThan(base[sources[0]]);
    const center = targets[sources.indexOf(cellAt(9, 9))];
    expect(heights[center]).toBe(base[cellAt(9, 9)]);
  });
});
