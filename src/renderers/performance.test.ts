// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Options } from "@/model/options/options-model";
import { Layers } from "@/renderers/layers";
import { MapPerformance, PERFORMANCE_PRESETS } from "./performance";

vi.mock("@/renderers/layers", async () => ({
  Layers: { ...(await import("@/renderers/layers.testing")).layerLookup, draw: vi.fn() }
}));

beforeEach(() => {
  localStorage.clear();
  options = Options.getDefaultOptions();
  vi.stubGlobal("pack", { cells: {} });
  document.body.innerHTML = /* html */ `<svg><g id="viewbox"><g id="states" data-layer="states"><g id="statesHalo" data-group="statesHalo"></g></g></g></svg>`;
  vi.mocked(Layers.draw).mockClear();
});

describe("presets", () => {
  it("is derived from the fields, so one changed field makes it custom", () => {
    MapPerformance.set("stateHalos", true);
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

describe("applying to the map", () => {
  it("draws the halos once they are wanted and none exist, and hides them otherwise", () => {
    const halo = document.getElementById("statesHalo")!;

    MapPerformance.set("stateHalos", true);
    expect(halo.style.display).toBe("");
    expect(Layers.draw).toHaveBeenCalledWith("states");

    halo.innerHTML = "<path/>";
    vi.mocked(Layers.draw).mockClear();
    MapPerformance.apply();
    expect(Layers.draw).not.toHaveBeenCalled();

    MapPerformance.set("stateHalos", false);
    expect(halo.style.display).toBe("none");
  });
});
