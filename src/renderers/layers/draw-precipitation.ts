// The Precipitation layer: a circle on every land cell sized by its rain; or, in the style's fill mode,
// the land coloured by its rain, dry brown through green to wet blue, in fine bands
import { blur2, type ContourMultiPolygon, contours, easeSinIn, range, scaleLinear, select, transition } from "d3";
import { Grid } from "@/model/graph/grid-generator";
import { ClimateDisplay } from "@/renderers/climate-display";
import type { Layer } from "@/renderers/layers/layer";
import { log } from "@/utils/logger";
import { rn } from "@/utils/number-utils";

const SMOOTH = 0.5; // grid cells the rain is blurred over: enough to fill the coast, not to hide the relief
const LEVELS = [...range(50, 1000, 50), ...range(1000, 2000, 100), ...range(2000, 4000, 250)]; // mm a year
// mm a year and its colour: the same on every Map
const COLORS: [number, string][] = [
  [0, "#c8a064"],
  [250, "#e1d282"],
  [600, "#aacd6e"],
  [1200, "#5aaa64"],
  [2000, "#288278"],
  [3500, "#1e5082"]
];

const getColor = scaleLinear<string>(
  COLORS.map(([mm]) => mm),
  COLORS.map(([, fill]) => fill)
).clamp(true);

export function drawPrecipitation(layer: Layer): void {
  log.time("drawPrecipitation");
  const el = layer.getEl();
  select(el).selectAll("*").remove();

  const { prec } = ClimateDisplay.getClimate();
  if (styles.precipitation.options.mode === "circles") drawCircles(el, prec);
  else drawFill(el, prec);

  log.timeEnd("drawPrecipitation");
}

function drawFill(el: Element, prec: ArrayLike<number>): void {
  // contoured on square pixels: the lattice rows and columns are not square on every sampling
  const { width, height } = options.map.graph;
  const raster = Grid.getRaster();
  const [cols, rows] = [raster.width, raster.height];
  const [kx, ky] = [width / cols, height / rows];
  const { h } = grid.cells;

  // blurred over the land alone, so the coast keeps its rain and the sea beside it takes the coast's
  const size = cols * rows;
  const rain = new Float32Array(size);
  const land = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const cell = raster.cells[i];
    if (h[cell] < 20) continue;
    land[i] = 1;
    rain[i] = prec[cell] * 100;
  }
  blur2({ data: rain, width: cols, height: rows }, SMOOTH);
  blur2({ data: land, width: cols, height: rows }, SMOOTH);
  const mm = rain.map((sum, i) => (land[i] > 0.01 ? sum / land[i] : -1));

  const toPoint = ([x, y]: number[]): [number, number] => [rn(x * kx, 1), rn(y * ky, 1)];
  const toPath = ({ coordinates }: ContourMultiPolygon) =>
    coordinates
      .flat()
      .map(ring => `M${ring.map(toPoint).join("L")}Z`)
      .join("");

  // a band is what has at least its level of rain, less what has the next: no band lies over another
  const levels = [0, ...LEVELS];
  const paths = contours()
    .size([cols, rows])
    .thresholds(levels)([...mm])
    .map(toPath);
  const bands = select(el).append("g").attr("mask", "url(#land)").attr("fill-rule", "evenodd").attr("stroke", "none");
  paths.forEach((path, n) => {
    if (!path) return;
    const middle = n < levels.length - 1 ? (levels[n] + levels[n + 1]) / 2 : levels[n];
    bands
      .append("path")
      .attr("d", path + (paths[n + 1] ?? ""))
      .attr("fill", getColor(middle));
  });
}

function drawCircles(el: Element, prec: ArrayLike<number>): void {
  const { cells, points } = grid;
  const cellsNumberModifier = (options.map.graph.points / 10000) ** 0.25;
  const data = Array.from(cells.i as ArrayLike<number>).filter(i => cells.h[i] >= 20 && prec[i] >= 0.5);
  const getRadius = (precipitation: number) => rn(Math.sqrt(precipitation / 4) / cellsNumberModifier, 2);

  select(el)
    .selectAll("circle")
    .data(data)
    .enter()
    .append("circle")
    .attr("cx", cellId => points[cellId][0])
    .attr("cy", cellId => points[cellId][1])
    .attr("r", 0)
    .transition(transition().duration(800).ease(easeSinIn))
    .attr("r", cellId => getRadius(prec[cellId]));
}
