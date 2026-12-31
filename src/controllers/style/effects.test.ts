import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("@/renderers/style-writer", () => ({ StyleWriter: { writeAttr: vi.fn(), write: vi.fn() } }));
vi.mock("@/renderers/layers/layers", async () => ({
  Layers: { ...(await import("@/renderers/layers/layers.testing")).layerLookup, draw: vi.fn() }
}));
vi.mock("@/ui/map/camera", () => ({ Camera: { settle: vi.fn() } }));

import { Relief } from "@/model/physical/relief-generator";
import { Layers } from "@/renderers/layers/layers";
import { StyleWriter } from "@/renderers/style-writer";
import type { StyleSelection } from "@/types/styles";
import { effectAt, runEffect } from "./effects";

const relief = { generate: vi.fn() };
Object.assign(Relief, relief);

const store = () => ({
  labels: { groups: { state: { attrs: { "stroke-width": 0, "letter-spacing": 0 } } } }
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("styles", store());
  options.map.labels.groups = [
    { name: "state", type: "state" },
    { name: "city", type: "burg" }
  ] as typeof options.map.labels.groups;
});

const run = (path: string, sel: Partial<StyleSelection> = {}) => {
  const [element] = path.split(".");
  const selection = { element, layer: element === "map" ? undefined : element, ...sel } as StyleSelection;
  runEffect(selection, path.split("."));
};

const at = (path: string) => effectAt(path.split("."));

describe("effectAt", () => {
  test("the store convention: attrs write, options draw", () => {
    expect(at("landmass.attrs.fill")).toBe("write");
    expect(at("texture.options.x")).toBe("draw");
    expect(at("lakes.groups.freshwater.attrs.fill")).toBe("write");
    expect(at("emblems.groups.stateEmblems.options.size")).toBe("draw");
  });
});

describe("runEffect", () => {
  test("a relief attr is written and drawn: the icons are on a canvas", () => {
    run("relief.attrs.stroke");
    expect(StyleWriter.writeAttr).toHaveBeenCalledWith(["relief", "attrs", "stroke"]);
    expect(Layers.draw).toHaveBeenCalledWith("relief");
    expect(relief.generate).not.toHaveBeenCalled();
  });

  test("an attr writes its one attribute, no redraw", () => {
    run("landmass.attrs.fill");
    expect(StyleWriter.writeAttr).toHaveBeenCalledWith(["landmass", "attrs", "fill"]);
    expect(Layers.draw).not.toHaveBeenCalled();
  });

  test("an option redraws the selection's layer, no write", () => {
    run("texture.options.x");
    expect(Layers.draw).toHaveBeenCalledWith("texture");
    expect(StyleWriter.writeAttr).not.toHaveBeenCalled();
  });

  test("relief options reach the generator", () => {
    run("relief.options.set");
    run("relief.options.size"); // a pure redraw: the size is a render multiplier, not data
    run("relief.options.density");
    expect(relief.generate).toHaveBeenCalled();
    expect(Layers.draw).toHaveBeenCalledTimes(3);
    expect(Layers.draw).toHaveBeenCalledWith("relief");
  });

  test("label typography is written, then the labels are laid out again; a paint attr only writes", () => {
    run("labels.groups.state.attrs.font-family", { group: "state" });
    expect(StyleWriter.writeAttr).toHaveBeenCalledWith(["labels", "groups", "state", "attrs", "font-family"]);
    expect(Layers.draw).toHaveBeenCalledWith("labels");
    vi.clearAllMocks();
    run("labels.groups.city.attrs.fill", { group: "city" });
    expect(StyleWriter.writeAttr).toHaveBeenCalledWith(["labels", "groups", "city", "attrs", "fill"]);
    expect(Layers.draw).not.toHaveBeenCalled();
  });
});
