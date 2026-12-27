import { KOPPEN_CLASSES, KOPPEN_CODES } from "@/data/koppen";
import { Koppen } from "@/model/physical/climate/koppen";
import type { Layer } from "@/renderers/layers/layer";
import { SEA_LEVEL } from "@/utils/height-utils";
import { log } from "@/utils/logger";
import { getIsolines } from "@/utils/path-utils";
import { buildFillPaths } from "./isoline-fills";

/** the Köppen class of every land cell, told when drawn and never stored */
export function drawKoppen(layer: Layer): void {
  log.time("drawKoppen");
  // classes are numbered from 1: 0 is water
  const classes = Uint8Array.from(pack.cells.i, cellId =>
    pack.cells.h[cellId] < SEA_LEVEL ? 0 : KOPPEN_CODES.indexOf(Koppen.getClass(cellId)) + 1
  );
  const isolines = getIsolines(pack, cellId => classes[cellId], { fill: true, waterGap: true });
  layer.getEl().innerHTML = buildFillPaths("koppen", isolines, index => KOPPEN_CLASSES[KOPPEN_CODES[index - 1]].color);
  log.timeEnd("drawKoppen");
}

export function removeKoppen(layer: Layer): void {
  layer.getEl().replaceChildren();
}
