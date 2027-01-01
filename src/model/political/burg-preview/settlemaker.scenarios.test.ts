import { polygonArea } from "d3";
import { expect, it } from "vitest";
import { Koppen } from "@/model/physical/climate/koppen";
import { generateMap, living } from "@/model/real-map.testing";
import { BurgPreview } from "./burg-preview";
import { Settlemaker } from "./settlemaker";

async function decode(link: string) {
  const bytes = Uint8Array.from(Buffer.from(link.split("#i=")[1], "base64url"));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return JSON.parse(await new Response(stream).text()).burg;
}

it("describes the burgs of a real map, the ports with their water", async () => {
  await generateMap({ seed: "settlemaker-1", template: "archipelago", points: 2000 });
  const burgs = living(pack.burgs).filter((_, i) => i % 5 === 0);
  expect(burgs.some(({ port }) => port)).toBe(true);
  for (const burg of burgs) {
    const input = await decode(await Settlemaker.getLink(burg));
    const { name, group, population, harbourWaterKind, waterContext, coastlineGeometry, rivers } = input;
    expect(name).toBe(burg.name);
    expect(group).toBe(burg.group);
    expect(input.koppen).toBe(Koppen.getClass(burg.cell));
    expect(input.biome).toBe(options.map.biomes[pack.cells.biome[burg.cell]].name);
    expect(population).toBeGreaterThan(0);
    expect(Boolean(harbourWaterKind), `port ${burg.i}`).toBe(Boolean(burg.port));
    // what is not finite turns null
    expect(JSON.stringify([waterContext, coastlineGeometry, rivers])).not.toContain("null");
  }
});

it("keeps the wetland name in previews and links with or without polar climate data", async () => {
  await generateMap({ seed: "settlemaker-1", template: "archipelago", points: 2000 });
  const burg = living(pack.burgs)[0];
  const wetland = options.map.biomes.find(biome => biome.types?.includes("wetland"))!;
  pack.cells.biome[burg.cell] = wetland.i;
  grid.cells.temp = grid.cells.temp.slice();
  grid.cells.temp[pack.cells.g[burg.cell]] = -80;

  const page = await BurgPreview.get({ ...burg, group: "town" });
  expect(page?.generator).toBe(Settlemaker);
  expect(page!.frame).toBe(page!.link);
  expect(await decode(page!.link)).toMatchObject({ koppen: "EF", biome: wetland.name });

  grid.cells.prec = new Uint8Array();
  const input = await decode(await Settlemaker.getLink(burg));
  expect(input).not.toHaveProperty("koppen");
  expect(input.biome).toBe(wetland.name);
});

it("exports coastlines without strips flattened by shoreline rounding", async () => {
  await generateMap({ seed: "rare-mediterranean", template: "mediterranean", points: 4000 });
  let coastal = 0;
  for (const burg of living(pack.burgs).filter(({ port }) => port)) {
    const { coastlineGeometry, waterContext } = await decode(await Settlemaker.getLink(burg));
    if (coastlineGeometry.length) coastal++; // river ports may have none
    for (const polygon of coastlineGeometry) expect(Math.abs(polygonArea(polygon))).toBeGreaterThan(1e-8);
    const pieces = waterContext.bodies.flatMap((body: { polygonIndices: number[] }) => body.polygonIndices);
    expect(pieces.sort((a: number, b: number) => a - b)).toEqual(Object.keys(coastlineGeometry).map(Number));
  }
  expect(coastal).toBeGreaterThan(0);
});

it("sends rare burg groups to Settlemaker", async () => {
  await generateMap({ seed: "settlemaker-1", template: "archipelago", points: 2000 });
  const burg = living(pack.burgs)[0];
  for (const group of ["fort", "monastery", "caravanserai", "trading_post"]) {
    const page = await BurgPreview.get({ ...burg, group });
    expect(page?.generator).toBe(Settlemaker);
    expect((await decode(Settlemaker.getAtlasLink(page!.frame)!)).group).toBe(group);
  }
});

it("draws the same town once the map is loaded, though the file does not keep river erosion", async () => {
  await generateMap({ seed: "settlemaker-1", template: "highIsland", points: 2000 });
  const burgs = living(pack.burgs).filter((_, i) => i % 5 === 0);
  const getLinks = () => Promise.all(burgs.map(burg => Settlemaker.getLink(burg)));
  const links = await getLinks();
  const loaded = Uint8Array.from(pack.cells.g, cell => grid.cells.h[cell]);
  expect(loaded).not.toEqual(pack.cells.h);
  pack.cells.h = loaded;
  expect(await getLinks()).toEqual(links);
});

it("keeps the survey unchanged across styles, Atlas exports and custom links", async () => {
  await generateMap({ seed: "settlemaker-1", template: "archipelago", points: 2000 });
  const burg = { ...living(pack.burgs)[0], group: "town" };
  const town = BurgPreview.getGroup(burg)!;
  const original = (await BurgPreview.get(burg))!.link;
  const city = { ...burg, group: "city" };
  const cityLink = (await BurgPreview.get(city))!.link;
  const { hash, search } = new URL(original);
  expect(search).toBe("?theme=natural");
  for (const theme of ["medieval", "natural", "night"] as const) {
    town.previewStyle = theme;
    const page = (await BurgPreview.get(burg))!;
    expect(page.frame).toBe(page.link);
    expect(page.link).toBe(`https://settlemaker.com/fmg?theme=${theme}${hash}`);
    expect(Settlemaker.getAtlasLink(page.frame)).toBe(`https://settlemaker.com/fmg?theme=${theme}&atlas=1${hash}`);
    expect((await BurgPreview.get({ ...burg, link: original }))!.frame).toBe(original);
    expect((await BurgPreview.get(city))!.link).toBe(cityLink);
  }
});
