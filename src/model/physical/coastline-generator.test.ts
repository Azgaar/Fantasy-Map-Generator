// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { Options } from "@/model/options/options-model";
import { COASTLINE_CURVES } from "@/model/options/options-schema";
import { Coastline } from "./coastline-generator";
import type { Feature } from "./features-generator";

const island = {
  i: 1,
  type: "island",
  vertices: [0, 1, 2, 3]
} as unknown as Feature;

beforeEach(() => {
  localStorage.clear();
  globalThis.options = Options.getDefaultOptions();
  globalThis.options.map.seed = "1";
  globalThis.options.map.graph = { width: 100, height: 100, points: 100, sampling: "square", jitter: 0.9 };
  globalThis.options.map.coastline = Coastline.getDefaultSettings();
  Object.assign(Options, Options);
  globalThis.pack = {
    vertices: {
      p: [
        [10, 10],
        [90, 10],
        [90, 90],
        [10, 90]
      ]
    }
  } as unknown as typeof globalThis.pack;
});

describe("settings", () => {
  it("keeps them in options.map, so they are saved and restored with the map", () => {
    Coastline.update({ maxDepth: 2 });
    expect(options.map.coastline.maxDepth).toBe(2);

    options.map.coastline = { ...Coastline.getDefaultSettings(), maxDepth: 5 };
    expect(Coastline.settings.maxDepth).toBe(5);
  });
});

describe("getFeaturePath", () => {
  it("reproduces the same coastline for the same seed and settings", () => {
    const path = Coastline.getFeaturePath(island);

    options.map.coastline = Coastline.getDefaultSettings(); // a reload: the settings come from the map again
    expect(Coastline.getFeaturePath(island)).toBe(path);

    for (let i = 0; i < 100; i++) Math.random(); // an own rng per feature, unaffected by what was generated before
    expect(Coastline.getFeaturePath(island)).toBe(path);

    options.map.seed = "2";
    expect(Coastline.getFeaturePath(island)).not.toBe(path);
  });

  it("reshuffles every coastline on a new variant, and comes back on the old one", () => {
    const path = Coastline.getFeaturePath(island);

    Coastline.update({ variant: 1 });
    const reshuffled = Coastline.getFeaturePath(island);
    expect(reshuffled).not.toBe(path);

    Coastline.update({ variant: 0 });
    expect(Coastline.getFeaturePath(island)).toBe(path); // a variant is a choice, not a one-way roll
  });

  it("joins the points with the chosen curve, linear with straight lines only", () => {
    const paths = COASTLINE_CURVES.map(curve => {
      Coastline.update({ curve });
      return Coastline.getFeaturePath(island);
    });
    expect(new Set(paths).size).toBe(paths.length);
    for (const path of paths) expect(path).toMatch(/^M[^MZ]+Z$/); // one closed ring

    Coastline.update({ curve: "default" });
    const own = { ...island, coastline: { ...Coastline.settings, curve: "linear" } } as Feature;
    expect(Coastline.getFeaturePath(own)).toMatch(/^M[\d.,L-]+Z$/); // the feature's own curve wins
  });

  it("keeps a vertex edit local: the rest of the coastline is untouched", () => {
    // a ring of vertices, so a moved one has coastline on both sides of it to disturb
    const count = 24;
    pack.vertices.p = Array.from({ length: count }, (_, i) => {
      const angle = (2 * Math.PI * i) / count;
      return [50 + 40 * Math.cos(angle), 50 + 40 * Math.sin(angle)];
    });
    const feature = { i: 1, type: "island", vertices: pack.vertices.p.map((_, i) => i) } as unknown as Feature;

    const before = Coastline.getFeaturePath(feature);
    const [x, y] = pack.vertices.p[6];
    pack.vertices.p[6] = [x + 1.5, y + 1.5];
    const after = Coastline.getFeaturePath(feature);

    expect(after).not.toBe(before);

    // the path is a list of commands: only the ones around the moved vertex may differ
    const commands = (path: string) => path.match(/[MLQC][^MLQCZ]*/g) ?? [];
    const [a, b] = [commands(before), commands(after)];
    const kept = new Set(b);
    const changed = a.filter(command => !kept.has(command));

    expect(changed.length).toBeGreaterThan(0);
    expect(changed.length).toBeLessThan(a.length / 4); // a stream-indexed noise changed every one of them
  });
});
