import { describe, expect, test } from "vitest";
import { getCoastalDistances, getCoastalWaves } from "./coastal-waves";

const params = {
  width: 800,
  height: 600,
  spacing: 8,
  density: 1,
  length: 1,
  reach: 4,
  seed: "ink",
  distanceAt: () => Infinity
};
const starts = (path: string) => [...path.matchAll(/M([\d.-]+),([\d.-]+)/g)].map(m => [+m[1], +m[2]]);

describe("coastal wave pattern", () => {
  test.each(["waves", "lines"] as const)("renders finite, repeatable %s", type => {
    const path = getCoastalWaves({ ...params, type });
    expect(path.length).toBeGreaterThan(0);
    expect(path).not.toMatch(/NaN|Infinity/);
    expect(path).toBe(getCoastalWaves({ ...params, type }));
    expect(getCoastalWaves({ ...params, type, distanceAt: () => 0 })).toBe("");
    expect(getCoastalWaves({ ...params, type, distanceAt: () => 7 })).toBe("");
  });

  test("redraws identically and varies with the seed", () => {
    expect(getCoastalWaves(params)).toBe(getCoastalWaves(params));
    expect(getCoastalWaves({ ...params, seed: "other" })).not.toBe(getCoastalWaves(params));
  });

  test("higher density adds strokes and longer reach extends coastal waves", () => {
    expect(starts(getCoastalWaves({ ...params, density: 2 })).length).toBeGreaterThan(
      starts(getCoastalWaves(params)).length
    );
    expect(starts(getCoastalWaves({ ...params, reach: 8, distanceAt: () => 5 })).length).toBeGreaterThan(
      starts(getCoastalWaves({ ...params, distanceAt: () => 5 })).length
    );
  });
});

describe("coastal distances", () => {
  test("supports reaches beyond the nine rings in grid.cells.t without changing terrain", () => {
    const heights = [30, ...new Array(20).fill(10)];
    const neighbors = heights.map((_, i) => [i - 1, i + 1].filter(next => next >= 0 && next < heights.length));
    const distances = getCoastalDistances(heights, neighbors, 12);
    expect(Array.from(distances.slice(0, 14))).toEqual(Array.from({ length: 14 }, (_, i) => i));
    expect(distances[14]).toBe(0);
    expect(heights).toEqual([30, ...new Array(20).fill(10)]);
  });
});
