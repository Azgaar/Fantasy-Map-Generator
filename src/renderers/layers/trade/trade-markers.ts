// The trade layer: ships and wagons on their way, a step further with every frame
import { curveCatmullRom, line } from "d3";
import { DEFAULT_TRADE_ANIMATION } from "@/data/trade-animation-options";
import { CanvasLayer } from "@/renderers/canvas/canvas-layer";
import { SvgPictures } from "@/renderers/canvas/svg-pictures";
import { FrameTask } from "@/renderers/canvas/timing";
import type { Layer } from "@/renderers/layers/layer";
import { fitCanvas, viewport } from "@/renderers/viewport/viewport";
import type { ViewportBounds } from "@/renderers/viewport/viewport-renderer";
import type { Deal } from "@/types/economy";
import type { Point } from "@/types/global";
import { log } from "@/utils/logger";
import { createEl, ensureEl, findEl } from "@/utils/node-utils";
import { minmax, rn } from "@/utils/number-utils";
import { TradeAnimation, type TradeSegment } from "./trade-animation";

/** A deal on its way, one segment after another */
interface TradeMarker {
  id: string;
  deal: Deal;
  segments: TradeSegment[];
  at: number; // the segment it is on
  track: Track;
  elapsed: number; // ms on the segment, the pause after it included
  x: number;
  y: number;
  angle: number; // rad
}

const DRAWINGS = {
  water: { id: "trade-marker-water", src: "./images/markers/ship.svg" },
  land: { id: "trade-marker-land", src: "./images/markers/wagon.svg" }
} as const;

const HIGHLIGHT = { color: "#cc1111", width: 0.5, opacity: 0.7 };
const MAX_STEP = 1000; // ms: after a longer one, as in a hidden tab, the markers go on from where they were

const getLine = line<Point>().curve(curveCatmullRom.alpha(0.1));

class TradeMarkersLayer extends CanvasLayer<TradeMarker> {
  private readonly pictures = new SvgPictures(() => {}); // the next step shows them
  private readonly moving = new FrameTask(() => this.step());
  private markers: TradeMarker[] = []; // the pausing ones too
  private highlighted = ""; // svg path
  private steppedAt = 0;
  private lastId = 0;

  /** All the markers set off anew */
  async draw(layer: Layer): Promise<void> {
    this.layer = layer;
    this.markers = [];
    TradeAnimation.reset();
    try {
      await Promise.all(Object.values(DRAWINGS).map(loadDrawing));
      this.moving.request();
    } catch (error) {
      log.warn("Trade animation", error); // the next draw tries again
    }
  }

  clear(): void {
    this.moving.cancel();
    super.clear();
    this.markers = [];
    this.pictures.clear();
  }

  getDeal(id: string): Deal | undefined {
    return this.markers.find(marker => marker.id === id)?.deal;
  }

  highlight(points: Point[]): void {
    this.highlighted = getLine(points) ?? "";
    this.paint();
  }

  clearHighlight(): void {
    this.highlight([]);
  }

  paint(): void {
    if (!this.layer) return;
    const { scale, x, y, ratio } = viewport;
    const canvas = this.layer.getCanvas();
    fitCanvas(canvas);
    const ink = this.styleCanvas(this.layer, styles.trade.attrs);
    const context = canvas.getContext("2d")!;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "medium";
    context.setTransform(scale * ratio, 0, 0, scale * ratio, x * ratio, y * ratio);

    if (this.highlighted) {
      Object.assign(context, { strokeStyle: HIGHLIGHT.color, lineWidth: HIGHLIGHT.width, lineCap: "round" });
      context.globalAlpha = HIGHLIGHT.opacity;
      context.stroke(new Path2D(this.highlighted));
      context.globalAlpha = 1;
    }

    for (const { type, size, x, y, angle } of this.items.map(getLook)) {
      const { id } = DRAWINGS[type];
      this.pictures.request(id, { side: size * scale * ratio, ink, atRest: true });
      const picture = this.pictures.get(id);
      if (!picture) continue;
      context.save();
      context.translate(x, y);
      context.rotate(angle);
      context.drawImage(picture, -size / 2, -size / 2, size, size);
      context.restore();
    }
    context.resetTransform();
  }

  protected getItemsAt([x, y]: Point): TradeMarker[] {
    return this.items.filter(marker => Math.hypot(marker.x - x, marker.y - y) <= getReach());
  }

  protected getItemsIn({ x0, y0, x1, y1 }: ViewportBounds): TradeMarker[] {
    const reach = options.app.trade.animation.markerSize;
    return this.items.filter(({ x, y }) => x + reach >= x0 && x - reach <= x1 && y + reach >= y0 && y - reach <= y1);
  }

