// The ocean is too heavy to draw with every frame, so the canvas shows pictures of its vectors
import type { CanvasDrawing, Layer } from "@/renderers/layer";
import { loadSvgPicture } from "@/renderers/svg-picture";
import { viewport } from "@/renderers/viewport/viewport";
import { type Box, ViewportLayers, type ViewportRenderContext } from "@/renderers/viewport/viewport-renderer";
import { log } from "@/utils/logger";
import { createEl, findEl } from "@/utils/node-utils";
import { getOceanVectors } from "./ocean-vectors";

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
  private canvas: HTMLCanvasElement | null = null; // null until the first draw
  private vectors: string | null = null; // null for a sea without a coast
  private pictures: Picture[] = []; // all of the map and, once it is zoomed in, the part on screen in its sharpness
  private isStale = false; // the pictures are of what the ocean was before
  private isFailed = false; // the last ones could not be taken, the next frame tries again
  private turn = 0; // pictures that are late give way to later ones
  private timer = 0;
  private outlines: MutationObserver | null = null;

  constructor() {
    ViewportLayers.register({ id: "ocean", render: context => this.exportTo(context) });
  }

  /** The pictures on screen stay until the new ones are there */
  draw(layer: Layer): void {
    this.canvas = layer.getCanvas();
    this.vectors = getOceanVectors({ hasCoast: true });
    const features = findEl("featurePaths"); // the vectors refer to them
    this.outlines ??= new MutationObserver(() => this.redraw());
    this.outlines.disconnect();
    if (features) this.outlines.observe(features, { subtree: true, childList: true, attributes: true });
    this.show();
    this.redraw();
  }

  /** Leave the sea without a coast */
  clear(): void {
    this.vectors = null;
    this.pictures = [];
    this.outlines?.disconnect();
    this.show();
    this.redraw();
  }

  /** Take the pictures anew, once for all that changes at a time */
  redraw(): void {
    this.turn++;
    this.isStale = true;
    this.schedule(0);
  }

  /** A picture takes longer than a frame, so the sharp one waits for the camera to rest */
  paint(): void {
    this.show();
    if (!this.isStale || this.isFailed) this.schedule(SETTLE_MS);
  }

  /** Put the pictures where the camera is, the colour of the sea until there are any */
  private show(): void {
    if (!this.canvas) return;
    const ratio = window.devicePixelRatio || 1;
    const [width, height] = [Math.round(viewport.width * ratio), Math.round(viewport.height * ratio)];
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;

    const context = this.canvas.getContext("2d")!;
    context.clearRect(0, 0, width, height);
    const [scale, x, y] = [viewport.scale * ratio, viewport.x * ratio, viewport.y * ratio];
    if (!this.pictures.length) {
      const { graph } = options.map;
      context.fillStyle = styles.ocean.groups.base.attrs.fill ?? "black";
      context.fillRect(x, y, graph.width * scale, graph.height * scale);
    }
    for (const { region, bitmap } of this.pictures) {
      const { x0, y0, x1, y1 } = region;
      const place = [x + x0 * scale, y + y0 * scale, (x1 - x0) * scale, (y1 - y0) * scale] as const;
      context.clearRect(...place); // the sharper picture takes the place of the other
      context.drawImage(bitmap, ...place);
    }
  }

  getPicture(width: number, height: number): string {
    if (!this.pictures.length) return "";
    const canvas = document.createElement("canvas");
    Object.assign(canvas, { width, height });
    canvas.getContext("2d")!.drawImage(this.pictures[0].bitmap, 0, 0, width, height);
    return canvas.toDataURL();
  }

  /** The vectors themselves, for a copy of the map */
  private exportTo({ root }: ViewportRenderContext): void {
    const group = root === document ? null : root.querySelector('[data-layer="ocean"]');
    if (group) group.innerHTML = this.getVectors();
  }

  private getVectors(): string {
    return this.vectors ?? getOceanVectors({ hasCoast: false });
  }

  private schedule(delay: number): void {
    this.isFailed = false;
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.takePictures(), delay);
  }

  /** Take the pictures the view needs and does not have */
  private async takePictures(): Promise<void> {
    if (!this.canvas) return;
    const turn = ++this.turn;
    const vectors = this.getVectors();
    const known = this.isStale ? [] : this.pictures;
    const pictures: Picture[] = [];

    try {
      for (const region of this.getRegions()) {
        pictures.push(known.find(taken => this.covers(taken.region, region)) ?? (await this.take(vectors, region)));
        if (turn !== this.turn) return;
      }
    } catch (error) {
      this.isFailed = turn === this.turn;
      return void log.error("Cannot draw the ocean", error);
    }

    this.pictures = pictures;
    this.show();
    if (!this.isStale) return;
    this.isStale = false;
    this.schedule(SETTLE_MS); // the camera may have moved meanwhile
    this.canvas.dispatchEvent(new Event("drawn"));
  }

  private getRegions(): Region[] {
    const { width, height } = options.map.graph;
    const ratio = window.devicePixelRatio || 1;
    const map = this.getRegion({ x0: 0, y0: 0, x1: width, y1: height }, ratio);
    const view = viewport.scale > 1 && this.getRegion(ViewportLayers.getVisibleBounds(), viewport.scale * ratio);
    return [map, view].filter(region => !!region) as Region[];
  }

  private async take(vectors: string, region: Region): Promise<Picture> {
    const { x0, y0, x1, y1, scale } = region;
    const svg = createEl<SVGSVGElement>("svg", "", {
      viewBox: `${x0} ${y0} ${x1 - x0} ${y1 - y0}`,
      "shape-rendering": options.app.performance.shapeRendering
    });
    svg.innerHTML = vectors;
    const bitmap = new OffscreenCanvas(Math.round((x1 - x0) * scale), Math.round((y1 - y0) * scale));
    const image = await loadSvgPicture(svg, bitmap.width, bitmap.height);
    bitmap.getContext("2d")!.drawImage(image, 0, 0);
    return { region, bitmap };
  }

  /** The part of the map around a view, in whole pixels; null when the view is off the map */
  private getRegion(view: Box, scale: number): Region | null {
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
  private covers(taken: Region, needed: Region): boolean {
    const slack = PADDING / 2 / needed.scale;
    return (
      Math.abs(taken.scale / needed.scale - 1) < 0.01 &&
      taken.x0 <= needed.x0 + slack &&
      taken.y0 <= needed.y0 + slack &&
      taken.x1 >= needed.x1 - slack &&
      taken.y1 >= needed.y1 - slack
    );
  }
}

export const OceanCanvas = new OceanPainter();
