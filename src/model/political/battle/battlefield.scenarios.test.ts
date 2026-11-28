// Battlefields built on real generated maps
import { beforeAll, describe, expect, it, vi } from "vitest";
import { generateMap } from "@/model/real-map.testing";
import { BattleScale, COLS, ROWS } from "./battle-scale";
import { BattleSite } from "./battle-site";
import { Battlefields } from "./battlefield";

beforeAll(() => vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} }));
const size = BattleScale.getFieldSize(300);
const MIDDLE = (ROWS / 2) * COLS + COLS / 2;

/** Land cells whose centre is within so many map pixels of the map's edge */
const byEdge = (reach: number): number[] => {
  const { width, height } = options.map.graph;
  return pack.cells.i.filter(i => {
    const [x, y] = pack.cells.p[i];
    return pack.cells.h[i] >= 20 && Math.min(x, y, width - x, height - y) < reach;
  });
};

describe("battlefield on a real map", () => {
  it("keeps an island in a lake land, as the map draws it", async () => {
    await generateMap({ seed: "probe-1", template: "mediterranean", points: 4000 });
    const { cells } = pack;
    const islands = pack.features.filter(f => f?.land && f.subtype === "lake_island");
    expect(islands.length).toBeGreaterThan(0);
    for (const island of islands) {
      const cell = cells.i.find(i => cells.f[i] === island.i && !cells.burg[i] && !cells.r[i]);
      if (cell === undefined) continue;
      const field = Battlefields.cut(Battlefields.build(...cells.p[cell], size), size);
      expect(field.water[MIDDLE], `island ${island.i}`).toBe(0);
      expect(field.lake[MIDDLE] ?? 0).toBe(0);
    }
  });

  it("finds no shore on the map's edge", async () => {
    await generateMap({ seed: "probe-2", template: "taklamakan", points: 4000 });
    const { width, height } = options.map.graph;
    const cells = byEdge(BattleSite.getSpacing() * 0.8);
    expect(cells.length).toBeGreaterThan(10);
    for (const cell of cells) {
      const shore = BattleSite.getShore(pack.cells.p[cell]);
      if (shore)
        expect(Math.min(shore[0], shore[1], width - shore[0], height - shore[1]), `cell ${cell}`).toBeGreaterThan(0.01);
    }
  });
});
