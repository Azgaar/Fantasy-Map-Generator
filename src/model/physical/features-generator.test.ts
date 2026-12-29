import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildHexGraph } from "@/model/graph/voronoi.testing";
import { Toponyms } from "@/model/society/names/toponyms-generator";
import { Features } from "./features-generator";

describe("feature naming", () => {
  beforeAll(async () => {
    await import("./features-generator");
  });

  beforeEach(() => {
    // cells: 0 island (culture 1), 1 land shore of the lake (culture 2), 2 lake, 3 ocean
    globalThis.pack = {
      cells: {
        i: [0, 1, 2, 3],
        culture: [1, 2, 0, 0],
        p: [
          [10, 10],
          [20, 10],
          [30, 10],
          [5, 50]
        ]
      },
      cultures: [{ base: 0 }, { base: 1 }, { base: 2 }],
      features: [
        undefined,
        { i: 1, type: "island", firstCell: 0 },
        { i: 2, type: "lake", firstCell: 2, shoreline: [1] },
        { i: 3, type: "ocean", firstCell: 3, cells: 50 },
        { i: 4, type: "ocean", firstCell: 3, cells: 1, name: "Kept Sea" }
      ]
    } as unknown as typeof pack;
    globalThis.grid = { cells: { i: new Array(1000) } } as unknown as typeof grid;
    globalThis.options = { map: { seed: "1", graph: { width: 100, height: 100 } } } as unknown as typeof options;
  });

  it("names only the features without a name, an island and a lake by what they are", () => {
    const lake = {
      name: "Mere",
      meaning: { pattern: "feature" as const, tokens: ["lake" as const], origin: "english" }
    };
    const island = {
      name: "Sheepey",
      meaning: {
        pattern: "modifier-generic" as const,
        tokens: ["sheep" as const, "island" as const],
        origin: "english"
      }
    };
    const sea = {
      name: "Misty",
      meaning: { pattern: "description" as const, tokens: ["mist" as const], origin: "human-generic" }
    };
    vi.spyOn(Toponyms, "sea").mockReturnValue(sea);
    vi.spyOn(Toponyms, "lake").mockReturnValue(lake);
    vi.spyOn(Toponyms, "island").mockReturnValue(island);
    Features.defineNames();
    expect(pack.features[1]).toMatchObject(island);
    expect(pack.features[2]).toMatchObject(lake);
    expect(pack.features[3]).toMatchObject(sea);
    expect(pack.features[4].name).toBe("Kept Sea");
  });
});

it("outlines a lake by its outer shore when its first cell also touches an inner island", () => {
  const SIZE = 9;
  const graph = buildHexGraph(SIZE);
  const island = 4 * SIZE + 4;
  const lake = [...graph.cells.c[island]];
  graph.cells.h = graph.cells.h.map((height, cell) => (lake.includes(cell) ? 19 : height));
  const area = graph.cells.h.map(() => 100);
  const b = graph.cells.h.map(() => 0);
  globalThis.pack = { ...graph, cells: { ...graph.cells, area, b } } as unknown as typeof pack;
  globalThis.options = { map: { graph: { width: 100, height: 100 } } } as unknown as typeof options;

  Features.markupPack();

  const feature = pack.features[pack.cells.f[lake[0]]];
  expect(feature).toMatchObject({ type: "lake", cells: 6 });
  expect(feature.area).toBeGreaterThan(600); // the lake and the island within it
  expect(feature.shoreline).toHaveLength(12);
  expect(feature.shoreline).not.toContain(island);
});
