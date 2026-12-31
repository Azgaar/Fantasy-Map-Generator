import { expect, it, vi } from "vitest";
import "./graph/grid-generator";
import { Grid } from "@/model/graph/grid-generator";
import { Options } from "@/model/options/options-model";
import { Features } from "@/model/physical/features-generator";
import { Resample as Resampler } from "./resample";

it("resamples at the requested density and records it in the map", () => {
  options = Options.getDefaultOptions();
  options.map.graph = { width: 800, height: 600, points: 1000, sampling: "square", jitter: 0.9 };
  options.generation.graph.density = 2;
  vi.stubGlobal("grid", Grid.generate("old"));
  vi.stubGlobal("pack", { cells: { p: [], g: [] }, rivers: [] });
  Object.assign(Features, {
    markupGrid: () => {
      throw new Error("stop after resampling");
    }
  });
  const identity = (x: number, y: number): [number, number] => [x, y];

  try {
    expect(() => Resampler.process({ projection: identity, inverse: identity, scale: 1 })).toThrow(
      "stop after resampling"
    );
    expect(options.map.graph.points).toBe(2000);
    expect(grid.points.length).toBeGreaterThan(1800);
    expect(grid.points.length).toBeLessThan(2200);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("fills a wider extent beyond the old map with sea, keeping the old land", () => {
  options = Options.getDefaultOptions();
  options.map.graph = { width: 400, height: 300, points: 500, sampling: "square", jitter: 0.9 };
  options.generation.graph.density = 1;
  const parent = Grid.generate("old");
  parent.cells.h.fill(50);
  parent.cells.temp = new Int8Array(parent.points.length);
  parent.cells.prec = new Uint8Array(parent.points.length);
  const points = parent.points.map(([x, y]) => [x, y]);
  vi.stubGlobal("grid", parent);
  vi.stubGlobal("pack", { cells: { p: points, g: points.map((_, i) => i) }, rivers: [] });
  Object.assign(Features, {
    markupGrid: () => {
      throw new Error("stop after resampling");
    }
  });
  const project = (x: number, y: number): [number, number] => [x + 200, y];
  const inverse = (x: number, y: number): [number, number] => [x - 200, y];

  try {
    expect(() => Resampler.process({ projection: project, inverse, scale: 1, width: 800, height: 300 })).toThrow(
      "stop after resampling"
    );
    expect(options.map.graph.width).toBe(800);
    grid.points.forEach(([x]: [number, number], cell: number) => {
      const inside = x >= 200 && x <= 600;
      expect(grid.cells.h[cell] >= 20).toBe(inside);
    });
  } finally {
    vi.unstubAllGlobals();
  }
});

it("turns the plate drifts with a mirrored map", () => {
  options = Options.getDefaultOptions();
  options.map.graph = { width: 400, height: 300, points: 500, sampling: "square", jitter: 0.9 };
  options.generation.graph.density = 1;
  const parent = Grid.generate("old");
  parent.cells.h.fill(50);
  parent.cells.temp = new Int8Array(parent.points.length);
  parent.cells.prec = new Uint8Array(parent.points.length);
  parent.cells.plate = Uint8Array.from(parent.points, ([x]) => (x < 200 ? 0 : 1));
  parent.plates = [
    { angle: 0, speed: 1 },
    { angle: Math.PI / 2, speed: 0.5 }
  ];
  const points = parent.points.map(([x, y]) => [x, y]);
  vi.stubGlobal("grid", parent);
  vi.stubGlobal("pack", { cells: { p: points, g: points.map((_, i) => i) }, rivers: [] });
  Object.assign(Features, {
    markupGrid: () => {
      throw new Error("stop after resampling");
    }
  });
  const mirror = (x: number, y: number): [number, number] => [400 - x, y];

  try {
    expect(() => Resampler.process({ projection: mirror, inverse: mirror, scale: 1 })).toThrow("stop after resampling");
    expect(Math.cos(grid.plates![0].angle)).toBeCloseTo(-1);
    expect(Math.sin(grid.plates![1].angle)).toBeCloseTo(1);
    expect(grid.cells.plate![Grid.findCell(350, 150)]).toBe(0);
  } finally {
    vi.unstubAllGlobals();
  }
});
