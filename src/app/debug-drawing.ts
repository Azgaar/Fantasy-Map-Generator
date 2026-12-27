import { curveBundle, line, max, min, select } from "d3";
import { Grid } from "@/model/graph/grid-generator";
import type { Point } from "@/model/graph/voronoi";
import { HeightmapColorSchemes } from "@/renderers/layers/heightmap/heightmap-color-schemes";
import { Layers } from "@/renderers/layers/layers";
import type { GridGraph } from "@/types/grid-graph";
import type { PackedGraph } from "@/types/packed-graph";
import { C_12 } from "@/utils/color-utils";
import { normalize } from "@/utils/number-utils";
import { round } from "@/utils/string-utils";

/**
 * Drawing cell values and polygons for debugging purposes
 * @param {unknown[]} data - Array of data values corresponding to each cell
 * @param {Point[]} points - Array of points representing the positions of each cell
 */
export const drawCellsValue = (data: unknown[], points: Point[]): void => {
  select(Layers.get("controls").find()).selectAll("text").remove();
  select(Layers.get("controls").find())
    .selectAll("text")
    .data(data)
    .enter()
    .append("text")
    .attr("x", (_d: unknown, i: number) => points[i][0])
    .attr("y", (_d: unknown, i: number) => points[i][1])
    .text(d => d as string);
};
/**
 * Drawing polygons colored according to data values for debugging purposes
 * @param {number[]} data - Array of numerical values corresponding to each cell
 * @param grid - The grid whose cells the values belong to
 */
export const drawPolygons = (data: number[], grid: GridGraph): void => {
  const maximum: number = max(data) as number;
  const minimum: number = min(data) as number;
  const scheme = HeightmapColorSchemes.get(styles.heightmap.groups.landHeights.options.scheme);

  data = data.map(d => 1 - normalize(d, minimum, maximum));
  select(Layers.get("controls").find()).selectAll("polygon").remove();
  select(Layers.get("controls").find())
    .selectAll("polygon")
    .data(data)
    .enter()
    .append("polygon")
    .attr("points", (_d: number, i: number) => String(Grid.getPolygon(i, grid)))
    .attr("fill", (d: number) => scheme(d))
    .attr("stroke", (d: number) => scheme(d));
};

/**
 * Drawing route connections for debugging purposes
 * @param packedGraph - The packed graph object containing cell positions and routes
 */
export const drawRouteConnections = (packedGraph: PackedGraph): void => {
  select(Layers.get("controls").find()).select("#connections").remove();
  const routes = select(Layers.get("controls").find()).append("g").attr("id", "connections").attr("stroke-width", 0.8);

  const points = packedGraph.cells.p;
  const links = packedGraph.cells.routes;

  for (const from in links) {
    for (const to in links[from]) {
      const [x1, y1] = points[from];
      const [x3, y3] = points[to];
      const [x2, y2] = [(x1 + x3) / 2, (y1 + y3) / 2];
      const routeId = links[from][to];

      routes
        .append("line")
        .attr("x1", x1)
        .attr("y1", y1)
        .attr("x2", x2)
        .attr("y2", y2)
        .attr("data-id", routeId)
        .attr("stroke", C_12[routeId % 12]);
    }
  }
};

/**
 * Drawing a point for debugging purposes
 * @param {[number, number]} point - The [x, y] coordinates of the point to draw
 * @param {Object} options - Options for drawing the point
 * @param {string} options.color - Color of the point
 * @param {number} options.radius - Radius of the point
 */
export const drawPoint = ([x, y]: [number, number], { color = "red", radius = 0.5 }): void => {
  select(Layers.get("controls").find())
    .append("circle")
    .attr("cx", x)
    .attr("cy", y)
    .attr("r", radius)
    .attr("fill", color);
};

/**
 * Drawing a path for debugging purposes
 * @param {[number, number][]} points - Array of [x, y] coordinates representing the path
 * @param {Object} options - Options for drawing the path
 * @param {string} options.color - Color of the path
 * @param {number} options.width - Stroke width of the path
 */
export const drawPath = (points: [number, number][], { color = "red", width = 0.5 }): void => {
  const lineGen = line().curve(curveBundle);
  select(Layers.get("controls").find())
    .append("path")
    .attr("d", round(lineGen(points) as string))
    .attr("stroke", color)
    .attr("stroke-width", width)
    .attr("fill", "none");
};
