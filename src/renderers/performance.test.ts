// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { Options } from "@/model/options/options-model";
import { MapPerformance, PERFORMANCE_PRESETS } from "./performance";

beforeEach(() => {
  localStorage.clear();
  options = Options.getDefaultOptions();
});

describe("presets", () => {
  it("is derived from the fields, so one changed field makes it custom", () => {
    MapPerformance.set("shapeRendering", "crispEdges");
    expect(MapPerformance.preset).toBe("custom");
    expect("preset" in options.app.performance).toBe(false);
  });

  it("writes every field a preset names", () => {
    MapPerformance.setPreset("quality");
    expect(options.app.performance).toEqual(PERFORMANCE_PRESETS.quality);
    expect(MapPerformance.preset).toBe("quality");
  });

  it("ignores a name that is not a preset", () => {
    MapPerformance.setPreset("custom");
    expect(options.app.performance).toEqual(PERFORMANCE_PRESETS.balance);
  });
});
