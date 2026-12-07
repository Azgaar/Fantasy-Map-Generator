import { type Selection, select } from "d3";
import type { Layer } from "@/renderers/layer";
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
const MAX_NUMBERS = 20000; // more tiles are too small to read and too slow to draw

export function drawGrid(layer: Layer): void {
  const gridOverlay = select(layer.getEl());
  gridOverlay.selectAll("*").remove();

  const { type, scale, dx, dy, fontSize } = styles.grid.options;
  const { attrs } = styles.grid;
  const pattern = `#pattern_${type || "pointyHex"}`;

  select(pattern)
    .attr("stroke", attrs.stroke || "#808080")
    .attr("stroke-width", attrs["stroke-width"] || 0.5)
    .attr("stroke-dasharray", attrs["stroke-dasharray"])
    .attr("stroke-linecap", attrs["stroke-linecap"])
    .attr("patternTransform", `scale(${scale}) translate(${dx} ${dy})`);

  gridOverlay
    .append("rect")
    .attr("width", options.map.graph.width)
    .attr("height", options.map.graph.height)
    .attr("fill", `url(${pattern})`)
    .attr("stroke", "none");

  const layout = TILE_LAYOUTS[type || "pointyHex"];
  if (fontSize && layout) drawNumbers(gridOverlay, layout, fontSize, attrs.stroke || "#808080");
}

/** Number the tiles whose centers are on the map as CCRR, counted from the top left one */
function drawNumbers(
  gridOverlay: Selection<SVGGElement, unknown, null, undefined>,
  layout: TileLayout,
  fontSize: number,
  color: string
): void {
  const { scale, dx, dy } = styles.grid.options;
  const { width, height } = options.map.graph;
  const parity = (index: number) => Math.abs(index % 2);
  const [columnFrom, columnTo] = [
    Math.floor((-dx - layout.x) / layout.width) - 1,
    Math.ceil((width / scale - dx) / layout.width)
  ];
  const [rowFrom, rowTo] = [
    Math.floor((-dy - layout.y) / layout.height) - 1,
    Math.ceil((height / scale - dy) / layout.height)
  ];
  if ((columnTo - columnFrom) * (rowTo - rowFrom) > MAX_NUMBERS) return;

  const tiles: { column: number; row: number; x: number; y: number }[] = [];
  for (let column = columnFrom; column <= columnTo; column++) {
    for (let row = rowFrom; row <= rowTo; row++) {
      const x = scale * (layout.x + column * layout.width + parity(row) * layout.oddRowX + dx);
      const y = scale * (layout.y + row * layout.height + parity(column) * layout.oddColumnY + dy);
      if (x >= 0 && x <= width && y >= 0 && y <= height) tiles.push({ column, row, x, y });
    }
  }
  if (!tiles.length) return;

  const firstColumn = Math.min(...tiles.map(tile => tile.column));
  const firstRow = Math.min(...tiles.map(tile => tile.row));
  const lastNumber = Math.max(...tiles.map(tile => Math.max(tile.column - firstColumn, tile.row - firstRow) + 1));
  const digits = Math.max(2, String(lastNumber).length);
  const pad = (value: number) => String(value).padStart(digits, "0");
  const lift = 7 * scale; // toward the tile's top, off its center

  gridOverlay
    .append("g")
    .attr("id", "gridNumbers")
    .attr("font-size", fontSize)
    .attr("fill", color)
    .attr("stroke", "none")
    .attr("text-anchor", "middle")
    .attr("dominant-baseline", "central")
    .selectAll("text")
    .data(tiles)
    .enter()
    .append("text")
    .attr("x", tile => rn(tile.x, 2))
    .attr("y", tile => rn(tile.y - lift, 2))
    .text(tile => pad(tile.column - firstColumn + 1) + pad(tile.row - firstRow + 1));
}
