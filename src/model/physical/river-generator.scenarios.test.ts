import { beforeAll, expect, it, vi } from "vitest";
import { updateClimate } from "@/model/physical/climate/update-climate";
import { Rivers } from "@/model/physical/river-generator";
import { generateMap } from "../real-map.testing";

beforeAll(() => vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} }));

it("leaves no land cell without a lower neighbor", async () => {
  await generateMap({ seed: "s5", template: "pangea", points: 10000 });
  const { h, b, c, f, i: cells } = pack.cells;
  const heights = Rivers.alterHeights();
  Rivers.resolveDepressions(heights);
  const level = (i: number) =>
    h[i] < 20 && pack.features[f[i]].type === "lake" ? pack.features[f[i]].height : heights[i];
  const isPit = (i: number) => h[i] >= 20 && !b[i] && c[i].every(n => level(n) >= heights[i]);
  expect(Array.from(cells).filter(isPit)).toEqual([]);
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
