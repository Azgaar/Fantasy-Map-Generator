import type { ZoomSize } from "@/data/style-choices";
import type { Point } from "@/types/global";

/** A window of the given size, and the map as it is moved and scaled in it */
export type View = Readonly<Record<"width" | "height" | "scale" | "x" | "y", number>>;

type Size = Readonly<Record<"width" | "height", number>>;

const PRINT_RATIO = 3; // 300 dpi
const MAX_PRINT_PIXELS = 16_000_000; // of a canvas

/** The view on screen */
class MapViewport implements View {
  isPrinting = false; // the frame is the only one, for a page
  /** How much of each side the map frame hides: the map is fitted into the rest */
  inset = 0;
  private size = { width: 0, height: 0 };
  private transform = { scale: 1, x: 0, y: 0 };

  get width() {
    return this.size.width;
  }

  get height() {
    return this.size.height;
  }

  get scale() {
    return this.transform.scale;
  }

  get x() {
    return this.transform.x;
  }

  get y() {
    return this.transform.y;
  }

  /** The px of a canvas in a css one: as on the screen, which another monitor or browser zoom changes, or more for a page */
  get ratio() {
    const ratio = window.devicePixelRatio || 1;
    if (!this.isPrinting) return ratio;
    return Math.max(ratio, Math.min(PRINT_RATIO, Math.sqrt(MAX_PRINT_PIXELS / (this.width * this.height))));
  }

  resize(width: number, height: number): void {
    this.size = { width, height };
  }

  moveTo(scale: number, x: number, y: number): void {
    this.transform = { scale, x, y };
  }

  /** The least scale at which a map has no edge in sight, with a frame of the given depth around it */
  getCoverScale(map: Size, inset = this.inset): number {
    return Math.max((this.width - inset * 2) / map.width, (this.height - inset * 2) / map.height);
  }

  /** The size of a map without what the frame cuts off its right or bottom side: the room inside is of another shape */
  getFramedSize(map: Size): Size {
    if (!this.inset) return map;
    const [open, framed] = [this.getCoverScale(map, 0), this.getCoverScale(map)];
    const getCut = (side: number) => Math.max(side / open - (side - this.inset * 2) / framed, 0);
    return { width: map.width - getCut(this.width), height: map.height - getCut(this.height) };
  }

  /** The map point under a point of the map window */
  toMapPoint(x: number, y: number): Point {
    return [(x - this.x) / this.scale, (y - this.y) / this.scale];
  }
}

export const viewport = new MapViewport();

/** Give a canvas laid over the map its size, `ratio` px to a css one */
export function fitCanvas(canvas: HTMLCanvasElement, view: View = viewport, ratio = viewport.ratio): void {
  const [width, height] = [Math.round(view.width * ratio), Math.round(view.height * ratio)];
  if (canvas.width !== width) canvas.width = width; // even the same size again would clear it
  if (canvas.height !== height) canvas.height = height;
}

/** The font size at a zoom scale, in % of the size at scale 1: from growing with the map to keeping its pixels */
const ZOOM_CURVES: Record<ZoomSize, (scale: number) => number> = {
  screen: scale => 100 / scale,
  arithmetic: scale => (100 + 100 / scale) / 2,
  geometric: scale => 100 / Math.sqrt(scale),
  natural: scale => 100 / (1 + (scale - 1) / 80),
  map: () => 100
};

/** The layers whose font size follows the zoom, each as its `zoomSize` style option says; every other layer keeps its sizes */
export const ZOOMED_LAYERS = ["labels", "markers", "burgIcons", "military"] as const;
type ZoomedLayer = (typeof ZOOMED_LAYERS)[number];

/** The font size of a zoomed layer at a scale, in px: 100 at scale 1. The controls take a hundredth of it for their `--px` */
export const zoomFontSize = (layer: ZoomedLayer | "controls", scale: number): number =>
  Math.max(Math.round(ZOOM_CURVES[styles[layer].options.zoomSize as ZoomSize](scale) * 100) / 100, 1);