  protected toSvg(markers: TradeMarker[]): string {
    const { color, width, opacity } = HIGHLIGHT;
    const route = `<path d="${this.highlighted}" fill="none" stroke="${color}" stroke-width="${width}" stroke-opacity="${opacity}" stroke-linecap="round" pointer-events="none"/>`;
    const drawn = markers.map(getLook).map(({ id, type, size, x, y, angle }) => {
      const place = `translate(${rn(x, 2)}, ${rn(y, 2)}) rotate(${rn((angle * 180) / Math.PI, 1)})`;
      return `<g id="${id}" class="tradeMarker" transform="${place}">
        <use href="#${DRAWINGS[type].id}" width="${size}" height="${size}" x="${-size / 2}" y="${-size / 2}" pointer-events="none"/>
        <circle r="${getReach()}" fill="none" stroke="none" pointer-events="all" style="cursor: pointer"/>
      </g>`;
    });
    return (this.highlighted ? route : "") + drawn.join("");
  }

  private step(): void {
    const now = performance.now();
    const passed = now - this.steppedAt;
    this.steppedAt = now;
    this.markers = this.markers.filter(marker => advance(marker, passed > MAX_STEP ? 0 : passed));
    this.addMarkers();
    this.items = this.markers.filter(({ track, elapsed }) => elapsed < track.duration);
    this.updateStandIns(); // for the pointer to hit a marker where it is now
    this.paint();
    if (this.markers.length) this.moving.request();
  }

  private addMarkers(): void {
    const count = options.app.trade.animation.concurrent ?? DEFAULT_TRADE_ANIMATION.concurrent;
    while (this.markers.length < count) {
      const trip = TradeAnimation.getTrip();
      if (!trip) return;
      const track = new Track(trip.segments[0]);
      this.markers.push({ ...trip, id: `tradeMarker${++this.lastId}`, at: 0, track, elapsed: 0, ...track.getPlace(0) });
    }
  }
}

/** The way along a segment, looked up about every map unit: to ask svg for a point takes long */
class Track {
  readonly duration: number; // ms
  private readonly path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  private readonly length: number;
  private readonly last: number; // index of the last point
  private readonly points: Point[] = [];

  constructor({ type, points }: TradeSegment) {
    this.path.setAttribute("d", getLine(points) ?? "");
    this.length = this.path.getTotalLength();
    this.last = Math.max(1, Math.ceil(this.length));
    const { duration, landDurationModifier } = options.app.trade.animation;
    this.duration = this.length * duration * (type === "land" ? landDurationModifier : 1);
  }

  /** The place at a share of the way, turned towards the next */
  getPlace(share: number): { x: number; y: number; angle: number } {
    const position = share * this.last;
    const i = Math.min(this.last - 1, Math.floor(position));
    const part = position - i;
    const [from, to] = [this.getPoint(i), this.getPoint(i + 1)];
    const angle = getAngle(from, to);
    const next = i + 2 <= this.last ? getAngle(to, this.getPoint(i + 2)) : angle;
    const turn = Math.atan2(Math.sin(next - angle), Math.cos(next - angle)); // the short way round
    return {
      x: from[0] + (to[0] - from[0]) * part,
      y: from[1] + (to[1] - from[1]) * part,
      angle: angle + turn * part
    };
  }

  private getPoint(i: number): Point {
    if (!this.points[i]) {
      const { x, y } = this.path.getPointAtLength((i / this.last) * this.length);
      this.points[i] = [x, y];
    }
    return this.points[i];
  }
}

export const TradeMarkers = new TradeMarkersLayer("trade");

/** Move a marker on; false once it has arrived */
function advance(marker: TradeMarker, passed: number): boolean {
  marker.elapsed += passed;
  if (marker.elapsed >= marker.track.duration + options.app.trade.animation.segmentChangePause) {
    marker.at++;
    if (marker.at === marker.segments.length) return false;
    marker.track = new Track(marker.segments[marker.at]);
    marker.elapsed = 0;
  }
  const { track, elapsed } = marker;
  if (elapsed < track.duration) Object.assign(marker, track.getPlace(elapsed / track.duration));
  return true;
}

function getLook({ id, segments, at, x, y, angle }: TradeMarker) {
  const { type } = segments[at];
  const size = options.app.trade.animation.markerSize;
  return { id, type, size: type === "land" ? size / 1.6 : size, x, y, angle };
}

/** How far from its middle a marker can be clicked, in map units */
const getReach = () => minmax(options.app.trade.animation.markerSize, 2, 6);

const getAngle = ([x0, y0]: Point, [x1, y1]: Point) => Math.atan2(y1 - y0, x1 - x0);

/** Put a drawing into the defs of the map, for the pictures and the exports */
async function loadDrawing({ id, src }: { id: string; src: string }): Promise<void> {
  if (findEl(id)) return;
  const response = await fetch(src);
  if (!response.ok) throw new Error(`Trade marker ${src}: ${response.status}`);
  const svg = new DOMParser().parseFromString(await response.text(), "image/svg+xml").documentElement;
  if (findEl(id)) return;
  const symbol = createEl("symbol", id, { viewBox: svg.getAttribute("viewBox") ?? "" });
  symbol.append(...svg.childNodes);
  ensureEl("trade-markers").append(symbol);
}
