import { color as d3Color } from "d3";
import { FeatureMasks } from "@/renderers/feature-masks";
import type { Layer } from "@/renderers/layers/layer";
import { log } from "@/utils/logger";
import { rn } from "@/utils/number-utils";
import { getIsolines } from "@/utils/path-utils";
import { buildFillPaths } from "./isoline-fills";

export const getHaloColor = (color: string) => d3Color(color)?.darker().hex() ?? "#666666";

export function drawStates(layer: Layer): void {
  log.time("drawStates");
  const { cells, states } = pack;

  const halo = styles.states.groups.statesHalo.options.render;

  const isolines = getIsolines(pack, cellId => cells.state[cellId], { fill: true, waterGap: true, halo });
  layer.getChild("statesBody").innerHTML = buildFillPaths("state", isolines, index => states[index].color!);
  layer.getChild("statesHalo").innerHTML = halo ? getHalo(isolines) : "";
  FeatureMasks.fit();

  log.timeEnd("drawStates");
}

/** The halo narrows on zoom, slower than the map grows. A blur kept as it is would wash the narrow halo away */
export function sizeHalo(halo: Element | null, scale: number): void {
  const { "stroke-width": width, filter } = styles.states.groups.statesHalo.attrs;
  const resize = (size: number) => rn(size / Math.sqrt(scale), 2);
  halo?.setAttribute("stroke-width", `${resize(width ?? 0)}`);
  if (filter)
    halo?.setAttribute(
      "filter",
      filter.replace(/[\d.]+/, blur => `${resize(+blur)}`)
    );
}

/** The states in a darker color, seen along their borders only: a clip path per state is far slower */
function getHalo(isolines: ReturnType<typeof getIsolines>): string {
  const borders = Object.values(isolines).map(({ halo }) => halo);
  const fills = Object.entries(isolines).map(
    ([i, { fill }]) => `<path id="state-halo${i}" d="${fill}" fill="${getHaloColor(pack.states[+i].color!)}"/>`
  );
  return /* html */ `
    <mask id="stateBordersMask"><path d="${borders.join("")}" fill="none" stroke="#fff"/></mask>
    <g mask="url(#stateBordersMask)">${fills.join("")}</g>`;
}
