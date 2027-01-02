import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Options } from "@/model/options/options-model";
import { Population } from "./population-generator";

// a chain of six land cells and a water cell
function stubMap() {
  const n = 7;
  vi.stubGlobal("pack", {
    cells: {
      i: Array.from({ length: n }, (_, i) => i),
      c: Array.from({ length: n }, (_, i) => [i - 1, i + 1].filter(j => j >= 0 && j < n)),
      p: Array.from({ length: n }, () => [10, 10]),
      culture: [1, 1, 1, 2, 2, 2, 0],
      s: [5, 11, 11, 5, 11, 11, 0],
      area: [7, 7, 13, 7, 7, 13, 16] // average is 10
    },
    cultures: [
      { i: 0, name: "Wildlands", base: 1, type: "Generic" },
      { i: 1, name: "Shwazen", base: 0, type: "Generic", center: 0, development: 33, popFactor: 3.0 },
      { i: 2, name: "Angshire", base: 2, type: "Generic", center: 3, development: 33, popFactor: 0.5 }
    ]
  });
}

beforeEach(() => {
  options = Options.getDefaultOptions();
  options.map.seed = "1";
});
afterEach(() => vi.unstubAllGlobals());

it("population determined by habitability, area, and culture", () => {
  stubMap();
  Population.populateCells();
  expect(pack.cells.pop[0]).toBeCloseTo(5 * 0.7 * 3.0, 4);
  expect(pack.cells.pop[1]).toBeCloseTo(11 * 0.7 * 3.0, 4);
  expect(pack.cells.pop[2]).toBeCloseTo(11 * 1.3 * 3.0, 4);
  expect(pack.cells.pop[3]).toBeCloseTo(5 * 0.7 * 0.5, 4);
  expect(pack.cells.pop[4]).toBeCloseTo(11 * 0.7 * 0.5, 4);
  expect(pack.cells.pop[5]).toBeCloseTo(11 * 1.3 * 0.5, 4);
  expect(pack.cells.pop[6]).toBeCloseTo(0.0, 4);
});
