import type { Layer } from "@/renderers/layer";
import { log } from "@/utils/logger";
import { getIsolines } from "@/utils/path-utils";
import { buildFillPaths } from "./isoline-fills";

export function drawBiomes(layer: Layer): void {
  log.time("drawBiomes");
  const isolines = getIsolines(pack, cellId => pack.cells.biome[cellId], { fill: true, waterGap: true });
  layer.getEl().innerHTML = buildFillPaths("biome", isolines, index => options.map.biomes[index].color);
  log.timeEnd("drawBiomes");
}
