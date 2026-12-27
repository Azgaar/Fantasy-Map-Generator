// Clearing the map: everything drawn for the previous world has to go before the next one is drawn.
// A leaf on purpose - the editors that erase a map must not have to pull in the whole app lifecycle

import { Legends } from "@/model/annotations/legends";
import { removeLakeEmbellishments } from "@/renderers/layers/draw-lakes";
import { Layers } from "@/renderers/layers/layers";
import { unfog } from "@/renderers/overlays/fogging";
import { ensureEl } from "@/utils/node-utils";

/** Clear the map: every layer and the transient defs */
export function undraw(): void {
  Layers.eraseAll();
  for (const el of ensureEl("deftemp").querySelectorAll("path, clipPath, svg")) el.remove();
  removeLakeEmbellishments();
  ensureEl("coas").innerHTML = ""; // auto-generated emblems are re-created on demand
  unfog();
  Legends.releasePositions(); // the boxes of the next map stack afresh
}
