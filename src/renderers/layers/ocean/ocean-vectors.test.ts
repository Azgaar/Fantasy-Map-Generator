// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Grid } from "@/model/graph/grid-generator";
import defaults from "@/model/styles/default-styles.json";
import { getOceanVectors } from "./ocean-vectors";

let vectors: SVGGElement;
const draw = (hasCoast = true): string => {
  vectors.innerHTML = getOceanVectors({ hasCoast });
  return vectors.innerHTML;
};

beforeEach(() => {
  vectors = document.createElementNS("http://www.w3.org/2000/svg", "g");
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

test("the same map gives the same ocean, and every part it refers to is in it", () => {
  styles.ocean.options.bands.render = true;
  const first = draw();
  expect(draw()).toBe(first);
  const references = Array.from(first.matchAll(/url\(#([\w-]+)\)/g), ([, id]) => id);
  expect(references).toHaveLength(5); // the pattern and four masks
  for (const id of references) expect(vectors.querySelectorAll(`[id="${id}"]`)).toHaveLength(1);
});

test("what the style turns off is not there", () => {
  styles.ocean.groups.oceanWaves.options.render = false;
  styles.ocean.groups.pattern.attrs.href = "";
  draw();
  expect(Array.from(vectors.children, ({ id }) => id)).toEqual(["oceanLayers"]);
});

test("a sea without a coast has neither land nor waves", () => {
  styles.ocean.options.bands.render = true;
  draw(false);
  expect(vectors.querySelector("path, use, mask")).toBeNull();
  expect(vectors.querySelector("#oceanBase")).not.toBeNull();
});
