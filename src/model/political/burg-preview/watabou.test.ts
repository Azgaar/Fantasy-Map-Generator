import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Routes } from "@/model/economy/routes-generator";
import { Koppen } from "@/model/physical/climate/koppen";
import type { Burg } from "@/model/political/burgs-generator";
import { BurgPreview } from "./burg-preview";

describe("river and coast", () => {
  const params = (burg: Pick<Burg, "cell"> & Partial<Burg>) => {
    const link = BurgPreview.getShortLink({ i: 1, x: 0, y: 0, name: "Vel", population: 10, group: "city", ...burg });
    return new URL(link!).searchParams;
  };

  beforeEach(() => {
    vi.stubGlobal("options", {
      map: {
        seed: "1",
        units: { population: { scale: 1000, urbanization: { rate: 1, density: 10 } } },
        burgs: {
          groups: [
            { name: "city", preview: "watabou-city" },
            { name: "village", preview: "watabou-village" }
          ]
        }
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
    { name: "coastal port before the river mouth", cell: 1, port: 3, river: "1", coast: "1" },
    { name: "coastal port at the river mouth", cell: 2, port: 3, river: "1", coast: "1" },
    { name: "inland river port", cell: 0, port: 3, river: "1", coast: "0" },
    { name: "coastal river burg with its harbor disabled", cell: 1, port: 0, river: "1", coast: "0" },
    { name: "coastal port without a river", cell: 4, port: 3, river: "0", coast: "1" },
    { name: "riverless burg with its harbor disabled", cell: 4, port: 0, river: "0", coast: "0" }
  ])("keeps city water features for a $name", ({ cell, port, river, coast }) => {
    const query = params({ cell, port });
    expect(query.get("river")).toBe(river);
    expect(query.get("coast")).toBe(coast);
    expect(query.has("sea")).toBe(coast === "1");
  });

  it.each([
    { name: "coastal port before the river mouth", cell: 1, port: 3, water: "estuary" },
    { name: "coastal port at the river mouth", cell: 2, port: 3, water: "estuary" },
    { name: "coastal river burg with its harbor disabled", cell: 1, port: 0, water: "estuary" },
    { name: "inland river port", cell: 0, port: 3, water: "river" },
    { name: "coastal port without a river", cell: 4, port: 3, water: "coast" }
  ])("keeps village water features for a $name", ({ cell, port, water }) => {
    const tags = params({ cell, port, group: "village" }).get("tags")!.split(",");
    expect(tags.filter(tag => ["estuary", "river", "coast"].includes(tag))).toEqual([water]);
  });
});
