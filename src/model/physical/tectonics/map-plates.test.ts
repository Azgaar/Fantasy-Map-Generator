import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Grid } from "@/model/graph/grid-generator";
import { Options } from "@/model/options/options-model";
import { Plates } from "./map-plates";

beforeEach(() => {
  options = Options.getDefaultOptions();
  options.map.seed = "1";
  options.map.graph = { width: 960, height: 600, points: 2000, sampling: "square", jitter: 0.9 };
  const graph = Grid.generate("plates");
  // a continent with a range from north to south
  graph.cells.h = Uint8Array.from(graph.points, ([x, y]) => {
    if (x < 200 || x > 760 || y < 80 || y > 520) return 10;
    return Math.abs(x - 480) < 30 ? 80 : 30;
  });
  vi.stubGlobal("grid", graph);
});

afterEach(() => vi.unstubAllGlobals());

const cellAt = (x: number, y: number) => Grid.findCell(x, y);

it("estimates plates that collide along a mountain range", () => {
  expect(Plates.getVolcanism(cellAt(480, 300))).toBeGreaterThan(0.5);
  expect(Plates.getVolcanism(cellAt(480, 300))).toBeGreaterThan(Plates.getVolcanism(cellAt(300, 300)));

  const { plateOf, plates } = Plates.get();
  expect(Math.max(...plateOf)).toBe(plates.length - 1);
  for (const { angle, speed } of plates) expect(Number.isFinite(angle) && speed >= 0 && speed <= 1).toBe(true);
});

it("estimates plates for a map with no land", () => {
  grid.cells.h.fill(5);
  for (const cell of grid.points.keys()) expect(Number.isFinite(Plates.getSeismicity(cell))).toBe(true);
});

it("keeps the plates through a small heightmap edit and drops them when the land is reworked", () => {
  const { plateOf } = Plates.get();
  const previous = grid.cells.h.slice();
  grid.cells.h.fill(90, 0, 50);
  Plates.clearIfReworked(previous);
  expect(grid.cells.plate).toBe(plateOf);

  grid.cells.h.fill(90, 0, 500);
  Plates.clearIfReworked(previous);
  expect(grid.plates).toBeUndefined();
});
