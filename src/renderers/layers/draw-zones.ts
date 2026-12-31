import type { Zone } from "@/model/political/zones-generator";
import type { Layer } from "@/renderers/layers/layer";
import { getVertexPath } from "@/utils/path-utils";

// not read off the editor's select: the paint editor destroys that dialog mid-redraw (#1810)
export const zonesFilter = { type: "all" };

export function drawZones(layer: Layer): void {
  const { type: filterBy } = zonesFilter;
  const isFiltered = filterBy !== "all";
  const visibleZones = pack.zones.filter(
    ({ hidden, cells, type }) => !hidden && cells.length && (!isFiltered || type === filterBy)
  );

  layer.getEl().innerHTML = visibleZones.map(drawZone).join("");
}

function drawZone({ i, cells, type, color }: Zone): string {
  const path = getVertexPath(cells, pack);
  return /* html */ `<path id="zone${i}" data-id="${i}" data-type="${type}" d="${path}" fill="${color}" />`;
}
