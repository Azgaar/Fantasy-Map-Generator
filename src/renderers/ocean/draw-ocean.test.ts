// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Grid } from "@/model/graph/grid-generator";
import defaults from "@/model/styles/default-styles.json";
import { Layer } from "@/renderers/layer";
import { drawOcean } from "./draw-ocean";

const ocean = new Layer({ id: "ocean", parent: "viewbox" });

beforeEach(() => {
  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">
    <defs id="deftemp"><path id="feature_1" d="M50,20H150V80H50Z" /></defs>
    <g id="ocean" data-layer="ocean"><g id="oceanPattern" data-group="oceanPattern"></g><g id="oceanLayers" data-group="oceanLayers"></g><g id="oceanWaves" data-group="oceanWaves"></g><g id="oceanBands" data-group="oceanBands"></g></g>
  </svg>`;
  const styles = structuredClone(defaults);
  styles.ocean.groups.oceanLayers.options.outline = "none";
  styles.ocean.groups.oceanWaves.options.render = true;
  vi.stubGlobal("styles", styles);
  vi.stubGlobal("options", { map: { graph: { width: 200, height: 100 }, seed: "coast" } });
  const cellsX = 25;
  const cellsY = 13;
  const h = Array.from({ length: cellsX * cellsY }, (_, i) => {
    const x = (i % cellsX) * 8 + 4;
    const y = Math.floor(i / cellsX) * 8 + 4;
    return x >= 50 && x <= 150 && y >= 20 && y <= 80 ? 30 : 10;
  });
  const c = h.map((_, i) =>
    [i - cellsX, i + cellsX, ...(i % cellsX ? [i - 1] : []), ...(i % cellsX < cellsX - 1 ? [i + 1] : [])].filter(
      next => next >= 0 && next < h.length
    )
  );
  vi.stubGlobal("grid", {
    spacing: 8,
    cellsX,
    cellsY,
    cells: { h, c, f: h.map(() => 0) },
    features: [{ type: "ocean" }]
  });
  const clamp = (value: number, size: number) => Math.max(0, Math.min(size - 1, Math.floor(value / 8)));
  Object.assign(Grid, { findCell: (x: number, y: number) => clamp(y, cellsY) * cellsX + clamp(x, cellsX) });
  vi.stubGlobal("pack", {
    features: [
      { i: 0, type: "ocean", land: false },
      { i: 1, type: "island", land: true },
      { i: 2, type: "lake", land: false }
    ]
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("coastal band rendering", () => {
  test("redraws deterministically and removes bands and their mask when disabled", () => {
    styles.ocean.options.bands.render = true;
    drawOcean(ocean);
    const first = document.querySelector("#oceanBands")!.innerHTML;
    drawOcean(ocean);
    expect(document.querySelector("#oceanBands")!.innerHTML).toBe(first);
    expect(document.querySelectorAll("#coastal-bands-mask")).toHaveLength(1);
    expect(document.querySelectorAll("#coastal-bands-lines, #coastal-bands-shade")).toHaveLength(2);
    styles.ocean.options.bands.render = false;
    drawOcean(ocean);
    expect(document.querySelector("#oceanBands")!.childElementCount).toBe(0);
    expect(document.getElementById("coastal-bands-mask")).toBeNull();
    expect(document.querySelectorAll("#coastal-bands-lines, #coastal-bands-shade")).toHaveLength(0);
    expect(document.querySelector("#oceanWaves path")).not.toBeNull();
  });

  test("changing the ocean updates the background without baking its color into the bands", () => {
    styles.ocean.options.bands.render = true;
    drawOcean(ocean);
    const bands = document.querySelector("#oceanBands")!.innerHTML;
    styles.ocean.groups.base.attrs.fill = "#77705e";
    drawOcean(ocean);
    expect(document.querySelector("#oceanBase")?.getAttribute("fill")).toBe("#77705e");
    expect(document.querySelector("#oceanBands")!.innerHTML).toBe(bands);
  });
});

describe("coastal wave rendering", () => {
  test("redraws without duplicate resources and cleans up when disabled", () => {
    drawOcean(ocean);
    const first = document.querySelector("#oceanWaves")!.innerHTML;
    drawOcean(ocean);
    expect(document.querySelector("#oceanWaves")!.innerHTML).toBe(first);
    expect(document.querySelectorAll("#waves-mask")).toHaveLength(1);
    expect(document.querySelectorAll("#waves-fade")).toHaveLength(0);
    styles.ocean.groups.oceanWaves.options.render = false;
    drawOcean(ocean);
    expect(document.querySelector("#oceanWaves")!.childElementCount).toBe(0);
    expect(document.querySelectorAll("#waves-mask, #waves-fade")).toHaveLength(0);
    expect(document.querySelector("#oceanBase")).not.toBeNull();
  });
});
