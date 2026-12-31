import type { Layer } from "@/renderers/layers/layer";
import { log } from "@/utils/logger";
import { getIsolines } from "@/utils/path-utils";
import { buildFillPaths } from "./isoline-fills";

export function drawProvinces(layer: Layer): void {
  log.time("drawProvinces");
  const { cells, provinces } = pack;

  const isolines = getIsolines(pack, cellId => cells.province[cellId], { fill: true, waterGap: true });
  const bodyPaths = buildFillPaths("province", isolines, index => provinces[index].color!);
  layer.getEl().innerHTML = /* html */ `<g id="provincesBody">${bodyPaths}</g>`;

  log.timeEnd("drawProvinces");
}
