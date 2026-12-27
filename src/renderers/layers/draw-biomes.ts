import type { Layer } from "@/renderers/layers/layer";
import { log } from "@/utils/logger";
import { getIsolines } from "@/utils/path-utils";
import { buildFillPaths } from "./isoline-fills";

export function drawBiomes(layer: Layer): void {
  log.time("drawBiomes");
  const names = options.map.biomes.map(({ i, types }) => (types?.includes("water") ? null : String(i))); // the water's are not drawn
  const isolines = getIsolines(pack, cellId => names[pack.cells.biome[cellId]] ?? null, { fill: true, waterGap: true });
  layer.getEl().innerHTML = buildFillPaths("biome", isolines, index => options.map.biomes[index].color);
  log.timeEnd("drawBiomes");
}
