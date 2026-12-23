// @vitest-environment node

import { afterEach, describe, expect, it, vi } from "vitest";
import { Coastline } from "@/model/physical/coastline-generator";
import { Rivers } from "@/model/physical/river-generator";
import type { Burg } from "@/model/political/burgs-generator";
import { surveyBurgWater } from "./burg-water-survey";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("unknown physical units", () => {
  it("reports custom units without reading geometry or asserting empty water", async () => {
    vi.stubGlobal("options", { map: { units: { distance: { unit: "hexes", scale: 3 } } } });
    expect(await surveyBurgWater({ i: 7, x: 100, y: 100 } as Burg)).toEqual({
      waterContext: { version: 1, status: "unknown-units", sourceUnit: "hexes" }
    });
  });
});

describe("city survey coverage", () => {
  it("exports nearby river geometry alongside ocean polygons instead of marking every river omitted", async () => {
    vi.stubGlobal("options", {
      map: { graph: { width: 100, height: 100 }, units: { distance: { unit: "km", scale: 1 } } }
    });
    vi.stubGlobal("pack", {
      cells: { i: [0], p: [[60, 50]], f: [2] },
      features: [undefined, { i: 1, type: "island" }, { i: 2, type: "ocean" }],
      rivers: [{ i: 7, cells: [0, 1, 2], widthFactor: 1, sourceWidth: 0.15, width: 99 }]
    });
    vi.spyOn(Coastline, "getFeaturePath").mockReturnValue("M0,0H50.2V100H0Z");
    vi.spyOn(Rivers, "addMeandering").mockReturnValue([
      [45, 50.1, 100],
      [50, 50.1, 200],
      [55, 50.1, 300]
    ]);
    const result = await surveyBurgWater({ i: 7, x: 50, y: 50 } as Burg, [7, 99], 4000);
    expect(result.waterContext).toMatchObject({
      status: "measured",
      bodies: [{ kind: "ocean", distanceM: expect.closeTo(200) }],
      omittedRivers: [{ riverId: "99", reason: "local-width-unavailable" }]
    });
    if (!("rivers" in result)) throw new Error("Expected exported river");
    expect(result.rivers).toHaveLength(1);
    expect(result.rivers![0]).toMatchObject({ id: "7", meander: false, widthSource: "fmg-local-width-model" });
    expect(result.rivers![0].centreline[1].y).toBeCloseTo(100);
    expect(result.rivers![0].widthM).toBeLessThan(99000);
  });

  it.each([
    ["km", 1],
    ["mi", 1.609344],
    ["nmi", 1.852]
  ] as const)("uses actual burg coordinates and a larger survey in %s", async (unit, kmPerUnit) => {
    vi.stubGlobal("options", {
      map: { graph: { width: 100, height: 100 }, units: { distance: { unit, scale: 1 / kmPerUnit } } }
    });
    vi.stubGlobal("pack", {
      cells: { i: [0], p: [[60, 50]], f: [2] },
      features: [undefined, { i: 1, type: "island" }, { i: 2, type: "ocean" }]
    });
    vi.spyOn(Coastline, "getFeaturePath").mockReturnValue("M0,0H50.04V100H0Z");
    const result = await surveyBurgWater({ i: 7, x: 50, y: 50 } as Burg, [], 6000);
    expect(result.waterContext).toMatchObject({
      status: "measured",
      surveyRadiusM: 6000,
      bodies: [{ kind: "ocean", distanceM: expect.closeTo(40, 5), bearingDeg: 90 }]
    });
    if (result.waterContext.status !== "measured") throw new Error("Expected measured water");
    expect("coastlineGeometry" in result && result.coastlineGeometry[0].some(p => p.x === 6000)).toBe(true);
  });
});

