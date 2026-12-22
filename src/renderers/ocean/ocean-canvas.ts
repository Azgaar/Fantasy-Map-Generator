// The waves and the coastal bands are too heavy to draw with every frame, so the screen gets pictures of them.
// Their vectors stay in the layer's group, unseen: every copy of the map is made of those
import type { CanvasDrawing, Layer } from "@/renderers/layer";
import { loadSvgPicture } from "@/renderers/svg-picture";
import { viewport } from "@/renderers/viewport/viewport";
import { type Box, ViewportLayers } from "@/renderers/viewport/viewport-renderer";
import { log } from "@/utils/logger";
import { createEl, findEl } from "@/utils/node-utils";

interface Region extends Box {
  scale: number; // px per map unit
}

interface Picture {
  region: Region;
  bitmap: OffscreenCanvas;
}

const PADDING = 512; // px around the view, for the map to be dragged into
const MAX_PIXELS = 16_000_000;
const SETTLE_MS = 100;

class OceanPainter implements CanvasDrawing {
  private layer: Layer | null = null;
  private pictures: Picture[] = []; // all of the map and, once it is zoomed in, the part on screen in its sharpness
  private isStale = false; // the pictures show what the groups held before
  private turn = 0; // pictures that are late give way to later ones
  private timer = 0;
  private outlines: MutationObserver | null = null;

  constructor() {
    ViewportLayers.register({ id: "ocean", render: ({ root }) => void (root === document && this.sharpen()) });
  }

  /** Show what the layer's groups hold now */
  draw(layer: Layer): void {
    this.layer = layer;
    const features = findEl("featurePaths"); // the masks are made of them
    this.outlines ??= new MutationObserver(() => this.redraw());
    this.outlines.disconnect();
    if (features) this.outlines.observe(features, { subtree: true, childList: true, attributes: true });
    this.redraw();
  }

  /** The pictures on screen stay until the new ones are there */
  redraw(): void {
    this.isStale = true;
    void this.takePictures();
  }

  paint(): void {
    const canvas = this.layer?.getCanvas();
    if (!canvas || !(canvas.width || this.pictures.length)) return;
    const ratio = window.devicePixelRatio || 1;
    const [width, height] = this.pictures.length
      ? [Math.round(viewport.width * ratio), Math.round(viewport.height * ratio)]
      : [0, 0];
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;

    const context = canvas.getContext("2d")!;
    context.clearRect(0, 0, width, height);
    const [scale, x, y] = [viewport.scale * ratio, viewport.x * ratio, viewport.y * ratio];
    for (const { region, bitmap } of this.pictures) {
      const { x0, y0, x1, y1 } = region;
      const place = [x + x0 * scale, y + y0 * scale, (x1 - x0) * scale, (y1 - y0) * scale] as const;
      context.clearRect(...place); // the sharper picture takes the place of the other
      context.drawImage(bitmap, ...place);
    }
  }

  standIn(): boolean {
    return false;
  }

  /** A picture takes longer than a frame, so it waits for the zoom to rest */
  private sharpen(): void {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.takePictures(), SETTLE_MS);
  }

  /** Take the pictures the view needs and does not have */
  private async takePictures(): Promise<void> {
    const turn = ++this.turn;
    const vectors = ["oceanWaves", "oceanBands"]
      .map(id => this.layer?.find(document, id))
      .filter(group => !!group?.childElementCount) as Element[];
    const known = this.isStale ? [] : this.pictures;
    const pictures: Picture[] = [];

    try {
      for (const region of vectors.length ? this.getRegions() : [])
        pictures.push(known.find(taken => covers(taken.region, region)) ?? (await this.take(vectors, region)));
    } catch (error) {
      return void log.error("Cannot draw the coast of the ocean", error);
    }
    if (turn !== this.turn) return;

    this.isStale = false;
    this.pictures = pictures;
    this.paint();
  }

  private getRegions(): Region[] {
    const { width, height } = options.map.graph;
    const ratio = window.devicePixelRatio || 1;
    const map = getRegion({ x0: 0, y0: 0, x1: width, y1: height }, ratio);
    const view = viewport.scale > 1 && getRegion(ViewportLayers.getVisibleBounds(), viewport.scale * ratio);
    return [map, view].filter(region => !!region) as Region[];
  }

  private async take(vectors: Element[], region: Region): Promise<Picture> {
    const { x0, y0, x1, y1, scale } = region;
    const svg = createEl<SVGSVGElement>("svg", "", {
      viewBox: `${x0} ${y0} ${x1 - x0} ${y1 - y0}`,
      "shape-rendering": options.app.performance.shapeRendering
    });
    svg.append(...vectors.map(group => group.cloneNode(true)));
    const bitmap = new OffscreenCanvas(Math.round((x1 - x0) * scale), Math.round((y1 - y0) * scale));
    const image = await loadSvgPicture(svg, bitmap.width, bitmap.height);
    bitmap.getContext("2d")!.drawImage(image, 0, 0);
    return { region, bitmap };
  }
}

/** The part of the map around a view, in whole pixels; null when the view is off the map */
export function getRegion(view: Box, scale: number): Region | null {
  const { width, height } = options.map.graph;
  const padding = PADDING / scale;
  const [x0, y0] = [Math.max(0, view.x0 - padding), Math.max(0, view.y0 - padding)];
  const [x1, y1] = [Math.min(width, view.x1 + padding), Math.min(height, view.y1 + padding)];
  if (x1 <= x0 || y1 <= y0) return null;

  const allowed = Math.min(scale, Math.sqrt(MAX_PIXELS / ((x1 - x0) * (y1 - y0))));
  const [left, top] = [Math.floor(x0 * allowed) / allowed, Math.floor(y0 * allowed) / allowed];
  return {
    x0: left,
    y0: top,
    x1: left + Math.ceil((x1 - left) * allowed) / allowed,
    y1: top + Math.ceil((y1 - top) * allowed) / allowed,
    scale: allowed
  };
}

/** Whether a picture still serves: taken at the same scale, with the padding half used at most */
function covers(taken: Region, needed: Region): boolean {
  const slack = PADDING / 2 / needed.scale;
  return (
    Math.abs(taken.scale / needed.scale - 1) < 0.01 &&
    taken.x0 <= needed.x0 + slack &&
    taken.y0 <= needed.y0 + slack &&
    taken.x1 >= needed.x1 - slack &&
    taken.y1 >= needed.y1 - slack
  );
}

export const OceanCanvas = new OceanPainter();
