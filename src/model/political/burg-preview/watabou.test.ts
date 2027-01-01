import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Routes } from "@/model/economy/routes-generator";
import { Koppen } from "@/model/physical/climate/koppen";
import type { Burg } from "@/types/burg";
import { BurgPreview } from "./burg-preview";
import { WatabouCity, WatabouVillage } from "./watabou";

describe("river and coast", () => {
  const params = (generator: typeof WatabouCity | typeof WatabouVillage, burg: Pick<Burg, "cell" | "port">) =>
    new URL(generator.getLink({ i: 1, x: 0, y: 0, name: "Vel", population: 10, ...burg })).searchParams;

  beforeEach(() => {
    vi.stubGlobal("options", {
      map: {
        seed: "1",
        units: { population: { scale: 1000, urbanization: { rate: 1, density: 10 } } }
      }
    });
    Object.assign(Routes, { isCrossroad: () => false, getConnectivityRate: () => 0 });
    vi.stubGlobal("grid", { cells: { temp: [20] } });
    vi.spyOn(Koppen, "getClass").mockReturnValue("Cfb");
    // River 5 passes coastal cell 1 and meets the sea at cell 2; cell 4 is a riverless coast.
    vi.stubGlobal("pack", {
      cells: {
        r: [5, 5, 5, 0, 0],
        haven: [0, 3, 3, 0, 3],
        biome: [6, 6, 6, 0, 6],
        f: [0, 0, 0, 1, 0],
        g: [0, 0, 0, 0, 0],
        conf: [0, 0, 0, 0, 0],
        p: [
          [0, 0],
          [0, 0],
          [1, 0],
          [1, 1],
          [2, 0]
        ]
      },
      features: [{ cells: 4 }],
      rivers: [{ i: 5, mouth: 2 }]
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["watabou-city", "modern", "natural"],
    ["watabou-village", "cold", "default"]
  ])("uses only styles offered by %s and keeps the default otherwise", async (preview, style, fallback) => {
    const burg = { i: 1, x: 0, y: 0, cell: 0, population: 1, group: "test" };
    const group = { name: "test", order: 1, preview, previewStyle: style };
    options.map.burgs = { groups: [group] };
    const page = (await BurgPreview.get(burg))!;
    expect(new URL(page.link).searchParams.get("style")).toBe(style);
    expect(new URL(page.frame).searchParams.get("style")).toBe(style);
    grid.cells.temp[0] = -10;
    group.previewStyle = "natural";
    expect(new URL((await BurgPreview.get(burg))!.link).searchParams.get("style")).toBe(fallback);
    group.previewStyle = "medieval";
    expect(new URL((await BurgPreview.get(burg))!.link).searchParams.get("style")).toBe(fallback);
  });

  it.each([
    { name: "coastal port before the river mouth", cell: 1, port: 3, water: ["river", "coast"] },
    { name: "coastal port at the river mouth", cell: 2, port: 3, water: ["river", "coast"] },
    { name: "inland river port", cell: 0, port: 3, water: ["river"] },
    { name: "coastal river burg with its harbor disabled", cell: 1, port: 0, water: ["river"] },
    { name: "coastal port without a river", cell: 4, port: 3, water: ["coast"] },
    { name: "riverless burg with its harbor disabled", cell: 4, port: 0, water: [] }
  ])("keeps city water features for a $name", ({ cell, port, water }) => {
    const query = params(WatabouCity, { cell, port });
    const tags = query.get("tags")!.split(",");
    expect(tags.filter(tag => ["river", "coast"].includes(tag))).toEqual(water);
    expect(query.has("sea")).toBe(water.includes("coast"));
  });

  it.each([
    { population: 2.8, size: "small" },
    { population: 15.6, size: "medium" },
    { population: 51.8, size: "large" }
  ])("draws a city of $population thousand people as a $size one", ({ population, size }) => {
    const link = WatabouCity.getLink({ i: 1, x: 0, y: 0, name: "Vel", cell: 0, population });
    expect(new URL(link).searchParams.get("tags")!.split(",")).toContain(size);
  });

  it.each([
    { name: "coastal port before the river mouth", cell: 1, port: 3, water: "estuary" },
    { name: "coastal port at the river mouth", cell: 2, port: 3, water: "estuary" },
    { name: "coastal river burg with its harbor disabled", cell: 1, port: 0, water: "estuary" },
    { name: "inland river port", cell: 0, port: 3, water: "river" },
    { name: "coastal port without a river", cell: 4, port: 3, water: "coast" }
  ])("keeps village water features for a $name", ({ cell, port, water }) => {
    const tags = params(WatabouVillage, { cell, port }).get("tags")!.split(",");
    expect(tags.filter(tag => ["estuary", "river", "coast"].includes(tag))).toEqual([water]);
  });
});
