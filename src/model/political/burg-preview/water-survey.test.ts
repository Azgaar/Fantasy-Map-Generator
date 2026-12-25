import { polygonArea, polygonContains } from "d3";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Pack } from "@/model/graph/pack-generator";
import type { Point } from "@/model/graph/voronoi";
import { Coastline } from "@/model/physical/coastline-generator";
import { Rivers } from "@/model/physical/river-generator";
import type { Burg } from "@/model/political/burgs-generator";
import { WaterSurvey } from "./water-survey";

const KM2 = 1e6;

interface Feature {
  type: string;
  subtype?: string;
  square?: [number, number, number, number];
}

/** A map of 100 × 100 km with cells of 5 km. The first feature is the sea, the others are squares, each drawn over the last */
function stubMap(features: Feature[], rivers: { cells: number[]; course: Point[]; flux: number }[] = []) {
  const p = Array.from({ length: 400 }, (_, i): Point => [2.5 + (i % 20) * 5, 2.5 + Math.floor(i / 20) * 5]);
  const covers = ({ square }: Feature, [x, y]: Point) =>
    !square || (x > square[0] && y > square[1] && x < square[2] && y < square[3]);
  const f = p.map(point => features.findLastIndex(feature => covers(feature, point)) + 1);
  const isLand = (cell: number) => features[f[cell] - 1].type === "island";
  const haven = p.map((_, i) => (isLand(i) && [i - 1, i + 1, i - 20, i + 20].find(c => p[c] && !isLand(c))) || 0);
  const r = p.map((_, i) => rivers.findIndex(({ cells }) => cells.includes(i)) + 1);

  options.map.graph = { ...options.map.graph, width: 100, height: 100 };
  options.map.units.distance = { ...options.map.units.distance, unit: "km", scale: 1 };
  vi.stubGlobal("grid", { spacing: 5 });
  vi.stubGlobal("pack", {
    cells: { p, f, r, haven },
    features: [0, ...features.map((feature, i) => ({ ...feature, i: i + 1 }))],
    rivers: rivers.map((river, i) => ({ ...river, i: i + 1, widthFactor: 1, sourceWidth: 0 }))
  });
  vi.spyOn(Pack, "findAll").mockImplementation((x, y, radius) =>
    p.flatMap((point, i) => (Math.hypot(point[0] - x, point[1] - y) <= radius ? [i] : []))
  );
  vi.spyOn(Coastline, "getFeatureShape").mockImplementation(() => ({ points: [], origIndices: [] }));
  vi.spyOn(Coastline, "getFeaturePath").mockImplementation(feature => {
    const [x0, y0, x1, y1] = features[feature.i - 1].square!;
    return `M${x0},${y0}L${x1},${y0}L${x1},${y1}L${x0},${y1}Z`;
  });
  vi.spyOn(Rivers, "addMeandering").mockImplementation(cells => {
    const { course, flux } = rivers.find(river => river.cells === cells)!;
    return course.map(([x, y]) => [x, y, flux]);
  });
  return (x: number, y: number, port = 0) =>
    ({ i: 1, x, y, port, cell: Math.floor(y / 5) * 20 + Math.floor(x / 5) }) as Burg;
}

const waterAt = (survey: WaterSurvey, point: Point) =>
  survey.polygons.filter(polygon => polygonContains(polygon, point)).length;
const getArea = (survey: WaterSurvey) =>
  survey.polygons.reduce((area, polygon) => area + Math.abs(polygonArea(polygon)), 0);

let map: typeof options.map;
beforeEach(() => {
  map = structuredClone(options.map);
});
afterEach(() => {
  options.map = map;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("surveys the reach round a port and on from its shore", () => {
  const burg = stubMap([{ type: "ocean" }, { type: "island", square: [20, 20, 80, 80] }]);
  const inland = new WaterSurvey(burg(50, 76), 6000);
  expect(inland).toMatchObject({ radius: 6000, shore: undefined });

  const port = new WaterSurvey(burg(50, 76, 1), 6000);
  expect(port.radius).toBe(10000);
  expect(port.shore?.lake).toBe(0);
  expect(port.shore?.nearest).toEqual([expect.closeTo(0), expect.closeTo(4000)]);
  expect(getArea(port)).toBeCloseTo(20 * 6 * KM2, -3);
  expect([waterAt(port, [0, 3999]), waterAt(port, [0, 4001])]).toEqual([0, 1]);
});

it("keeps an island in a lake dry with pieces that do not overlap", () => {
  const burg = stubMap([
    { type: "ocean" },
    { type: "island", square: [10, 10, 90, 90] },
    { type: "lake", square: [40, 30, 60, 50] },
    { type: "island", subtype: "lake_island", square: [45, 35, 55, 45] }
  ]);
  const survey = new WaterSurvey(burg(50, 52), 24000);
  expect(survey.bodies).toMatchObject([{ lake: 3, nearest: [expect.closeTo(0), expect.closeTo(-2000)] }]);
  expect(getArea(survey)).toBeCloseTo(300 * KM2, -3);
  expect(waterAt(survey, [0, -12000])).toBe(0);
  for (const point of [
    [-7000, -12000],
    [7000, -12000],
    [0, -4000],
    [0, -20000]
  ] as Point[])
    expect(waterAt(survey, point)).toBe(1);
});

it("lets the coast go on beyond the edge of the map", () => {
  const burg = stubMap([{ type: "ocean" }, { type: "island", square: [0, 0, 52, 100] }]);
  const survey = new WaterSurvey(burg(50, 2), 6000);
  expect(getArea(survey)).toBeCloseTo(4 * 12 * KM2, -3);
  expect([waterAt(survey, [-3000, -5000]), waterAt(survey, [3000, -5000])]).toEqual([0, 1]);
});

it("puts a burg at a confluence on the main river, and on none too far off in its cell", () => {
  const land = [{ type: "ocean" }, { type: "island", square: [0, 0, 100, 100] as [number, number, number, number] }];
  const tributary = {
    cells: [208, 209, 210],
    course: [
      [40, 52],
      [51, 52]
    ] as Point[],
    flux: 50
  };
  const main = {
    cells: [190, 210, 230],
    course: [
      [51, 40],
      [51, 60]
    ] as Point[],
    flux: 5000
  };
  const survey = new WaterSurvey(stubMap(land, [tributary, main])(50, 52), 6000);
  expect(survey.rivers.map(({ id }) => id)).toEqual([1, 2]);
  expect(survey.river).toMatchObject({ id: 2 });
  expect(survey.radius).toBe(7000);

  const far = new WaterSurvey(
    stubMap(land, [
      {
        ...main,
        course: [
          [70, 40],
          [70, 60]
        ]
      }
    ])(50, 52),
    6000
  );
  expect(far).toMatchObject({ river: undefined, radius: 6000 });
});