describe("associated shoreline coverage", () => {
  function setup() {
    vi.stubGlobal("options", {
      map: { graph: { width: 100, height: 100 }, units: { distance: { unit: "km", scale: 1 } } }
    });
    vi.stubGlobal("pack", {
      cells: { i: [0], p: [[90, 50]], f: [2] },
      features: [undefined, { i: 1, type: "island" }, { i: 2, type: "ocean" }],
      rivers: []
    });
    vi.spyOn(Coastline, "getFeaturePath").mockReturnValue("M0,0H69V100H0Z");
  }

  it("follows the saved shoreline and invalidates the survey after an edit", async () => {
    setup();
    let path = "M0,0H51V100H0Z";
    vi.stubGlobal("document", {
      getElementById: (id: string) => (id === "feature_1" ? { getAttribute: () => path } : null)
    });
    const survey = async () => (await surveyBurgWater({ i: 7, cell: 0, x: 50, y: 50 })).waterContext;
    expect(await survey()).toMatchObject({ bodies: [{ distanceM: 1000 }] });
    path = "M0,0H52V100H0Z";
    expect(await survey()).toMatchObject({ bodies: [{ distanceM: 2000 }] });
    expect(Coastline.getFeaturePath).not.toHaveBeenCalled();
  });

  it("reuses a completed survey until location, radius, scale or river geography changes", async () => {
    setup();
    const burg = { i: 7, cell: 0, x: 50, y: 50 };
    const stream = {
      i: 7,
      cells: [0, 1],
      points: [
        [40, 50],
        [60, 50]
      ],
      widthFactor: 1,
      sourceWidth: 0.1
    };
    Object.assign(pack, { rivers: [stream] });
    Object.assign(pack.cells, { fl: [100, 200], h: [30, 30], r: [7, 7] });
    const course = vi.spyOn(Rivers, "addMeandering").mockReturnValue([
      [40, 50, 100],
      [60, 50, 200]
    ]);
    const first = await surveyBurgWater(burg);
    expect(await surveyBurgWater({ ...burg })).toBe(first);
    expect(await surveyBurgWater({ ...burg, x: 51 })).not.toBe(first);
    expect(await surveyBurgWater(burg, [], 5000)).not.toBe(first);
    expect(await surveyBurgWater(burg, [8])).not.toBe(first);
    options.map.units.distance.scale = 2;
    expect(await surveyBurgWater(burg)).not.toBe(first);
    expect(course).toHaveBeenCalledTimes(1);
    stream.sourceWidth = 0.4;
    const wider = await surveyBurgWater(burg);
    expect(wider).not.toEqual(first);
    stream.points[0][0]++;
    expect(await surveyBurgWater(burg)).not.toBe(wider);
    pack.cells.fl[0]++;
    await surveyBurgWater(burg);
    expect(course).toHaveBeenCalledTimes(4);
  });

  it("cancels work for a replaced map and retries a rejected worker request", async () => {
    setup();
    class SurveyWorker {
      static instances: SurveyWorker[] = [];
      onmessage!: (event: { data: object }) => void;
      postMessage = vi.fn();
      terminate = vi.fn();
      constructor() {
        SurveyWorker.instances.push(this);
      }
    }
    vi.stubGlobal("Worker", SurveyWorker);
    const burg = { i: 7, cell: 0, x: 50, y: 50 };
    const old = surveyBurgWater(burg);
    setup();
    const next = surveyBurgWater(burg);
    const [a, b] = SurveyWorker.instances;
    await expect(old).rejects.toThrow("map changed");
    expect(a.terminate).toHaveBeenCalledOnce();
    a.onmessage({ data: { id: 1, survey: {} } });
    b.onmessage({ data: { id: 1, error: "Invalid saved shoreline path" } });
    await expect(next).rejects.toThrow("Invalid saved shoreline path");
    const retry = surveyBurgWater(burg);
    const duplicate = surveyBurgWater(burg);
    expect(b.postMessage).toHaveBeenCalledTimes(3);
    const survey = { waterContext: { version: 1, status: "measured", bodies: [] }, coastlineGeometry: [] };
    b.onmessage({ data: { id: 2, survey } });
    expect(await retry).toBe(survey);
    expect(await duplicate).toBe(survey);
  });

  it("finds the associated coast beyond the initial survey and keeps a planning reserve after alignment", async () => {
    setup();
    const result = await surveyBurgWater({ x: 50, y: 50 } as Burg, [], 8000, undefined, {
      kind: "ocean",
      featureId: "2"
    });
    expect(result.waterContext).toMatchObject({
      surveyRadiusM: 27000,
      bodies: [{ featureId: "2", kind: "ocean", distanceM: 19000 }]
    });
  });

  it("rejects an absent associated feature after searching the available map", async () => {
    setup();
    await expect(
      surveyBurgWater({ x: 50, y: 50 } as Burg, [], 8000, undefined, {
        kind: "lake",
        featureId: "99"
      })
    ).rejects.toThrow("associated shoreline");
  });
});
