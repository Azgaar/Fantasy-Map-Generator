import { polygonContains } from "d3";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Routes } from "@/model/economy/routes-generator";
import type { Point } from "@/model/graph/voronoi";
import type { Burg } from "@/types/burg";
import { MagnaUrbis } from "./magna-urbis";
import type { WaterSurvey } from "./water-survey";

let survey: Partial<WaterSurvey>;
vi.mock("./water-survey", () => ({
  WaterSurvey: class {
    constructor() {
      Object.assign(this, { bodies: [], polygons: [] }, survey);
    }
  }
}));

const describeBurg = (burg: Partial<Burg> = {}) => {
  const link = MagnaUrbis.getLink({ i: 1, x: 0, y: 0, cell: 0, name: "Vel", population: 10, ...burg });
  return JSON.parse(new URLSearchParams(new URL(link).hash.slice(1)).get("burg")!);
};

/** The sea beyond a straight shore south of the burg, but for a bay to the east */
const seaSouth = (distance: number): Partial<WaterSurvey> => ({
  bodies: [{ lake: 0, nearest: [0, distance], pieces: [0] }],
  polygons: [
    [
      [-9000, distance],
      [1500, distance],
      [1500, distance - 900],
      [9000, distance - 900],
      [9000, 9000],
      [-9000, 9000]
    ]
  ]
});

beforeEach(() => {
  survey = {};
  vi.stubGlobal("options", {
    map: {
      seed: "1",
      units: {
        population: { scale: 1000, urbanization: { rate: 1, density: 10 } },
        height: { exponent: 2 },
        distance: { unit: "km", scale: 1 }
      }
    }
  });
  vi.stubGlobal("grid", { cells: { temp: [20], prec: [9] } });
  // cell 0 has land to the east and west, and the sea to the south
  vi.stubGlobal("pack", {
    cells: {
      h: [38, 38, 38, 10],
      g: [0, 0, 0, 0],
      f: [2, 2, 2, 1],
      area: [64, 64, 64, 64],
      haven: [3, 0, 0, 0],
      routes: { 0: { 1: 1, 2: 1, 3: 2 } },
      p: [
        [0, 0],
        [10, 0],
        [-10, 0],
        [0, 10]
      ]
    },
    features: [0, { i: 1, type: "ocean" }, { i: 2, type: "island" }],
    routes: [
      {
        i: 1,
        group: "roads",
        points: [
          [-10, 0, 2],
          [0, 0, 0],
          [10, 0, 1]
        ]
      },
      {
        i: 2,
        group: "searoutes",
        points: [
          [0, 0, 0],
          [0, 10, 3]
        ]
      }
    ],
    cultures: [{ base: "human-generic", type: "River" }]
  });
  Object.assign(Routes, { byId: (id: number) => pack.routes.find(({ i }) => i === id) });
});

afterEach(() => vi.unstubAllGlobals());

it("tells the buildings, the climate and the culture of a burg", () => {
  expect(describeBurg({ group: "fort", citadel: 1, walls: 1 })).toMatchObject({
    format: "fmg-burg-v1",
    name: "Vel",
    mfcgSeed: "10001",
    population: 10000,
    group: "fort",
    port: false,
    citadel: true,
    walls: true,
    elevation: 400,
    temperature: 20,
    precipitation: 900,
    culture: { base: "human-generic", type: "River" },
    river: false,
    coast: null
  });
});

it("measures the shore of a burg by the sea, a port or not", () => {
  survey = seaSouth(1200);
  const { coast } = describeBurg();
  expect(coast).toMatchObject({ water: "ocean", sea: 1.5, shore: { distance: 0.267, km: 1.2, unitKm: 4.5 } });
  expect(coast.shore.points).toHaveLength(19);
  expect(coast.shore.points[9]).toEqual([0, 0]);
  // from the east, where the bay is, to the west
  const [east, west] = [coast.shore.points[0], coast.shore.points[18]] as Point[];
  expect(east).toEqual([1, expect.closeTo(-0.2, 1)]);
  expect(west).toEqual([-1, expect.closeTo(0, 1)]);
  expect(describeBurg({ port: 1 }).coast).toEqual(coast);
});

it("turns a burg on the shore to where most of the water is, and one far off to the nearest", () => {
  survey = { ...seaSouth(100), bodies: [{ lake: 0, nearest: [-80, 0], pieces: [0] }] };
  expect(polygonContains(survey.polygons![0], [0, 200])).toBe(true);
  expect(describeBurg().coast.sea).toBeCloseTo(1.5, 1);
  survey = seaSouth(8000);
  expect(describeBurg({ port: 1 }).coast.shore).toMatchObject({ distance: 1, km: 8, unitKm: 8 });
});

it("knows the side of a port whose water is out of reach, and no coast of another burg", () => {
  expect(describeBurg({ port: 1 }).coast).toEqual({ water: "ocean", sea: 1.5 });
  expect(describeBurg().coast).toBeNull();
});

it("draws the river on its side of the burg, from the source on", () => {
  const points: Point[] = [
    [4000, -30000],
    [4000, 0],
    [4000, 30000]
  ];
  survey = { river: { id: 1, points, widths: [50, 50, 50], width: 50 } };
  const { river, network } = describeBurg();
  expect(river).toBe(true);
  expect(network.river.widthKm).toBe(0.05);
  expect(network.river.points).toEqual([-1, -0.667, -0.333, 0, 0.333, 0.667, 1].map(y => [0.05, y]));
});

it("draws the roads that leave the burg by land", () => {
  const east = [0, 0.333, 0.667, 1].map(x => [x, 0]);
  const west = east.map(([x]) => [x && -x, 0]);
  expect(describeBurg().network).toEqual({ roads: [east, west], trails: [] });
});
