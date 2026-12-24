import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { KOPPEN_CODES } from "@/data/koppen";
import { Koppen } from "@/model/physical/climate/koppen";
import { Coastline } from "@/model/physical/coastline-generator";
import { Rivers } from "@/model/physical/river-generator";
import { Burgs } from "@/model/political/burgs-generator";
import { getBurgPreview } from "@/services/burg-preview";
import { Settlemaker } from "./index";

function decode(link: string) {
  const url = new URL(link);
  const encoded = new URLSearchParams((url.hash || url.search).slice(1)).get("i")!;
  expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
  return JSON.parse(inflateRawSync(Buffer.from(encoded, "base64url")).toString());
}

const source = {
  i: 179,
  name: "Aujastaths",
  group: "city",
  population: 13.044,
  culture: 9,
  walls: 1,
  plaza: 1,
  temple: 1,
  cell: 0,
  x: 392.83,
  y: 608.64
};

beforeEach(() => {
  const p = [
    [source.x, source.y],
    [391.41, 610.67],
    [392.41, 606.91],
    [394.24, 606.57],
    [395.6, 608.64]
  ];
  vi.stubGlobal("options", {
    map: {
      seed: "307381238",
      graph: { width: 942, height: 937 },
      burgs: { groups: Burgs.getDefaultGroups() },
      biomes: [{ name: "Tropical rainforest" }],
      units: {
        distance: { unit: "mi", scale: 3 },
        height: { exponent: 2 },
        population: { scale: 1000, urbanization: { rate: 1, density: 10 } }
      }
    }
  });
  vi.stubGlobal("grid", { cells: { temp: [22] } });
  vi.stubGlobal("pack", {
    cells: {
      p,
      i: [0, 1, 2, 3, 4],
      c: [[1, 2, 3, 4]],
      h: p.map(() => 23),
      r: [0, 0, 0, 0, 0],
      g: [0],
      biome: [0],
      conf: [0],
      harbor: [],
      haven: [],
      f: [],
      routes: {}
    },
    features: [undefined, { i: 1, type: "island" }],
    cultures: { 9: { name: "Rohand" } },
    routes: [],
    rivers: []
  });
  vi.spyOn(Coastline, "getFeaturePath").mockReturnValue("M0,0H942V937H0Z");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("reproduces the Fornrike approaches and seed without pulling a neighbouring river into Aujastaths", async () => {
  const pts = pack.cells.p.map((xy, i) => [...xy, i]);
  pack.cells.routes[0] = { 1: 275, 2: 275, 3: 1302 };
  Object.assign(pack, {
    routes: [
      { i: 275, group: "roads", type: "market", points: [pts[1], pts[0], pts[2]] },
      { i: 1302, group: "trails", points: [pts[2], pts[3], pts[0]] }
    ],
    rivers: [{ i: 1712, cells: [4, 3], widthFactor: 1, sourceWidth: 0.05 }]
  });
  pack.cells.r[4] = 1712;
  vi.spyOn(Rivers, "addMeandering").mockReturnValue([
    [395.6, 608.64, 100],
    [397, 610, 120]
  ]);
  const { link, preview } = await getBurgPreview(source);
  expect(link).toBe(preview);
  expect(link).toMatch(/^https:\/\/settlemaker\.com\/fmg\?i=/);
  const original = JSON.parse(readFileSync("tests/fixtures/aujastaths.json", "utf8"));
  const expected = decode(original.url);
  expect(expected.seed).toBe(1522852863);
  expect(expected.burg.rivers[0].centreline).toHaveLength(84);
  delete expected.burg.rivers;
  delete expected.burg.waterfront;
  delete expected.burg.urbanDensity;
  delete expected.burg.waterContext.omittedRivers;
  expect(decode(link!)).toEqual(expected);
  options.map.units.population.urbanization.density = 20;
  expect(await getBurgPreview(source)).toEqual({ link, preview });
});

it.each([
  [500, 6000],
  [1000, 6000],
  [1001, 8000],
  [111400, 14000],
  [114400, 14000]
])("leaves renderer defaults automatic for %i people", async (population, radius) => {
  const { link } = await Settlemaker.getPreview({ ...source, name: "桥港", population: population / 1000 });
  const { burg } = decode(link);
  expect(burg).toMatchObject({ name: "桥港", population, roadBearings: [], waterContext: { surveyRadiusM: radius } });
  for (const key of [
    "farmland",
    "engine",
    "planner",
    "theme",
    "colours",
    "detail",
    "geographyLocked",
    "urbanDensity",
    "centreOccupancy",
    "edgeOccupancy"
  ])
    expect(burg).not.toHaveProperty(key);
});

it("uses polar artwork for Ramish Dahaan without changing the wetland on the map", async () => {
  const burg = { ...source, i: 142, name: "Ramish Dahaan", population: 5.626 };
  const biome = options.map.biomes[0];
  biome.name = "Wetland";
  biome.types = ["wetland"];
  grid.cells.temp[0] = 2;
  const climate = vi.spyOn(Koppen, "getClass").mockReturnValue("ET");
  const { link, preview } = await Settlemaker.getPreview(burg);
  expect(preview).toBe(link);
  expect(decode(link).burg).toMatchObject({ name: burg.name, biome: "Tundra", temperature: 2 });
  climate.mockReturnValue("EF");
  expect(decode((await Settlemaker.getPreview(burg)).link).burg.biome).toBe("Glacier");
  expect(biome.name).toBe("Wetland");
});

it("preserves wetland names outside polar climates and respects custom land cover", async () => {
  const biome = options.map.biomes[0];
  biome.name = "Fen";
  biome.types = ["wetland"];
  const climate = vi.spyOn(Koppen, "getClass");
  for (const code of KOPPEN_CODES) {
    if (code.startsWith("E")) continue;
    climate.mockReturnValue(code);
    expect(decode((await Settlemaker.getPreview(source)).link).burg.biome, code).toBe("Fen");
  }
  climate.mockReturnValue("ET");
  expect(decode((await Settlemaker.getPreview(source)).link).burg.biome).toBe("Tundra");
  biome.name = "Alpine meadow";
  biome.types = [];
  expect(decode((await Settlemaker.getPreview(source)).link).burg.biome).toBe("Alpine meadow");
});

it("keeps genuine land approaches, route zero and terrain on each side", async () => {
  pack.cells.routes[0] = { 1: 0, 2: 0, 3: 1, 4: 2 };
  pack.cells.r[0] = pack.cells.r[2] = 7;
  pack.cells.h[2] = 40;
  pack.cells.h[4] = 10;
  Object.assign(pack, {
    routes: [
      {
        i: 0,
        group: "roads",
        points: [
          [0, 2, 1],
          [0, 0, 0],
          [0, -2, 2]
        ]
      },
      {
        i: 1,
        group: "local",
        points: [
          [0, 0, 0],
          [1, 0, 3]
        ]
      },
      {
        i: 2,
        group: "searoutes",
        points: [
          [0, 0, 0],
          [-1, 0, 4]
        ]
      }
    ]
  });
  const { burg } = decode((await Settlemaker.getPreview({ ...source, port: 17, capital: 2 })).link);
  expect(burg).toMatchObject({
    port: true,
    capital: true,
    harbourWaterKind: "river",
    harbourRiverId: "7",
    harbourSize: "large"
  });
  expect(burg.roadBearings).toMatchObject([
    { route_id: "0", kind: "main", bearing_deg: 0, through: true, relief: "ascent", followsRiver: true },
    { route_id: "1", kind: "main", bearing_deg: 90, through: false },
    { route_id: "0", kind: "main", bearing_deg: 180, through: true, relief: "flat", followsRiver: false }
  ]);
});

it("preserves long input in the fragment for preview and external navigation", async () => {
  const name = Array.from({ length: 6000 }, (_, i) => String.fromCharCode(0x4e00 + i)).join("");
  const { link, preview } = await Settlemaker.getPreview({ ...source, name });
  expect(link).toBe(preview);
  expect(link).toMatch(/^https:\/\/settlemaker\.com\/fmg#i=.{8193,}$/);
  expect(decode(link).burg.name).toBe(name);
});

it.each(["capital", "city", "town", "village", "hamlet"])("uses Settlemaker by default for %s", async group => {
  const { link, preview } = await getBurgPreview({ ...source, group });
  expect(link).toMatch(/^https:\/\/settlemaker\.com\/fmg\?i=/);
  expect(preview).toBe(link);
});

it("leaves specialist groups without a default generator", () => {
  for (const group of ["fort", "monastery", "caravanserai", "trading_post"])
    expect(getBurgPreview({ ...source, group })).toEqual({ link: null, preview: null });
});

it.each([
  ["watabou-city", "city-generator"],
  ["watabou-village", "village-generator"],
  ["watabou-dwelling", "dwellings"]
])("honours a stored %s selection until the user restores defaults", async (preview, path) => {
  vi.spyOn(Koppen, "getClass").mockReturnValue("Cfb");
  const group = options.map.burgs.groups.find(g => g.name === source.group)!;
  group.preview = preview;
  options.map.burgs.groups = Burgs.parseStoredGroups(JSON.stringify(options.map.burgs.groups));
  const result = await getBurgPreview(source);
  expect(new URL(result.link!).pathname).toBe(`/${path}/`);
  expect(result.preview).toBe(`${result.link}&preview=1`);
  expect(Coastline.getFeaturePath).not.toHaveBeenCalled();
  options.map.burgs.groups = Burgs.getDefaultGroups();
  expect((await getBurgPreview(source)).link).toMatch(/^https:\/\/settlemaker\.com\/fmg\?i=/);
});

it("respects an explicit custom URL and disabled groups without surveying", () => {
  const link = "https://example.org/town#view";
  expect(getBurgPreview({ ...source, link })).toEqual({ link, preview: link });
  options.map.burgs.groups.find(group => group.name === source.group)!.preview = undefined;
  expect(getBurgPreview(source)).toEqual({ link: null, preview: null });
  expect(Coastline.getFeaturePath).not.toHaveBeenCalled();
});

it("reports invalid input or unavailable compression without a fallback settlement", async () => {
  expect(await getBurgPreview({ ...source, population: 0 })).toMatchObject({
    preview: null,
    link: null,
    error: expect.stringMatching(/population/)
  });
  vi.stubGlobal("CompressionStream", undefined);
  expect(await getBurgPreview(source)).toMatchObject({
    preview: null,
    link: null,
    error: expect.stringMatching(/compression/)
  });
});

it("keeps a custom link available when terrain cannot represent the settlement", async () => {
  const flying = { ...source, flying: true };
  expect(await getBurgPreview(flying)).toMatchObject({
    preview: null,
    link: null,
    error: expect.stringMatching(/flying/)
  });
  const link = "https://example.org/altitude";
  expect(getBurgPreview({ ...flying, link })).toEqual({ link, preview: link });
});

it("shares an in-flight survey and encoding, but refreshes the URL when burg details change", async () => {
  const compressor = vi.spyOn(globalThis, "CompressionStream");
  const [a, b] = await Promise.all([Settlemaker.getPreview(source), Settlemaker.getPreview({ ...source })]);
  expect(a).toEqual(b);
  expect(compressor).toHaveBeenCalledTimes(1);
  const renamed = await Settlemaker.getPreview({ ...source, name: "New Aujastaths" });
  expect(decode(renamed.link).burg.name).toBe("New Aujastaths");
  expect(compressor).toHaveBeenCalledTimes(2);
});
