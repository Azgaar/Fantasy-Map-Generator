import type { Layer } from "@/renderers/layers/layer";
import { log } from "@/utils/logger";
import { getIsolines } from "@/utils/path-utils";
import { buildFillPaths } from "./isoline-fills";

export function drawCultures(layer: Layer): void {
  log.time("drawCultures");
  const { cells, cultures } = pack;

  const isolines = getIsolines(pack, cellId => cells.culture[cellId], { fill: true, waterGap: true });
  layer.getEl().innerHTML = buildFillPaths("culture", isolines, index => cultures[index].color!);

  log.timeEnd("drawCultures");
}
