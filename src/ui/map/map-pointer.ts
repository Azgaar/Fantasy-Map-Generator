import { Layers } from "@/renderers/layers/layers";
import { viewport } from "@/renderers/viewport/viewport";
import type { Point } from "@/types/global";
import { ensureEl, getPointer } from "@/utils/node-utils";
import { minmax } from "@/utils/number-utils";

type PointerInput = Parameters<typeof getPointer>[0];

/** Where a mouse, touch or d3 drag event is on the map: from the camera, as no element carries the whole map. Over the
 * map frame it is the edge of the map next to it */
export function getMapPoint(event: PointerInput): Point {
  const { width, height, inset } = viewport;
  const [x, y] = getPointer(event, ensureEl("map"));
  if (!inset) return viewport.toMapPoint(x, y);
  return viewport.toMapPoint(minmax(x, inset, width - inset), minmax(y, inset, height - inset));
}

const targets = new WeakMap<Event, Element | null>(); // to look is to change what stands in, so an event is looked at once

/** The map element under an event: its target, unless a canvas layer over that shows something there. A touch keeps the one it began on */
export function getMapTarget(event: Event): Element | null {
  if (!targets.has(event)) targets.set(event, findMapTarget(event));
  return targets.get(event) ?? null;
}

function findMapTarget(event: Event): Element | null {
  const target = event.target instanceof Element ? event.target : null;
  if (event.type === "touchmove" || !target?.closest("#viewbox")) return target;

  const isShield = target.id === "mapShield";
  if (isShield && event.type === "mousemove") return target; // the map is moving: there is nothing to point at yet
  if (isShield) (target as HTMLElement).hidden = true;
  const isUnclear = isShield || target.id === "viewbox"; // a click that brings the shield down is on their parent
  const isOutdated = Layers.standIn(getMapPoint(event as MouseEvent | TouchEvent));
  if (!isUnclear && !isOutdated) return target; // it is more exact than the point of the event, which is in whole pixels

  const { left, top } = ensureEl("map").getBoundingClientRect();
  const [x, y] = getPointer(event as MouseEvent | TouchEvent, ensureEl("map"));
  return document.elementFromPoint(left + x, top + y) ?? target;
}
