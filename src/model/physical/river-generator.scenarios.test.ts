import { beforeAll, expect, it, vi } from "vitest";
import { Rivers } from "@/model/physical/river-generator";
import { log } from "@/utils/logger";
import { generateMap } from "../real-map.testing";

beforeAll(() => vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} }));

it("sets the heights back when depressions stop resolving", async () => {
  await generateMap({ seed: "stalled-depressions", template: "pangea", points: 10000 });
  const { h, t, p, i: cells } = pack.cells;
  const [x, y] = p[Array.from(cells).reduce((a, b) => (t[b] > t[a] ? b : a))];
  for (const i of cells) {
    if (h[i] < 20) continue;
    const distance = Math.hypot(p[i][0] - x, p[i][1] - y);
    const inBowl = distance < 40; // a closed bowl whose pool grows each pass
    h[i] = inBowl ? 30 : 99;
    t[i] = inBowl ? Math.round(distance * 3) + 1 : 127; // outside altered heights reach 100
  }
  const heights = Rivers.alterHeights();
  const warn = vi.spyOn(log, "warn").mockImplementation(() => {});
  Rivers.resolveDepressions(heights);
  expect(heights).toEqual(Rivers.alterHeights());
  expect(warn).toHaveBeenCalledWith("Unresolved depressions: 1. Edit heightmap to fix");
});
