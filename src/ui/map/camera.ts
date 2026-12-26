// The view of the map: it moves on a gesture or when asked, and takes every layer with it
import { type D3ZoomEvent, interpolateZoom, select, type ZoomView, zoom, zoomIdentity, zoomTransform } from "d3";
import { FeatureMasks } from "@/renderers/feature-masks";
import { Layers } from "@/renderers/layers";
import { viewport, ZOOMED_LAYERS, zoomFontSize } from "@/renderers/viewport/viewport";
import { ViewportLayers } from "@/renderers/viewport/viewport-renderer";
import { ensureEl, findEl } from "@/utils/node-utils";
import { minmax, rn } from "@/utils/number-utils";

type Transform = ReturnType<typeof zoomIdentity.scale>;

const DEFAULT_SCALES: [min: number, max: number] = [1, 20];
const UNSEEN_CHANGE = 0.01; // of a size, while the map is moving
/** What is sized in `--px`, and the size of it in map units */
const CONTROL_UNITS: [selector: string, getSize: () => number][] = [
  ['[data-layer="rulers"]', () => 1 / viewport.scale],
  [
    '[data-layer="controls"], [data-layer="rulers"] .rulerPoints, #regimentBase, #rotationControl, #journeyOverlay',
    () => zoomFontSize("controls", viewport.scale) / 100
  ]
];

class MapCamera {
  private readonly behavior = zoom<HTMLElement, unknown>()
    .scaleExtent(DEFAULT_SCALES)
    .extent(() => this.getWindow())
    .interpolate((from, to) => this.planFlight(from, to))
    .on("zoom", event => this.follow(event))
    .on("end", () => this.land());
  private readonly listeners = new Set<() => void>();
  private frameId: number | null = null; // a frame to come
  private shown = { scale: 1, x: 0, y: 0 }; // the view as of the last frame
  private isMoving = false;
  private controls: CSSStyleRule[] = [];

  private get map() {
    return select<HTMLElement, unknown>("#map");
  }

  /** Let the map be dragged and zoomed */
  attach(): void {
    this.map.call(this.behavior);
    this.sizeControls();
  }

