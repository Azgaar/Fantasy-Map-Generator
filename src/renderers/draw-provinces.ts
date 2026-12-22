import { territories, isLordship } from "@/model/political/controlled";
import { getVertexPath } from "@/utils/path-utils";
import type { Layer } from "@/renderers/layer";
import { log } from "@/utils/logger";
import { getIsolines } from "@/utils/path-utils";
import { buildFillPaths } from "./isoline-fills";

export function drawProvinces(layer: Layer): void {
  log.time("drawProvinces");
  const { cells, provinces } = pack;

  const isolines = getIsolines(pack, cellId => cells.province[cellId], { fill: true, waterGap: true });
  const bodyPaths = buildFillPaths("province", isolines, index => provinces[index].color!);
  layer.getEl().innerHTML = /* html */ `<g id="provincesBody">${bodyPaths}</g>`;

  if (!options.map.hideControlledTerritories) {
    for (const area of territories()) {
      const d = getVertexPath(area.cells, pack);
      const color = isLordship(area) ? "#743176" : "#135266";
      layer.getEl().insertAdjacentHTML("beforeend", `<path id="controlled${area.id}" pointer-events="none"
        d="${d}" stroke="${color}" stroke-width="0.06" stroke-dasharray="${isLordship(area) ? "1 2" : "4 2"}"
        fill="${color}" fill-opacity=".12"/>`);
    }
  }
  log.timeEnd("drawProvinces");
}
