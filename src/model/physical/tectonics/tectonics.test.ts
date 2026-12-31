import { expect, it } from "vitest";
import { Grid } from "@/model/graph/grid-generator";
import { Tectonics } from "./tectonics";

const size = { width: 960, height: 600 };
const graph = () => Grid.generate("tectonics", { ...size, points: 2000, sampling: "square", jitter: 0.9 });

it("keeps the asked share of land, at sea level or above", () => {
  const cells = graph();
  const settings = { ...Tectonics.rollSettings("1"), land: 0.3, continental: 0.6, edges: "open" as const };
  const { heights } = Tectonics.generate(cells, "1", settings, size);
  const land = heights.filter(h => h >= 20).length / heights.length;
  expect(land).toBeGreaterThan(0.2);
  expect(land).toBeLessThan(0.31);
});

it("keeps land off the map edges when they are closed", () => {
  const cells = graph();
  for (const seed of ["1", "2", "3"]) {
    const settings = { ...Tectonics.rollSettings(seed), edges: "closed" as const };
    const { heights } = Tectonics.generate(cells, seed, settings, size);
    const atEdge = cells.points.flatMap(([x, y], i) => (Math.min(x, y, 960 - x, 600 - y) < 8 ? [heights[i]] : []));
    expect(atEdge.filter(h => h >= 20)).toEqual([]);
  }
});

it("survives the extreme settings", () => {
  const cells = graph();
  const base = Tectonics.rollSettings("1");
  const low = { ...base, plates: 3, continental: 0, land: 0, mountains: 0, roughness: 0, age: 0 };
  const high = { ...base, plates: 20, continental: 1, land: 1, mountains: 2, roughness: 1, age: 1 };
  for (const settings of [low, high]) {
    const { heights } = Tectonics.generate(cells, "1", settings, size);
    expect(Math.max(...heights)).toBeLessThanOrEqual(100);
    expect(heights.some(h => h > 0)).toBe(true);
  }
});

it("survives plates dragged to one point", () => {
  const cells = graph();
  const settings = { ...Tectonics.rollSettings("1"), edges: "open" as const };
  const { plates } = Tectonics.generate(cells, "1", settings, size);
  const customPlates = plates.map((plate, i) => (i < 4 ? { ...plate, x: 0.5, y: 0.5 } : plate));
  const { heights } = Tectonics.generate(cells, "1", { ...settings, customPlates }, size);
  expect(heights.some(h => h >= 20)).toBe(true);
});

it("keeps every plate in one piece", () => {
  const cells = graph();
  const settings = { ...Tectonics.rollSettings("1"), plates: 14, roughness: 1 }; // the borders bend the most
  const { plates, plateOf } = Tectonics.generate(cells, "1", settings, size);
  for (const [plate] of plates.entries()) {
    const all = [...plateOf.keys()].filter(cell => plateOf[cell] === plate);
    const reached = new Set(all.slice(0, 1));
    for (const cell of reached) {
      for (const neighbor of cells.cells.c[cell]) if (plateOf[neighbor] === plate) reached.add(neighbor);
    }
    expect(reached.size).toBe(all.length);
  }
});
