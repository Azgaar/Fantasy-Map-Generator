// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from "vitest";
import { Styles } from "@/model/styles/styles";
import { ViewportLayers } from "@/renderers/viewport/viewport-renderer";
import "./draw-grid";

vi.mock("@/renderers/layers/layers", async () => ({
  Layers: { ...(await import("@/renderers/layers/layers.testing")).layerLookup, isOn: () => true, draw: vi.fn() }
}));

beforeEach(() => {
  document.body.innerHTML =
    '<svg id="map"><g id="grid" data-layer="grid"><g id="gridIndexes" data-group="gridIndexes"></g></g></svg>';
  Styles.set(Styles.parse(Styles.defaults));
  options.map.graph.width = 100;
  options.map.graph.height = 75;
  styles.grid.groups.gridIndexes.options.show = true;
});

const all = { scale: 1, x0: -Infinity, y0: -Infinity, x1: Infinity, y1: Infinity };
const render = (bounds = all) => ViewportLayers.renderTo(document, bounds);
const numbers = () => Array.from(document.querySelectorAll("#gridIndexes text"), text => text.textContent);

test("numbers square tiles column first from the top left one", () => {
  styles.grid.options.type = "square";
  render();
  expect(numbers().slice(0, 4)).toEqual(["0101", "0102", "0103", "0201"]); // 4 columns × 3 rows
  expect(numbers().at(-1)).toBe("0403");
  expect(document.querySelector("#gridIndexes text")?.getAttribute("x")).toBe("12.5");
});

test("counts from the first tile on the map when the grid is shifted, and draws only the tiles in view", () => {
  styles.grid.options.type = "square";
  styles.grid.options.dx = -20; // centers at x -7.5 (off the map), 17.5, 42.5, 67.5, 92.5
  render({ scale: 1, x0: 80, y0: 0, x1: 100, y1: 0 }); // plus a tile and a shift of margin
  expect(numbers()).toEqual(["0301", "0401"]);
});

test("draws nothing for grid types without tile numbering", () => {
  styles.grid.options.type = "squareTetrakis";
  render();
  expect(numbers()).toEqual([]);
});
