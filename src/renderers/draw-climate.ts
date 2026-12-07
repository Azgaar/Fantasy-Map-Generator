import { CLIMATE_ZONES, getClimateZone } from "@/data/climate-zones";
import type { Layer } from "@/renderers/layer";
import { isLand } from "@/utils/height-utils";
import { log } from "@/utils/logger";
import { getIsolines } from "@/utils/path-utils";
import { buildFillPaths } from "./isoline-fills";

export function drawClimate(layer: Layer): void {
  log.time("drawClimate");

  const { temp } = grid.cells;
  const zoneOf = (cellId: number) => (isLand(cellId, pack) ? getClimateZone(temp[pack.cells.g[cellId]]) : 0);
  const isolines = getIsolines(pack, zoneOf, { fill: true, waterGap: true });
  layer.getEl().innerHTML = buildFillPaths("climate", isolines, zone => CLIMATE_ZONES[zone - 1].color);

  log.timeEnd("drawClimate");
}
