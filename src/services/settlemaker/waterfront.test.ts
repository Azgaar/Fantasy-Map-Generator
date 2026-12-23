import { afterEach, expect, it, vi } from "vitest";
import type { RiverSurvey, WaterSurvey } from "./water-context-types";
import { burgWaterfront } from "./waterfront";

const burg = { cell: 0, i: 4050, x: 0, y: 0, port: 0 };
const survey = {
  coastlineGeometry: [
    [
      { x: -6000, y: 1945 },
      { x: 6000, y: 1945 },
      { x: 0, y: 6000 }
    ]
  ],
  waterContext: {
    status: "measured",
    version: 1,
    coordinateSpace: "burg-local-metres",
    surveyRadiusM: 6000,
    geometryErrorM: 0.5,
    bodies: [{ kind: "ocean", featureId: "1", distanceM: 1945, bearingDeg: 180, polygonIndices: [0] }]
  }
} satisfies WaterSurvey;
afterEach(() => vi.unstubAllGlobals());

it("leaves West Sealend inland despite a coastal cell and a neighbouring river", () => {
  vi.stubGlobal("pack", {
    cells: { haven: [1], harbor: [1], f: [0, 1], r: [0, 0, 2896], c: [[1, 2]] },
    features: [{}, { type: "ocean" }]
  });
  expect(burgWaterfront(burg, survey)).toBeUndefined();
  expect(
    burgWaterfront(burg, {
      ...survey,
      coastlineGeometry: [
        [
          { x: -6000, y: -386 },
          { x: 6000, y: -386 },
          { x: 0, y: 1500 }
        ]
      ]
    })
  ).toEqual({ shoreKind: "ocean", shoreFeatureId: "1" });
});

it.each(["ocean", "lake"])("keeps both the %s and the burg's own river for a port", type => {
  vi.stubGlobal("pack", { cells: { haven: [1], harbor: [1], f: [0, 1], r: [7] }, features: [{}, { type }] });
  expect(burgWaterfront({ ...burg, port: 1 })).toEqual({ shoreKind: type, shoreFeatureId: "1", riverId: "7" });
  expect(burgWaterfront(burg)).toEqual({ riverId: "7" });
});

it.each([
  [[1, 0, 2], 4, "529"],
  [[1, 0, 2], 6, "207"],
  [[1, 0], 0, "207"],
  [[1, 3, 2], 0, "207"]
] as const)("selects a parent channel only where it crosses the marker (%j, %i m)", (cells, offset, expected) => {
  vi.stubGlobal("pack", {
    cells: { r: [207], harbor: [] },
    rivers: [
      { i: 207, parent: 529, cells: [4, 0] },
      { i: 529, cells }
    ]
  });
  const channel = (id: string, y: number): RiverSurvey => ({
    id,
    centreline: [
      { x: -10, y },
      { x: 10, y }
    ],
    widthsM: [2, 18],
    widthM: 10,
    widthSource: "fmg-local-width-model",
    meander: false
  });
  const rivers = [channel("207", 900), channel("605", 0), channel("529", offset)];
  expect(burgWaterfront(burg, { ...survey, rivers })).toEqual({ riverId: expected });
});
