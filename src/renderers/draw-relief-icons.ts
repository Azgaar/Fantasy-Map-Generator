import type { IconSetId } from "@/model/icon-sets";
import { Icons } from "@/model/icons";
import type { ReliefIcon } from "@/model/physical/relief-generator";
import { Relief } from "@/model/physical/relief-generator";
import type { Layer } from "@/renderers/layer";
import { Layers } from "@/renderers/layers";
import {
  type Box,
  boundsIntersect,
  Scene,
  ViewportLayers,
  type ViewportRenderContext
} from "@/renderers/viewport/viewport-renderer";
import { log } from "@/utils/logger";
import { escapeHtml } from "@/utils/string-utils";

/** an icon as drawn: `id` is its index in `pack.relief`, the box is the drawn one */
interface ReliefShape extends Box {
  id: string;
  href: string;
  x: number;
  y: number;
  size: number;
}

const scene = new Scene<ReliefShape>(); // an erased layer has no scene, an empty one still draws
const layer = ViewportLayers.register({ id: "relief", render: reconcileRelief });
const rendered = new WeakMap<Element, ReliefShape>();
let frameId: number | null = null;

interface ReliefPresentation {
  render: (terrain: SVGGElement) => boolean;
  invalidate: () => void;
  clear: () => void;
}
let presentation: ReliefPresentation | undefined;

/** An opt-in live presentation; clones always materialize vector relief. */
export function installReliefPresentation(next: ReliefPresentation): () => void {
  if (presentation) throw new Error("A relief presentation is already installed");
  presentation = next;
  layer.render();
  return () => {
    if (presentation !== next) return;
    presentation = undefined;
    next.clear();
    layer.render();
  };
}

export const renderReliefNow = (): void => layer.render();

/** the icon sets the layer draws with */
export const getReliefIconSets = (): IconSetId[] =>
  Relief.requiredIconSets(pack.relief ?? [], styles.relief.options.set);

export async function drawRelief(): Promise<void> {
  if (!pack.relief?.length) Relief.generate();
  scene.replace(buildShapes()); // drawn from now: an export meanwhile takes the relief and loads its icons
  const sets = getReliefIconSets();
  if (!Icons.areSettled(sets)) await Icons.loadAll(sets); // settled icons draw at once, within the caller's log group

  log.time("drawRelief");
  presentation?.invalidate();
  layer.render();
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
  scene.invalidate();
  presentation?.clear();
  layer.getEl().replaceChildren();
}

function buildShapes(): ReliefShape[] {
  const { set, size } = styles.relief.options; // size is a render multiplier: the stored size stays as it is
  const hrefs = new Map<string, string>(); // a map draws a handful of symbols thousands of times

  return (pack.relief ?? []).map((icon, index) => {
    const drawn = icon.s * size;
    const shift = (drawn - icon.s) / 2; // scale around the icon's centre, so it stays on its cell point
    const x = icon.x - shift;
    const y = icon.y - shift;
    const symbol = Relief.symbolId(icon, set);
    let href = hrefs.get(symbol);
    if (href === undefined) {
      href = Icons.href(symbol);
      hrefs.set(symbol, href);
    }
    return { id: String(index), href, x, y, size: drawn, x0: x, y0: y, x1: x + drawn, y1: y + drawn };
  });
}

/** Keep the icons still in view, add the ones coming into it; the paint order stays the data order */
function reconcileRelief({ root, bounds }: ViewportRenderContext): void {
  const terrain = Layers.get("relief").find(root);
  if (!terrain) return;
  if (!scene.valid || !Layers.isOn("relief")) {
    if (root === document) presentation?.clear();
    return void terrain.replaceChildren();
  }
  if (root === document && presentation?.render(terrain)) return;

  const shapes = root === document ? scene.values() : buildShapes(); // an export takes the data and style as they are now
  const visible: ReliefShape[] = [];
  for (const shape of shapes) {
    if (boundsIntersect(shape, bounds)) visible.push(shape);
  }
  const visibleIds = new Set(visible.map(shape => shape.id));

  const elements = new Map<string, Element>();
  for (const child of Array.from(terrain.children)) {
    const id = child.getAttribute("data-id");
    if (id !== null && visibleIds.has(id)) elements.set(id, child);
    else child.remove();
  }

  if (!elements.size) {
    terrain.innerHTML = getMarkup(visible); // nothing kept: one parse
    remember(terrain.children, visible);
    return;
  }

  // the new icons are parsed in one go; each goes before the next kept one
  const added = visible.filter(shape => !elements.has(shape.id));
  const parsed = terrain.ownerDocument.createElementNS(terrain.namespaceURI, "g");
  parsed.innerHTML = getMarkup(added);
  const nodes = Array.from(parsed.children);
  remember(nodes, added);

  let next: ChildNode | null = terrain.firstChild;
  let n = 0;
  for (const shape of visible) {
    const element = elements.get(shape.id);
    if (!element) {
      terrain.insertBefore(nodes[n++], next);
      continue;
    }
    if (rendered.get(element) !== shape) update(element, shape); // the data or style changed since it was drawn
    next = element.nextSibling;
  }
}

function getMarkup(shapes: ReliefShape[]): string {
  return shapes
    .map(
      ({ id, href, x, y, size }) =>
        `<use href="${escapeHtml(href)}" data-id="${id}" x="${x}" y="${y}" width="${size}" height="${size}"/>`
    )
    .join("");
}

function remember(elements: ArrayLike<Element>, shapes: ReliefShape[]): void {
  for (let i = 0; i < shapes.length; i++) rendered.set(elements[i], shapes[i]);
}

function update(element: Element, shape: ReliefShape): void {
  const previous = rendered.get(element);
  rendered.set(element, shape);
  const { href, x, y, size } = shape;
  if (previous?.href === href && previous.x === x && previous.y === y && previous.size === size) return;
  element.setAttribute("href", href);
  element.setAttribute("x", String(x));
  element.setAttribute("y", String(y));
  element.setAttribute("width", String(size));
  element.setAttribute("height", String(size));
}
