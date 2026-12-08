import { easeSinIn, extent, hsl, select, transition } from "d3";
import { getCellPopulation } from "@/model/units";
import type { Layer } from "@/renderers/layer";
import { log } from "@/utils/logger";
import { getIsolines } from "@/utils/path-utils";
import { buildFillPaths } from "./isoline-fills";
import { createPrimitivePresentation } from "./primitive-presentation";

type Bar = [x: number, base: number, top: number];

export const populationPresentation = createPrimitivePresentation("population", root => {
  if (styles.population.options.type === "cells") return;
  select(root).selectAll("line").interrupt().remove();
  const { rural, urban } = getPopulationBars();
  for (const [id, bars] of [
    ["rural", rural],
    ["urban", urban]
  ] as const) {
    select(root)
      .select(`[data-group="${id}"]`)
      .selectAll("line")
      .data(bars)
      .enter()
      .append("line")
      .attr("x1", ([x]) => x)
      .attr("x2", ([x]) => x)
      .attr("y1", ([, base]) => base)
      .attr("y2", ([, , top]) => top);
  }
});

export function removePopulation(layer: Layer): void {
  populationPresentation.clear();
  for (const id of ["rural", "urban", "populationCells"]) {
    select(layer.getChild(id)).selectAll("*").interrupt().remove();
  }
}

export function drawPopulation(layer: Layer): void {
  select(layer.getEl()).selectAll("line").interrupt().remove();
  layer.getChild("populationCells").innerHTML = "";

  const native = populationPresentation.render();
  if (styles.population.options.type === "cells") drawCells(layer);
  else if (!native) drawBars(layer);
}

export function getPopulationBars(): { rural: Bar[]; urban: Bar[] } {
  const { cells, burgs } = pack;
  const modifier = styles.population.options.barHeight ?? 1;
  const rural: Bar[] = Array.from(cells.i as ArrayLike<number>)
    .filter(i => cells.pop[i] > 0)
    .map(i => [cells.p[i][0], cells.p[i][1], cells.p[i][1] - (cells.pop[i] / 5) * modifier]);
  const urban: Bar[] = burgs
    .filter(burg => burg.i && !burg.removed)
    .map(burg => [
      burg.x!,
      burg.y!,
      burg.y! - (burg.population! / 5) * options.map.units.population.urbanization.rate * modifier
    ]);
  return { rural, urban };
}

function drawBars(layer: Layer): void {
  const show = transition().duration(2000).ease(easeSinIn);
  const { rural, urban } = getPopulationBars();
  appendBars(layer.getChild("rural"), rural, show, 0);
  appendBars(layer.getChild("urban"), urban, show, 500);
}

function appendBars(element: SVGGElement, bars: Bar[], show: ReturnType<typeof transition>, delay: number): void {
  select(element)
    .selectAll("line")
    .data(bars)
    .enter()
    .append("line")
    .attr("x1", ([x]) => x)
    .attr("y1", ([, base]) => base)
    .attr("x2", ([x]) => x)
    .attr("y2", ([, base]) => base)
    .transition(show)
    .delay(delay)
    .attr("y2", ([, , top]) => top);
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
