import { color as d3Color } from "d3";
import type { Layer } from "@/renderers/layer";
import { log } from "@/utils/logger";
import { ensureEl } from "@/utils/node-utils";
import { getIsolines } from "@/utils/path-utils";
import { buildFillPaths } from "./isoline-fills";

export function drawStates(layer: Layer): void {
  log.time("drawStates");
  const { cells, states } = pack;

  const renderHalo = options.app.performance.stateHalos;
  const isolines = getIsolines(pack, cellId => cells.state[cellId], { fill: true, waterGap: true, halo: renderHalo });

  const clipPaths: string[] = [];
  const haloPaths: string[] = [];
  if (renderHalo) {
    for (const [index, { halo }] of Object.entries(isolines)) {
      const haloColor = d3Color(states[+index].color!)?.darker().hex() || "#666666";
      clipPaths.push(/* html */ `<clipPath id="state-clip${index}"><use href="#state${index}"/></clipPath>`);
      haloPaths.push(
        /* html */ `<path id="state-border${index}" d="${halo}" clip-path="url(#state-clip${index})" stroke="${haloColor}"/>`
      );
    }
  }

  layer.getChild("statesBody").innerHTML = buildFillPaths("state", isolines, index => states[index].color!);
  ensureEl("statePaths").innerHTML = clipPaths.join("");
  layer.getChild("statesHalo").innerHTML = haloPaths.join("");

  log.timeEnd("drawStates");
}
