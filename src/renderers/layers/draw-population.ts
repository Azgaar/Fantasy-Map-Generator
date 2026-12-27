import { easeSinIn, extent, hsl, select } from "d3";
import { getCellPopulation } from "@/model/units";
import type { Layer } from "@/renderers/layers/layer";
import { log } from "@/utils/logger";
import { rn } from "@/utils/number-utils";
import { getIsolines } from "@/utils/path-utils";
import { buildFillPaths } from "./isoline-fills";

type Bar = [x: number, y: number, height: number];

export function drawPopulation(layer: Layer): void {
  for (const { id } of layer.children) layer.getChild(id).replaceChildren();
  if (styles.population.options.type === "cells") drawCells(layer);
  else drawBars(layer);
}

function drawBars(layer: Layer): void {
  const { cells, burgs } = pack;
  const scale = (styles.population.options.barHeight ?? 1) / 5;
  const { rate } = options.map.units.population.urbanization;

  const rural = Array.from(cells.i as ArrayLike<number>)
    .filter(i => cells.pop[i] > 0)
    .map((i): Bar => [...cells.p[i], cells.pop[i] * scale]);
  const urban = burgs
    .filter(burg => burg.i && !burg.removed)
    .map((burg): Bar => [burg.x, burg.y, burg.population! * rate * scale]);
  growBars(layer.getChild("rural"), rural, 0);
  growBars(layer.getChild("urban"), urban, 500);
}

/** All in one path: thousands of lines are slow to zoom */
function growBars(element: SVGGElement, bars: Bar[], delay: number): void {
  const toPath = (share: number) => bars.map(([x, y, height]) => `M${x} ${y}v${rn(-height * share, 2)}`).join("");
  select(element)
    .append("path")
    .transition()
    .delay(delay)
    .duration(2000)
    .ease(easeSinIn)
    .attrTween("d", () => toPath);
}

// hue goes from blue (rural) to red (urban) by the urban share; the denser, the darker (log scale from the least to the most populated cell)
function drawCells(layer: Layer): void {
  log.time("drawPopulationCells");
  const { cells } = pack;

  const land = Array.from(cells.i as ArrayLike<number>).filter(cellId => cells.h[cellId] >= 20);
  const populations = land.map(cellId => getCellPopulation(cellId, pack));
  const logs = populations.map(([rural, urban]) => Math.log1p(rural + urban));
  const [min, max] = extent(logs.filter(Boolean)) as [number, number]; // empty land stays the lightest
  const spread = max - min;

  const palette = new Map<string, number>();
  const cellColors = new Uint32Array(cells.i.length); // palette index + 1, 0 for water
  land.forEach((cellId, index) => {
    const [rural, urban] = populations[index];
    const total = rural + urban;
    const density = spread ? Math.max(0, logs[index] - min) / spread : 0;
    const color = hsl(240 + 120 * (total ? urban / total : 0), 1, 0.95 - 0.8 * density).formatHex();
    if (!palette.has(color)) palette.set(color, palette.size + 1);
    cellColors[cellId] = palette.get(color)!;
  });

  const colors = Array.from(palette.keys());
  const isolines = getIsolines(pack, cellId => cellColors[cellId] || null, { fill: true, waterGap: true });
  layer.getChild("populationCells").innerHTML = buildFillPaths("populationCell", isolines, index => colors[index - 1]);

  log.timeEnd("drawPopulationCells");
}
