// The Temperature layer: bands of colour between isotherms at round numbers of the unit shown, as on a weather map
import { blur2, type ContourMultiPolygon, color, contours, extent, range, scaleLinear, select } from "d3";
import { Grid } from "@/model/graph/grid-generator";
import { convertTemperature } from "@/model/units";
import { ClimateDisplay } from "@/renderers/climate-display";
import type { Layer } from "@/renderers/layers/layer";
import { log } from "@/utils/logger";
import { rn } from "@/utils/number-utils";

type Scale = Parameters<typeof convertTemperature>[1];

const STEPS = [1, 2, 5, 10, 20, 50]; // of the unit shown, between two isotherms
const BANDS = 9; // at most
const SMOOTH = 1.5; // grid cells the whole degrees of the cells are blurred over
const LABEL_EVERY = 450; // Map px along an isotherm
const LABEL_APART = 45; // and between any two labels
const EDGE = 20; // Map px from the edge of the Map that take no label
// °C and its colour: the same on every Map
const COLORS: [number, string][] = [
  [-40, "#5a2a8c"],
  [-25, "#2b4bab"],
  [-10, "#3d8fdc"],
  [0, "#a6dcec"],
  [8, "#9ed58f"],
  [15, "#f3e77f"],
  [22, "#f6ae52"],
  [28, "#e8632f"],
  [35, "#b51d2b"],
  [45, "#66101c"]
];

const getColor = scaleLinear<string>(
  COLORS.map(([celsius]) => celsius),
  COLORS.map(([, fill]) => fill)
).clamp(true);

/** the colour of a temperature, °C, as the layer draws it */
export const getTemperatureColor = (celsius: number): string => getColor(celsius);

const temperatureRenderer = (layer: Layer): void => {
  log.time("drawTemperature");
  const temperature = select(layer.getEl());
  temperature.selectAll("*").remove();

  // contoured on square pixels: the lattice rows and columns are not square on every sampling
  const { width, height } = options.map.graph;
  const raster = Grid.getRaster();
  const [cols, rows] = [raster.width, raster.height];
  const [kx, ky] = [width / cols, height / rows];
  const { temp } = ClimateDisplay.getClimate();
  const degrees = Float32Array.from(raster.cells, cell => temp[cell]);
  blur2({ data: degrees, width: cols, height: rows }, SMOOTH);

  // isotherms at round numbers of the unit shown
  const scale = options.map.units.temperature.unit as Scale;
  const inUnit = (celsius: number) => Number.parseFloat(convertTemperature(celsius, scale));
  const [zero, slope] = [inUnit(0), (inUnit(100) - inUnit(0)) / 100];
  const [coldest, warmest] = extent(degrees) as [number, number];
  const [low, high] = [zero + slope * coldest, zero + slope * warmest].sort((a, b) => a - b);
  const step = STEPS.find(step => (high - low) / step <= BANDS) ?? 100;
  const levels = range(Math.floor(low / step) * step + step, high, step) // in °C, coldest first
    .map(level => (level - zero) / slope)
    .sort((a, b) => a - b);
  const apart = step / Math.abs(slope);

  const toPoint = ([x, y]: number[]): [number, number] => [rn(x * kx, 1), rn(y * ky, 1)];
  const toPath = ({ coordinates }: ContourMultiPolygon) =>
    coordinates
      .flat()
      .map(ring => `M${ring.map(toPoint).join("L")}Z`)
      .join("");

  // a band is what is at least as warm as its isotherm, less what is as warm as the next: no band lies over another
  const areas = contours().size([cols, rows]).thresholds(levels)([...degrees]);
  const whole = `M0,0H${width}V${height}H0Z`;
  const paths = [whole, ...areas.map(toPath)];
  const bands = temperature
    .append("g")
    .attr("class", "temperatureBands")
    .attr("fill-rule", "evenodd")
    .attr("stroke", "none");
  paths.forEach((path, n) => {
    const middle = n ? levels[n - 1] + apart / 2 : levels.length ? levels[0] - apart / 2 : coldest; // no isotherms: one band
    bands
      .append("path")
      .attr("d", path + (paths[n + 1] ?? ""))
      .attr("fill", getColor(middle));
  });

  // the isotherms, not drawn along the edge of the Map, and their labels
  const isEdge = ([x, y]: number[]) => x <= 0 || y <= 0 || x >= cols || y >= rows;
  const lines = temperature
    .append("g")
    .attr("class", "isotherms")
    .attr("fill", "none")
    .attr("stroke-linejoin", "round");
  const labels: [number, number, number][] = [];
  areas.forEach((area, n) => {
    let path = "";
    for (const ring of area.coordinates.flat()) {
      let drawing = false;
      let length = LABEL_EVERY / 2; // the first label half a gap along
      for (let p = 1; p < ring.length; p++) {
        const [from, to] = [ring[p - 1], ring[p]];
        if (isEdge(from) && isEdge(to)) {
          drawing = false;
          continue;
        }
        const [x, y] = toPoint(to);
        path += drawing ? `L${x},${y}` : `M${toPoint(from)}L${x},${y}`;
        drawing = true;

        length += Math.hypot((to[0] - from[0]) * kx, (to[1] - from[1]) * ky);
        if (length < LABEL_EVERY || x < EDGE || y < EDGE || x > width - EDGE || y > height - EDGE) continue;
        if (labels.some(([lx, ly]) => Math.hypot(lx - x, ly - y) < LABEL_APART)) continue;
        labels.push([x, y, levels[n]]);
        length = 0;
      }
    }
    const stroke =
      color(getColor(levels[n] + apart / 2))
        ?.darker(0.6)
        .toString() ?? null;
    if (path) lines.append("path").attr("d", path).attr("stroke", stroke);
  });

  const tempLabels = temperature.append("g").attr("id", "tempLabels").attr("fill-opacity", 1);
  tempLabels.attr("text-anchor", "middle").attr("dominant-baseline", "central").attr("paint-order", "stroke");
  tempLabels
    .attr("stroke", "#fff")
    .attr("stroke-opacity", 0.75)
    .attr("stroke-width", 2.5)
    .attr("stroke-dasharray", "none");
  tempLabels
    .selectAll("text")
    .data(labels)
    .enter()
    .append("text")
    .attr("x", d => d[0])
    .attr("y", d => d[1])
    .text(d => convertTemperature(d[2], scale));

  log.timeEnd("drawTemperature");
};

export { temperatureRenderer as drawTemperature };
