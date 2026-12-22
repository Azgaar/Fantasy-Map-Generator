import type { IconSetId } from "@/model/icon-sets";
import { CustomIcons, Icons } from "@/model/icons";
import type { ReliefIcon } from "@/model/physical/relief-generator";
import { Relief } from "@/model/physical/relief-generator";
import type { Layer } from "@/renderers/layer";
import { Layers } from "@/renderers/layers";
import { ReliefPainter, type ReliefQuad } from "@/renderers/relief-painter";
import {
  type Box,
  boundsIntersect,
  ViewportLayers,
  type ViewportRenderContext
} from "@/renderers/viewport/viewport-renderer";
import type { Point } from "@/types/global";
import { log } from "@/utils/logger";
import { escapeHtml } from "@/utils/string-utils";

/** an icon as drawn: `id` is its index in `pack.relief`, the box is the drawn one */
interface ReliefShape extends ReliefQuad, Box {
  id: number;
}

ViewportLayers.register({ id: "relief", render: renderVectors });
let shapes: ReliefShape[] = []; // as of the last draw
const standIns = new Map<number, Element>(); // by icon id; kept when the pointer leaves, as a menu may still hold one
let frameId: number | null = null;
CustomIcons.subscribe(id => {
  if (shapes.some(({ symbol }) => symbol === id)) redrawRelief();
});

/** the icon sets the layer draws with */
export const getReliefIconSets = (): IconSetId[] =>
  Relief.requiredIconSets(pack.relief ?? [], styles.relief.options.set);

export async function drawRelief(): Promise<void> {
  if (!pack.relief?.length) Relief.generate();
  const sets = getReliefIconSets();
  if (!Icons.areSettled(sets)) await Icons.loadAll(sets); // settled icons draw at once, within the caller's log group
  if (!Layers.isOn("relief")) return; // turned off meanwhile

  log.time("drawRelief");
  const layer = Layers.get("relief");
  const { opacity, filter, mask } = styles.relief.attrs;
  const canvas = layer.getCanvas();
  canvas.style.opacity = String(opacity ?? 1);
  canvas.style.filter = filter ?? "";
  shapes = buildShapes();
  const { stroke, color, fontFamily } = getComputedStyle(layer.getEl());
  const clip = mask === "url(#land)" ? "land" : mask === "url(#water)" ? "water" : null;
  void ReliefPainter.show(canvas, shapes, { ink: `stroke:${stroke};color:${color};font-family:${fontFamily}`, clip });
  updateStandIns();
  log.timeEnd("drawRelief");
}

export const redrawRelief = (): void => {
  if (frameId !== null) return;
  frameId = requestAnimationFrame(() => {
    frameId = null;
    Layers.draw("relief");
  });
};

/** the icon a rendered `<use>` stands for: `data-id` is its index in `pack.relief` as of the last draw */
export const getReliefIcon = (dataId: string): ReliefIcon | undefined => pack.relief?.[Number(dataId)];

export function removeRelief(layer: Layer): void {
  shapes = [];
  standIns.clear();
  ReliefPainter.clear();
  layer.getEl().replaceChildren();
}

function buildShapes(): ReliefShape[] {
  const { set, size } = styles.relief.options; // size is a render multiplier: the stored size stays as it is
  const known = new Set<string>(); // a map draws a handful of symbols thousands of times

  return (pack.relief ?? []).map((icon, id) => {
    const drawn = icon.s * size;
    const shift = (drawn - icon.s) / 2; // scale around the icon's centre, so it stays on its cell point
    const x = icon.x - shift;
    const y = icon.y - shift;
    const symbol = Relief.symbolId(icon, set);
    if (!known.has(symbol)) {
      Icons.href(symbol); // makes a glyph's symbol
      known.add(symbol);
    }
    return { id, symbol, x, y, size: drawn, x0: x, y0: y, x1: x + drawn, y1: y + drawn };
  });
}

/** The relief as vectors, for an export; the live map's is on the canvas */
function renderVectors({ root, bounds }: ViewportRenderContext): void {
  if (root === document) return;
  const terrain = Layers.get("relief").find(root);
  if (terrain) terrain.innerHTML = getMarkup(buildShapes().filter(shape => boundsIntersect(shape, bounds)));
}

/** Put the icons at a map point into the layer's group, unseen: a hit on one follows its art, as if the map were svg */
export function standInRelief([x, y]: Point): boolean {
  const under = shapes.filter(shape => x >= shape.x0 && x <= shape.x1 && y >= shape.y0 && y <= shape.y1);
  const group = Layers.get("relief").getEl();
  const uses = under.map(shape => standIns.get(shape.id) ?? createStandIn(shape));
  for (const element of Array.from(group.children)) if (!uses.includes(element)) element.remove();
  uses.forEach((use, i) => {
    if (group.children[i] !== use) group.insertBefore(use, group.children[i] ?? null);
  });
  return under.length > 0;
}

function createStandIn(shape: ReliefShape): Element {
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  placeStandIn(use, shape);
  standIns.set(shape.id, use);
  return use;
}

function placeStandIn(use: Element, { id, symbol, x, y, size }: ReliefShape): void {
  const attributes = { href: `#${symbol}`, "data-id": id, x, y, width: size, height: size };
  for (const [name, value] of Object.entries(attributes)) use.setAttribute(name, String(value));
}

/** After a redraw the ones in place follow their icons as the same elements: a touch ends when its target is removed */
function updateStandIns(): void {
  for (const [id, use] of standIns) {
    if (!use.isConnected) standIns.delete(id);
    else if (shapes[id]) placeStandIn(use, shapes[id]);
  }
}

function getMarkup(icons: ReliefShape[]): string {
  return icons
    .map(
      ({ id, symbol, x, y, size }) =>
        `<use href="#${escapeHtml(symbol)}" data-id="${id}" x="${x}" y="${y}" width="${size}" height="${size}"/>`
    )
    .join("");
}
