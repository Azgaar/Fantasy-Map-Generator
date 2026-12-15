import { KOPPEN_CLASSES, Koppen } from "@/model/physical/climate/koppen";
import type { Layer } from "@/renderers/layer";
import { SEA_LEVEL } from "@/utils/height-utils";
import { log } from "@/utils/logger";
import { getIsolines } from "@/utils/path-utils";
import { ClimateDisplay } from "./climate-display";
import { buildFillPaths } from "./isoline-fills";

export function drawBiomes(layer: Layer): void {
  log.time("drawBiomes");

  if (ClimateDisplay.isKoppenShown()) {
    // classes are numbered from 1: 0 is water
    const classes = Uint8Array.from(pack.cells.i, cellId =>
      pack.cells.h[cellId] < SEA_LEVEL ? 0 : Koppen.codes.indexOf(Koppen.getClass(cellId)) + 1
    );
    const isolines = getIsolines(pack, cellId => classes[cellId], { fill: true, waterGap: true });
    const getColor = (index: number) => KOPPEN_CLASSES[Koppen.codes[index - 1]].color;
    layer.getEl().innerHTML = buildFillPaths("koppen", isolines, getColor);
  } else {
    const isolines = getIsolines(pack, cellId => pack.cells.biome[cellId], { fill: true, waterGap: true });
    layer.getEl().innerHTML = buildFillPaths("biome", isolines, index => options.map.biomes.list[index].color);
  }

  log.timeEnd("drawBiomes");
}
