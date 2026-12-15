import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ClimateDisplay } from "./climate-display";

const climate: { mode: "annual" | "date" | number } = { mode: "annual" };

beforeEach(() => {
  climate.mode = "annual";
  vi.stubGlobal("options", { app: { climate }, map: { lore: { calendar: { year: 120, month: 3, day: 2 } } } });
});

afterEach(() => {
  ClimateDisplay.preview = null;
  vi.unstubAllGlobals();
});

it("shows the year, the current date or the middle of a month", () => {
  expect([ClimateDisplay.getMonth(), ClimateDisplay.getDay()]).toEqual([0, null]);
  climate.mode = "date";
  expect([ClimateDisplay.getMonth(), ClimateDisplay.getDay()]).toEqual([3, 60]);
  climate.mode = 1;
  expect([ClimateDisplay.getMonth(), ClimateDisplay.getDay()]).toEqual([1, 14]);
});

it("shows a previewed month, or the year, in place of the chosen one", () => {
  climate.mode = "date";
  ClimateDisplay.preview = 7;
  expect([ClimateDisplay.getMonth(), ClimateDisplay.getDay()]).toEqual([7, 195]);
  ClimateDisplay.preview = 0;
  expect([ClimateDisplay.getMonth(), ClimateDisplay.getDay()]).toEqual([0, null]);
});
