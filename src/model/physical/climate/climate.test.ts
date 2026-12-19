// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Grid } from "@/model/graph/grid-generator";
import { Pins } from "@/model/options/pins";
import type { PlacedInput } from "@/types/climate";
import { Climate } from "./climate";
import { DEFAULT_WINDS } from "./winds";

// a square grid over 0°–60°N with an island in the middle of a sea
const [WIDTH, HEIGHT, SPACING] = [400, 200, 10];
const [COLS, ROWS] = [WIDTH / SPACING, HEIGHT / SPACING];
const cellAt = (x: number, y: number) =>
  Math.min(ROWS - 1, Math.max(0, Math.floor(y / SPACING))) * COLS +
  Math.min(COLS - 1, Math.max(0, Math.floor(x / SPACING)));
const ISLAND = cellAt(200, 100);
const FAR = cellAt(260, 100);

beforeEach(() => {
  localStorage.clear();
  const points = Array.from({ length: COLS * ROWS }, (_, cell) => [
    (cell % COLS) * SPACING + SPACING / 2,
    Math.floor(cell / COLS) * SPACING + SPACING / 2
  ]);
  const h = Uint8Array.from(points, ([x, y]) => (Math.abs(x - 200) < 80 && Math.abs(y - 100) < 50 ? 30 : 5));
  vi.stubGlobal("grid", { points, spacing: SPACING, cells: { h } });
  vi.stubGlobal("options", {
    map: {
      seed: "climate",
      graph: { width: WIDTH, height: HEIGHT },
      geography: { mapSize: 33, coordinates: { latN: 60, latS: 0, latT: 60, lonW: -60, lonE: 60, lonT: 120 } },
      units: { height: { exponent: 2 } },
      climate: {
        temperature: { equator: 27, northPole: -20, southPole: -25 },
        precipitation: 100,
        winds: structuredClone(DEFAULT_WINDS),
        monsoons: null,
        gyres: null,
        anomalies: []
      }
    }
  });
  vi.spyOn(Grid, "findCell").mockImplementation(cellAt);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("derives the stored baseline again from the saved inputs, without touching the grid or the random sequence", () => {
  Climate.generate();
  const { temp, prec } = grid.cells;
  const random = Math.random;

  const again = Climate.compute(grid.cells.h);

  expect(again.temp).toEqual(temp);
  expect(again.prec).toEqual(prec);
  expect(grid.cells.temp).toBe(temp);
  expect(Math.random).toBe(random);
});

it("gives back the same climate after an input is added and removed", () => {
  Climate.generate();
  const before = { temp: grid.cells.temp.slice(), prec: grid.cells.prec.slice() };

  const own = Climate.getMonsoons();
  Climate.setMonsoons([...own, { x: 200, y: 100, reach: 80, strength: 80 }]);
  Climate.generate();
  expect(grid.cells.prec).not.toEqual(before.prec);

  Climate.setMonsoons(own);
  Climate.generate();
  expect(grid.cells.temp).toEqual(before.temp);
  expect(grid.cells.prec).toEqual(before.prec);
});

it("gives the mean of the year for no day, and no calmer than its seasons", () => {
  Climate.generate();
  const [january, july, year] = [14, 195, null].map(day => Climate.at(day));
  for (const k of [0, 500, 1000]) {
    expect(year.wind.east[k]).toBeCloseTo((january.wind.east[k] + july.wind.east[k]) / 2, 2);
    expect(year.windSpeed[k]).toBeGreaterThan(Math.min(january.windSpeed[k], july.windSpeed[k]) - 0.01);
  }
});

it("averages the twelve months of a cell to its annual temperature and precipitation", () => {
  Climate.generate();
  const { temperature, precipitation } = Climate.getMonths(ISLAND);
  const mean = temperature.reduce((sum, value) => sum + value, 0) / 12;
  const year = precipitation.reduce((sum, value) => sum + value, 0);

  expect(Math.abs(mean - grid.cells.temp[ISLAND])).toBeLessThan(0.5);
  expect(Math.abs(year - grid.cells.prec[ISLAND] * 100)).toBeLessThan(grid.cells.prec[ISLAND] * 5 + 1);
  expect(Math.max(...temperature)).toBeGreaterThan(Math.min(...temperature) + 3); // 30°N has seasons
});

it("sets day and night further apart under a drier sky", () => {
  Climate.generate();
  const dry = Climate.getDailyRanges(ISLAND);
  Climate.setAnomalies([{ x: 205, y: 105, reach: 60, temperature: 0, precipitation: 3000 }]);
  Climate.generate();
  const wet = Climate.getDailyRanges(ISLAND);

  for (const [month, range] of dry.entries()) expect(range).toBeGreaterThan(wet[month]);
  expect(Math.min(...wet)).toBeGreaterThan(0);
});

it("warms every month by an anomaly at its centre, and nothing beyond its reach", () => {
  Climate.generate();
  const months = (cell: number) => Climate.getMonths(cell).temperature;
  const [island, far, prec] = [months(ISLAND), months(FAR), grid.cells.prec.slice()];
  const windsBefore = Climate.at(196).wind.east.slice();

  Climate.setAnomalies([{ x: 205, y: 105, reach: 40, temperature: 5, precipitation: 0 }]);
  Climate.generate();

  for (const [month, value] of months(ISLAND).entries()) expect(value - island[month]).toBeCloseTo(5, 5);
  expect(months(FAR)).toEqual(far);
  expect(grid.cells.prec).toEqual(prec);
  expect(Climate.at(196).wind.east).toEqual(windsBefore);
});

it("never takes precipitation below zero with a dry anomaly", () => {
  Climate.setAnomalies([{ x: 205, y: 105, reach: 60, temperature: 0, precipitation: -50000 }]);
  Climate.generate();
  expect(grid.cells.prec[ISLAND]).toBe(0);
  expect(Climate.getMonths(ISLAND).precipitation.every(value => value === 0)).toBe(true);
});

it("keeps the prevailing winds sorted north to south and refuses a list that is empty or off the planet", () => {
  Climate.setWinds([
    { latitude: -40, direction: 450 },
    { latitude: 50, direction: -90 }
  ]);
  expect(options.map.climate.winds).toEqual([
    { latitude: 50, direction: 270 },
    { latitude: -40, direction: 90 }
  ]);
  expect(() => Climate.setWinds([])).toThrow();
  expect(() => Climate.setWinds([{ latitude: 91, direction: 0 }])).toThrow();
});

it("rolls the winds of a new map gently, each staying on its side, and keeps locked winds as they are", () => {
  for (let roll = 0; roll < 20; roll++) {
    Climate.rollWinds();
    options.map.climate.winds.forEach(({ latitude, direction }, index) => {
      const earth = DEFAULT_WINDS[index];
      expect(Math.sign(latitude)).toBe(Math.sign(earth.latitude));
      expect(Math.abs(latitude - earth.latitude)).toBeLessThanOrEqual(5);
      expect(Math.abs(direction - earth.direction)).toBeLessThanOrEqual(30);
    });
  }

  const mine = [{ latitude: 10, direction: 90 }];
  Pins.set("winds", mine);
  Climate.rollWinds();
  expect(options.map.climate.winds).toEqual(mine);
});

it("moves the placed inputs with a resampled map", () => {
  Climate.setMonsoons([{ x: 100, y: 50, reach: 40, strength: 60, replaces: [90, 40] }]);
  Climate.setAnomalies([{ x: 10, y: 20, reach: 30, temperature: 2, precipitation: 100 }]);

  Climate.movePlaced((x, y) => [x * 2 + 5, y * 2]);

  expect(options.map.climate.monsoons).toEqual([{ x: 205, y: 100, reach: 80, strength: 60, replaces: [185, 80] }]);
  expect(options.map.climate.anomalies).toEqual([{ x: 25, y: 40, reach: 60, temperature: 2, precipitation: 100 }]);

  Climate.movePlaced((x, y) => [-y, x]); // a quarter turn: as wide as it was tall
  expect(options.map.climate.monsoons?.[0]).toMatchObject({ x: -100, y: 205, reach: 80 });
  Climate.setMonsoons([{ x: 100, y: 50, reach: 40, span: 90, strength: 60 }]);
  Climate.movePlaced((x, y) => [-y, x]);
  expect(options.map.climate.monsoons?.[0]).toMatchObject({ reach: 90, span: 40 });
});

it("saves only the gyres the user changed or added: the rest stay the model's, and a changed one comes back when left out", () => {
  Climate.generate();
  const { temp } = grid.cells;
  const own = Climate.getGyres();
  expect(own.length).toBeGreaterThan(1);
  expect(Climate.getMonsoons().length).toBeGreaterThan(0);

  Climate.setGyres(own);
  expect(Climate.isPlacedChanged("gyres")).toBe(false); // none was changed

  const turned = { ...own[0], strength: -own[0].strength };
  const added = { x: 200, y: 100, reach: 30, strength: 50 };
  Climate.setGyres([turned, ...own.slice(1), added]);
  expect(options.map.climate.gyres).toEqual([turned, added]);
  expect(Climate.getGyres()).toEqual([turned, ...own.slice(1), added]); // in the place of the one it stands for
  expect(options.map.climate.monsoons).toBeNull();
  Climate.generate();
  expect(grid.cells.temp).not.toEqual(temp);

  Climate.setGyres(Climate.getGyres().slice(1)); // without the changed one
  expect(Climate.getGyres()).toEqual([...own, added]);

  Climate.restorePlaced("gyres");
  expect(Climate.getGyres()).toEqual(own);
  Climate.generate();
  expect(grid.cells.temp).toEqual(temp);
});

it("leaves an input that is off out of the climate, and keeps it", () => {
  const monsoon = { x: 200, y: 100, reach: 60, strength: 100 };
  const off = <T extends object>(input: T) => ({ ...input, off: true });
  Climate.setGyres(Climate.getGyres().map(off));
  Climate.setMonsoons(Climate.getMonsoons().map(off));
  const none = Climate.getMonsoons();
  const bare = Climate.compute(grid.cells.h);

  Climate.setMonsoons([...none, off(monsoon)]);
  expect(Climate.compute(grid.cells.h)).toEqual(bare);
  expect(Climate.getMonsoons().at(-1)).toEqual(off(monsoon));

  Climate.setMonsoons([...none, monsoon]);
  expect(Climate.compute(grid.cells.h)).not.toEqual(bare);
});

it("tells what the climate owes to a placed input: nothing to one that is off", () => {
  const monsoon = { x: 200, y: 100, reach: 60, strength: 100 };
  const placed = (monsoons: PlacedInput[]) => ({ monsoons, gyres: [], anomalies: [] });
  const sum = (values: Float32Array) => values.reduce((total, value) => total + Math.abs(value), 0);

  const none = Climate.getChange(placed([{ ...monsoon, off: true }]), placed([]), null);
  expect(sum(none.precipitation)).toBe(0);
  const some = Climate.getChange(placed([monsoon]), placed([]), null);
  expect(sum(some.precipitation)).toBeGreaterThan(0);

  const { cols, land } = none;
  const under = Math.floor(100 / (HEIGHT / (land.length / cols))) * cols + Math.floor(200 / (WIDTH / cols));
  expect(land[under]).toBe(1);
  const anomaly = { x: 200, y: 100, reach: 60, temperature: 5, precipitation: -300 };
  const change = Climate.getChange({ ...placed([]), anomalies: [anomaly] }, placed([]), null);
  expect(change.temperature[under]).toBeGreaterThan(3);
  expect(change.precipitation[under]).toBeLessThan(-200);
});
