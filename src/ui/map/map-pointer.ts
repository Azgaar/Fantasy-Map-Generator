import { Layers } from "@/renderers/layers";
import { toMapPoint } from "@/renderers/viewport/viewport";
import type { Point } from "@/types/global";
import { ensureEl, getPointer } from "@/utils/node-utils";

type PointerInput = Parameters<typeof getPointer>[0];

/** Where a mouse, touch or d3 drag event is on the map: from the camera, as no element carries the whole map */
export const getMapPoint = (event: PointerInput): Point => toMapPoint(...getPointer(event, ensureEl("map")));

/** The map element under an event: its target, unless a canvas layer over that shows something there. A touch keeps the one it began on */
export function getMapTarget(event: Event): Element | null {
  const target = event.target instanceof Element ? event.target : null;
  if (
    event.type === "touchmove" ||
    !target?.closest("#viewbox") ||
    !Layers.standIn(getMapPoint(event as MouseEvent | TouchEvent))
  )
    return target;
  const { left, top } = ensureEl("map").getBoundingClientRect();
  const [x, y] = getPointer(event as MouseEvent | TouchEvent, ensureEl("map"));
  return document.elementFromPoint(left + x, top + y) ?? target;
}