  /** Call `listener` after each frame of a move until the returned function is called */
  onMove(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Zoom to a map point, centred where the extents allow */
  zoomTo(x: number, y: number, scale = 8, duration = 2000): void {
    const k = minmax(scale, ...this.behavior.scaleExtent());
    const { width, height } = viewport;
    this.move(
      this.constrainTransform(zoomIdentity.translate(x * -k + width / 2, y * -k + height / 2).scale(k)),
      duration
    );
  }

  /** Back to the initial view: the map origin at the smallest scale the extents allow */
  reset(duration = 1000): void {
    const { inset } = viewport;
    this.move(zoomIdentity.translate(inset, inset).scale(this.behavior.scaleExtent()[0]), duration);
  }

  panBy(x: number, y: number): void {
    this.behavior.translateBy(this.map, x, y);
  }

  setScale(scale: number): void {
    this.behavior.scaleTo(this.map, scale);
  }

  scaleBy(factor: number): void {
    this.behavior.scaleBy(this.map, factor);
  }

  setScaleExtent(min: number, max: number): void {
    this.behavior.scaleExtent([min, max]);
  }

  setTranslateExtent(x0: number, y0: number, x1: number, y1: number): void {
    this.behavior.translateExtent([
      [x0, y0],
      [x1, y1]
    ]);
  }

  /**
   * Pull the current view back inside the extents. d3 applies them to gestures only, so a scale or a
   * translate that a new viewport or a new map has put out of bounds stays there until asked
   */
  constrain(): void {
    const map = findEl("map");
    if (map && "__zoom" in map) this.setScale(zoomTransform(map).k); // or it is not attached yet
  }

  /** Draw what depends on the zoom as it should be at rest */
  settle(): void {
    FeatureMasks.fit();
    this.sizeLayers();
    this.sizeControls();
    ViewportLayers.renderNow();

    if (!options.app.mode && options.app.performance.stateHalos) {
      const statesHalo = select(Layers.get("states").find(document, "statesHalo"));
      const desired = styles.states.groups.statesHalo.attrs["stroke-width"] ?? 0;
      const haloSize = rn(desired / viewport.scale ** 0.8, 2);
      statesHalo.attr("stroke-width", haloSize).style("display", haloSize > 0.1 ? "block" : "none");
    }
  }

  private move(transform: Transform, duration: number): void {
    if (duration) this.map.transition().duration(duration).call(this.behavior.transform, transform);
    else this.behavior.transform(this.map, transform);
  }

  private follow({ transform: { k, x, y } }: D3ZoomEvent<HTMLElement, unknown>): void {
    if (viewport.scale === k && viewport.x === x && viewport.y === y) return;
    viewport.moveTo(k, x, y);
    this.isMoving = true;
    this.shield(true);
    this.frameId ??= requestAnimationFrame(() => this.drawFrame());
  }

  /** Keep it cheap: it runs with every frame of a move */
  private drawFrame(): void {
    this.frameId = null;
    const { scale, x, y } = viewport;
    const isScaled = this.shown.scale !== scale;
    if (!isScaled && this.shown.x === x && this.shown.y === y) return;
    this.shown = { scale, x, y };
    const isContinuous = options.app.performance.viewportRedraw === "continuous";

    if (isScaled) Layers.draw("scaleBar"); // first: it measures itself, which lays out all that has changed so far
    Layers.setCamera(viewport);
    FeatureMasks.fit();
    if (isScaled) this.sizeControls();
    if (isScaled && isContinuous) this.sizeLayers(UNSEEN_CHANGE);
    Layers.draw("coordinates");
    for (const listener of this.listeners) listener();
    if (isContinuous) ViewportLayers.schedule();
  }

  private land(): void {
    this.shield(false);
    if (!this.isMoving) return;
    this.isMoving = false;

    if (this.frameId !== null) {
      cancelAnimationFrame(this.frameId);
      this.drawFrame();
    }
    this.settle();
  }

  /** Cover the map while it moves: with every wheel tick the browser looks for what is under the pointer, through all the layers */
  private shield(isUp: boolean): void {
    ensureEl("mapShield").hidden = !isUp;
  }

  /** The sizes of some layers follow the zoom. A write restyles the whole layer, so one that changes less than `slack` waits */
  private sizeLayers(slack = 0): void {
    for (const layer of ZOOMED_LAYERS) {
      const group = Layers.get(layer).find();
      const size = zoomFontSize(layer, viewport.scale);
      const applied = Number.parseFloat(group?.getAttribute("font-size") ?? "0");
      if (Math.abs(size - applied) > applied * slack) group?.setAttribute("font-size", `${size}px`);
    }
  }

  /** Ruler lines and labels keep their screen size, editing handles grow as the `zoomSize` style option says; a rule restyles only them */
  private sizeControls(): void {
    if (!this.controls.length) {
      const sheet = document.head.appendChild(document.createElement("style")).sheet!;
      for (const [i, [selector]] of CONTROL_UNITS.entries()) sheet.insertRule(`${selector} {}`, i);
      this.controls = Array.from(sheet.cssRules) as CSSStyleRule[];
    }
    for (const [i, [, getSize]] of CONTROL_UNITS.entries())
      this.controls[i].style.setProperty("--px", `${getSize()}px`);
  }

  /** The part of the viewport the map frame leaves to the map */
  private getWindow(): [[number, number], [number, number]] {
    const { width, height, inset } = viewport;
    return [
      [inset, inset],
      [width - inset, height - inset]
    ];
  }

  /** Pull a transform inside the scale and translate extents: d3 does this for gestures, not for `transform` */
  private constrainTransform(transform: Transform): Transform {
    return this.behavior.constrain()(transform, this.getWindow(), this.behavior.translateExtent());
  }

  /** d3 plans a fly-over between two views that dips below the cover scale; keep every frame inside the extents */
  private planFlight(from: ZoomView, to: ZoomView) {
    const flight = interpolateZoom(from, to);
    const constrained = (t: number) => this.constrainView(flight(t));
    constrained.duration = flight.duration;
    return constrained;
  }

  /** A view is the map point under the viewport centre and the longer side of the map's window in map units */
  private constrainView([cx, cy, span]: ZoomView): ZoomView {
    const { width, height, inset } = viewport;
    const side = Math.max(width, height) - inset * 2;
    const k = minmax(side / span, ...this.behavior.scaleExtent());
    const { x, y } = this.constrainTransform(zoomIdentity.translate(width / 2 - cx * k, height / 2 - cy * k).scale(k));
    return [(width / 2 - x) / k, (height / 2 - y) / k, side / k];
  }
}

export const Camera = new MapCamera();
