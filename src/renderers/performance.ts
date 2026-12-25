// Quality traded for speed: three independent settings, and the presets that name common combinations

import { Options } from "@/model/options/options-model";
import type { OptionsData } from "@/model/options/options-schema";
import { Layers } from "@/renderers/layers";
import { OceanCanvas } from "@/renderers/ocean/ocean-canvas";
import { findEl } from "@/utils/node-utils";

export type PerformanceSettings = OptionsData["app"]["performance"];
type PerformancePreset = keyof typeof PERFORMANCE_PRESETS;

export const PERFORMANCE_PRESETS = {
  quality: { shapeRendering: "geometricPrecision", stateHalos: true, viewportRedraw: "continuous" },
  balance: { shapeRendering: "optimizeSpeed", stateHalos: false, viewportRedraw: "continuous" },
  speed: { shapeRendering: "optimizeSpeed", stateHalos: false, viewportRedraw: "settled" }
} as const satisfies Record<string, PerformanceSettings>;

class MapPerformanceSettings {
  private readonly listeners = new Set<() => void>();

  /** The preset the settings amount to. Derived, never stored: a preset is a name for its values */
  get preset(): PerformancePreset | "custom" {
    const settings = options.app.performance;
    const keys = Object.keys(settings) as (keyof PerformanceSettings)[];
    const presets = Object.entries(PERFORMANCE_PRESETS) as [PerformancePreset, PerformanceSettings][];
    return presets.find(([, preset]) => keys.every(key => preset[key] === settings[key]))?.[0] ?? "custom";
  }

  /** Every view of the settings syncs itself on change, so no view needs to know another exists */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  setPreset(name: string): void {
    if (!Object.hasOwn(PERFORMANCE_PRESETS, name)) return;
    this.change(o => (o.app.performance = { ...PERFORMANCE_PRESETS[name as PerformancePreset] }));
  }

  set<K extends keyof PerformanceSettings>(key: K, value: PerformanceSettings[K]): void {
    this.change(o => (o.app.performance[key] = value));
  }

  /** Put the settings onto the map on screen. `viewportRedraw` needs nothing: the camera reads it live */
  apply(): void {
    const { shapeRendering, stateHalos } = options.app.performance;
    const viewbox = findEl("viewbox");
    if (viewbox && viewbox.style.shapeRendering !== shapeRendering) {
      viewbox.style.shapeRendering = shapeRendering;
      OceanCanvas.redraw();
    }

    const halo = Layers.get("states").find(document, "statesHalo");
    if (!halo) return;
    halo.style.display = stateHalos ? "" : "none";
    if (stateHalos && pack.cells && !halo.childElementCount) Layers.draw("states");
  }

  private change(write: (o: OptionsData) => void): void {
    Options.set(write);
    this.apply();
    for (const listener of this.listeners) listener();
  }
}

export const MapPerformance = new MapPerformanceSettings();
