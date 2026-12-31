import { select } from "d3";
import { writeIndexes } from "@/renderers/layers/indexes";
import type { Layer } from "@/renderers/layers/layer";
import { Layers } from "@/renderers/layers/layers";
import { ViewportLayers, type ViewportRenderContext } from "@/renderers/viewport/viewport-renderer";
import { rn } from "@/utils/number-utils";

/** Tile centers of a pattern, in its units: the first center, the steps, and the shift of odd rows (x) or columns (y) */
interface TileLayout {
  x: number;
  y: number;
  width: number;
  height: number;
  oddRowX: number;
  oddColumnY: number;
}

const TILE_LAYOUTS: Record<string, TileLayout> = {
  square: { x: 12.5, y: 12.5, width: 25, height: 25, oddRowX: 0, oddColumnY: 0 },
  pointyHex: { x: 0, y: 14.45, width: 25, height: 21.7, oddRowX: 12.5, oddColumnY: 0 },
  flatHex: { x: 7.25, y: 12.5, width: 21.7, height: 25, oddRowX: 0, oddColumnY: -12.5 }
};
const TILE_SIZE = 25; // pattern units of a tile, the base of the numbers' size
const MAX_NUMBERS = 20000; // more tiles in view are too small to read and too slow to draw

const indexes = ViewportLayers.register({ id: "gridIndexes", render: reconcileIndexes });

export function drawGrid(layer: Layer): void {
  const gridOverlay = layer.getEl();
  gridOverlay.querySelector(":scope > rect")?.remove();

  const { type, scale, dx, dy } = styles.grid.options;
  const { attrs } = styles.grid;
  const pattern = `#pattern_${type || "pointyHex"}`;

  select(pattern)
    .attr("stroke", attrs.stroke || "#808080")
    .attr("stroke-width", attrs["stroke-width"] || 0.5)
    .attr("stroke-dasharray", attrs["stroke-dasharray"])
    .attr("stroke-linecap", attrs["stroke-linecap"])
    .attr("patternTransform", `scale(${scale}) translate(${dx} ${dy})`);

  select(gridOverlay)
    .insert("rect", ":first-child")
    .attr("width", options.map.graph.width)
    .attr("height", options.map.graph.height)
    .attr("fill", `url(${pattern})`)
    .attr("stroke", "none");
  indexes.render();
}

/** Number the tiles in view as CCRR, counted from the map's top left tile */
function reconcileIndexes({ root, bounds }: ViewportRenderContext): void {
  const group = Layers.get("grid").find(root, "gridIndexes");
  if (!group) return;
  const { show, size, dx, dy } = styles.grid.groups.gridIndexes.options;
  const layout = TILE_LAYOUTS[styles.grid.options.type || "pointyHex"];
  if (!show || !layout || !Layers.isOn("grid")) return void group.replaceChildren();

  const { scale, dx: shiftX, dy: shiftY } = styles.grid.options;
  const { width, height } = options.map.graph;
  const startX = layout.x + shiftX;
  const startY = layout.y + shiftY;
  const [firstColumn, lastColumn] = span(width / scale, startX, layout.width, layout.oddRowX);
  const [firstRow, lastRow] = span(height / scale, startY, layout.height, layout.oddColumnY);
  const digits = Math.max(2, String(Math.max(lastColumn - firstColumn, lastRow - firstRow) + 1).length);
  const pad = (value: number) => String(value).padStart(digits, "0");

  const fontSize = rn(TILE_SIZE * scale * size, 2);
  const margin = TILE_SIZE * scale + fontSize * Math.max(Math.abs(dx), Math.abs(dy));
  const x0 = Math.max(0, bounds.x0 - margin);
  const x1 = Math.min(width, bounds.x1 + margin);
  const y0 = Math.max(0, bounds.y0 - margin);
  const y1 = Math.min(height, bounds.y1 + margin);
  const columnFrom = Math.max(firstColumn, Math.floor((x0 / scale - startX - Math.abs(layout.oddRowX)) / layout.width));
  const columnTo = Math.min(lastColumn, Math.ceil((x1 / scale - startX) / layout.width));
  const rowFrom = Math.max(firstRow, Math.floor((y0 / scale - startY - Math.abs(layout.oddColumnY)) / layout.height));
  const rowTo = Math.min(lastRow, Math.ceil((y1 / scale - startY + Math.abs(layout.oddColumnY)) / layout.height));
  if ((columnTo - columnFrom + 1) * (rowTo - rowFrom + 1) > MAX_NUMBERS) return void group.replaceChildren();

  const markup: string[] = [];
  for (let column = columnFrom; column <= columnTo; column++) {
    for (let row = rowFrom; row <= rowTo; row++) {
      const x = scale * (startX + column * layout.width + (row & 1) * layout.oddRowX);
      const y = scale * (startY + row * layout.height + (column & 1) * layout.oddColumnY);
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      const number = pad(column - firstColumn + 1) + pad(row - firstRow + 1);
      markup.push(`<text x="${rn(x, 2)}" y="${rn(y, 2)}">${number}</text>`);
    }
  }

  writeIndexes(group, markup, fontSize, dx, dy);
}

/** First and last tile index along an axis with a center in [0, length], where odd lines are shifted by `odd` */
function span(length: number, start: number, step: number, odd: number): [number, number] {
  const first = (shift: number) => Math.ceil((-start - shift) / step);
  const last = (shift: number) => Math.floor((length - start - shift) / step);
  return [Math.min(first(0), first(odd)), Math.max(last(0), last(odd))];
}
