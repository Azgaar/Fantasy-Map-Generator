import type { Layer } from "@/renderers/layers/layer";
import { log } from "@/utils/logger";
import { getIsolines } from "@/utils/path-utils";
import { buildFillPaths } from "./isoline-fills";

export function drawReligions(layer: Layer): void {
  log.time("drawReligions");
  const { cells, religions } = pack;

  const isolines = getIsolines(pack, cellId => cells.religion[cellId], { fill: true, waterGap: true });
  layer.getEl().innerHTML = buildFillPaths("religion", isolines, index => religions[index].color!);

  log.timeEnd("drawReligions");
}
