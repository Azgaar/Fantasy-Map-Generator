import { describe, expect, it } from "vitest";
import { fmgWaterShore } from "./shore";

describe("fmgWaterShore", () => {
  const p: [number, number][] = [
    [-5, -2],
    [-3, -1],
    [0, 0],
    [3, 1.3],
    [5, 2],
    [5, 6],
    [-5, 6]
  ];
  const graph = {
    cells: {
      t: [1, -1],
      haven: [1, 0],
      f: [0, 1],
      area: [16, 16],
      p: [
        [0, 0.8],
        [1, -2]
      ] as [number, number][]
    },
    vertices: { p, c: p.map((_, i) => (i < 5 ? [0, 1] : [0])) },
    features: [
      { type: "island", vertices: p.map((_, i) => i) },
      { type: "ocean", vertices: [] }
    ]
  };

  it("adds the real shore distance and sample scale when the map scale is known", () => {
    const shore = fmgWaterShore(graph, 0, 0, 0.8, 2)?.shore;
    expect(shore?.km).toBeCloseTo(1.6 * Math.cos(Math.atan(1.3 / 3)), 3);
    expect(shore?.unitKm).toBe(10);
    expect(fmgWaterShore(graph, 0, 0, 0.8)?.shore).not.toHaveProperty("km");
  });

  it("measures a lakeshore from its haven and keeps the bearing without a shore survey", () => {
    const lake = {
      ...graph,
      features: [
        { type: "island", vertices: [] },
        { type: "lake", vertices: graph.features[0].vertices }
      ]
    };
    expect(fmgWaterShore(lake, 0, 0, 0.8, 2)).toMatchObject({ water: "lake", shore: { unitKm: 10 } });
    expect(fmgWaterShore({ ...lake, vertices: undefined }, 0, 0, 0.8)).toEqual({ water: "lake", sea: 0.3908 });
  });
});
