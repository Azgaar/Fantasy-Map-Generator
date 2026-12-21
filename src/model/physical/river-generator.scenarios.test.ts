import { beforeAll, expect, it, vi } from "vitest";
import { updateClimate } from "@/model/physical/climate/update-climate";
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

it("leaves no river its own ancestor when a new climate redraws the rivers", async () => {
  await generateMap({ seed: "climate-loops", template: "continents", points: 10000 });
  for (const equator of [5, 27, 0, 30, 15]) {
    options.map.climate.temperature = { equator, northPole: equator - 45, southPole: equator - 45 };
    updateClimate(); // a loop of parents overflows the stack
    for (const lake of pack.features.filter(feature => feature?.type === "lake"))
      for (const id of lake.inlets ?? []) {
        const river = pack.rivers.find(({ i }) => i === id)!;
        expect(river.cells.some(cell => pack.cells.f[cell] === lake.i)).toBe(true);
      }
  }
});

it.each(["outlet", "inlet"])(
  "keeps the inlets of a lake in the basin of its outlet when an %s is locked",
  async kind => {
    await generateMap({ seed: "d4", template: "continents", points: 10000 });
    const openLakes = () =>
      pack.features.filter(f => f?.type === "lake" && f.outlet && f.inlets?.some(i => i !== f.outlet));
    for (const { outlet, inlets } of openLakes())
      Rivers.setLocked(kind === "outlet" ? outlet! : inlets!.find(i => i !== outlet)!, true);

    Rivers.regenerate();

    const basinOf = (id: number) => pack.rivers.find(({ i }) => i === id)!.basin;
    expect(openLakes().length).toBeGreaterThan(0);
    for (const { outlet, inlets } of openLakes())
      for (const inlet of inlets!) expect(basinOf(inlet)).toBe(basinOf(outlet!));
  }
);
