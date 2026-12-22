import { type D3ZoomEvent, interpolateZoom, select, type ZoomView, zoom, zoomIdentity, zoomTransform } from "d3";
import { resolvePerformancePreset } from "@/renderers/performance";
import { Layers } from "@/renderers/layers";
import { setViewportTransform, viewport, ZOOMED_LAYERS, zoomFontSize } from "@/renderers/viewport/viewport";
import { ViewportLayers } from "@/renderers/viewport/viewport-renderer";
import { ensureEl, findEl } from "@/utils/node-utils";
import { rn } from "@/utils/number-utils";

const IS_FIREFOX = navigator.userAgent.includes("Firefox");
const DEFAULT_SCALE_EXTENT: [number, number] = [1, 20];
const zoomBehavior = zoom<SVGSVGElement, unknown>().scaleExtent(DEFAULT_SCALE_EXTENT).interpolate(constrainedFlight);

export function applyZoomBehavior(): void {
  select<SVGSVGElement, unknown>("#map").call(zoomBehavior.on("zoom", onZoom).on("end", handleZoomEnd));
  applyControlsScale();
}

let frameId: number | null = null;
let pendingScaleChange = false;
let pendingPositionChange = false;
let isViewChanged = false;
const viewportListeners = new Set<() => void>();

/** Call `listener` after each camera frame until the returned function is called */
export function onViewportChange(listener: () => void): () => void {
  viewportListeners.add(listener);
  return () => viewportListeners.delete(listener);
}

function onZoom(event: D3ZoomEvent<SVGSVGElement, unknown>): void {
  const { k, x, y } = event.transform;

  const isScaleChanged = viewport.scale !== k;
  const isPositionChanged = viewport.x !== x || viewport.y !== y;
  if (!isScaleChanged && !isPositionChanged) return;
  isViewChanged = true;

  if (isScaleChanged && resolvePerformancePreset(options.app.performance) === "speed") {
    document.body.classList.add("map-speed-zoom");
  }
  setViewportTransform(k, x, y);

  pendingScaleChange = pendingScaleChange || isScaleChanged;
  pendingPositionChange = pendingPositionChange || isPositionChanged;
  if (frameId !== null) return;

  frameId = requestAnimationFrame(() => {
    frameId = null;
    handleZoomPerFrame();
  });
}

/** Per-frame view tracking. Keep this cheap */
function handleZoomPerFrame(): void {
  const didScaleChange = pendingScaleChange;
  const didPositionChange = pendingPositionChange;
  pendingScaleChange = false;
  pendingPositionChange = false;
  if (!didScaleChange && !didPositionChange) return;

  ensureEl<SVGGElement>("viewbox").setAttribute(
    "transform",
    `translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`
  );
  updateFeatureMaskBounds();

  if (didScaleChange) {
    Layers.draw("scaleBar");
    applyControlsScale();
    if (options.app.performance.viewportRedraw === "continuous") applyZoomSizes();
  }

  if (didPositionChange) Layers.draw("coordinates");

  for (const listener of viewportListeners) listener();
  redrawTracedImage();
  if (options.app.performance.viewportRedraw === "continuous") ViewportLayers.schedule();
}

/** Rewrite map content once zoom gesture settles */
function handleZoomEnd(): void {
  if (!isViewChanged) return;
  isViewChanged = false;

  if (frameId !== null) {
    cancelAnimationFrame(frameId);
    frameId = null;
    handleZoomPerFrame();
  }

  // Reveal the final label set in the same frame, after viewport reconciliation.
  try {
    invokeActiveZooming();
  } finally {
    document.body.classList.remove("map-speed-zoom");
  }
}

/** Mirror the map transform onto the heightmap tracing canvas */
export function redrawTracedImage(): void {
  if (options.app.mode !== "heightmap") return;
  const canvas = findEl<HTMLCanvasElement>("canvas");
  if (!canvas || canvas.style.opacity === "0") return;
  const image = findEl<HTMLCanvasElement>("imageToConvert");
  const context = image && canvas.getContext("2d");
  if (!context) return;

  context.clearRect(0, 0, canvas.width, canvas.height);
  context.setTransform(viewport.scale, 0, 0, viewport.scale, viewport.x, viewport.y);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
}

/** The zoomed layers' sizes follow the zoom; per frame or once it settles, as the viewport redraw does */
function applyZoomSizes(): void {
  for (const layer of ZOOMED_LAYERS) {
    Layers.get(layer)
      .find()
      ?.setAttribute("font-size", `${zoomFontSize(layer, viewport.scale)}px`);
  }
}

const FEATURE_MASKS = "mask#land, mask#water";

/** Firefox drops oversized masks at high zoom (ocean turns white): bound them to the visible viewport */
export function updateFeatureMaskBounds(): void {
  if (!IS_FIREFOX) return;
  const { x, y, width, height, scale } = viewport;
  const attrs = {
    maskUnits: "userSpaceOnUse",
    x: String((-x - 1) / scale),
    y: String((-y - 1) / scale),
    width: String((width + 2) / scale),
    height: String((height + 2) / scale)
  };
  for (const mask of document.querySelector("#map")?.querySelectorAll(FEATURE_MASKS) ?? []) {
    for (const [name, value] of Object.entries(attrs)) mask.setAttribute(name, value);
  }
}

/** Save and export clones get the complete masks back */
export function restoreFeatureMaskBounds(root: ParentNode): void {
  if (!IS_FIREFOX) return;
  for (const mask of root.querySelectorAll(FEATURE_MASKS)) {
    for (const name of ["maskUnits", "x", "y", "width", "height"]) mask.removeAttribute(name);
  }
}

const CONTROL_CONTAINERS = '[data-layer="rulers"], [data-layer="debug"], #regimentBase, #rotationControl';
let controlsRule: CSSStyleRule | null = null;

/** Handles keep screen size: `--px` is a screen pixel in map units; a rule restyles only them */
function applyControlsScale(): void {
  if (!controlsRule) {
    const sheet = document.head.appendChild(document.createElement("style")).sheet!;
    controlsRule = sheet.cssRules[sheet.insertRule(`${CONTROL_CONTAINERS} {}`)] as CSSStyleRule;
  }
  controlsRule.style.setProperty("--px", `${1 / viewport.scale}px`);
}

export function invokeActiveZooming(): void {
  updateFeatureMaskBounds();
  applyZoomSizes();
  ViewportLayers.renderNow();

  if (!options.app.mode && options.app.performance.stateHalos) {
    const statesHalo = select(Layers.get("states").find(document, "statesHalo"));
    const desired = styles.states.groups.statesHalo.attrs["stroke-width"] ?? 0;
    const haloSize = rn(desired / viewport.scale ** 0.8, 2);
    statesHalo.attr("stroke-width", haloSize).style("display", haloSize > 0.1 ? "block" : "none");
  }
}

/** Zoom to a specific point, centred where the extents allow */
export function zoomTo(x: number, y: number, z = 8, duration = 2000): void {
  const [min, max] = zoomBehavior.scaleExtent();
  const k = Math.min(Math.max(z, min), max);
  const transform = constrainTransform(
    zoomIdentity.translate(x * -k + viewport.width / 2, y * -k + viewport.height / 2).scale(k)
  );
  const selection = select<SVGSVGElement, unknown>("#map");

  if (duration) selection.transition().duration(duration).call(zoomBehavior.transform, transform);
  else zoomBehavior.transform(selection, transform);
}

/** Pull a transform inside the scale and translate extents: d3 does this for gestures, not for `transform` */
function constrainTransform(transform: ReturnType<typeof zoomIdentity.scale>) {
  return zoomBehavior.constrain()(
    transform,
    [
      [0, 0],
      [viewport.width, viewport.height]
    ],
    zoomBehavior.translateExtent()
  );
}

/** d3 plans a fly-over between two views that dips below the cover scale; keep every frame inside the extents */
function constrainedFlight(a: ZoomView, b: ZoomView) {
  const flight = interpolateZoom(a, b);
  const constrained = (t: number) => constrainView(flight(t));
  constrained.duration = flight.duration;
  return constrained;
}

/** A view is the map point under the viewport centre and the viewport's longer side in map units */
function constrainView([cx, cy, span]: ZoomView): ZoomView {
  const { width, height } = viewport;
  const side = Math.max(width, height);
  const [min, max] = zoomBehavior.scaleExtent();
  const k = Math.min(Math.max(side / span, min), max);
  const { x, y } = constrainTransform(zoomIdentity.translate(width / 2 - cx * k, height / 2 - cy * k).scale(k));
  return [(width / 2 - x) / k, (height / 2 - y) / k, side / k];
}

/** Reset zoom to the initial view: the map origin at the smallest scale the extents allow */
export function resetZoom(duration = 1000): void {
  const [min] = zoomBehavior.scaleExtent();
  const transform = zoomIdentity.scale(min);
  const selection = select<SVGSVGElement, unknown>("#map");

  if (duration) selection.transition().duration(duration).call(zoomBehavior.transform, transform);
  else zoomBehavior.transform(selection, transform); // no transition: the caller redraws right after
}

export function panMap(x: number, y: number): void {
  zoomBehavior.translateBy(select<SVGSVGElement, unknown>("#map"), x, y);
}

export function setMapZoom(value: number): void {
  zoomBehavior.scaleTo(select<SVGSVGElement, unknown>("#map"), value);
}

export function changeMapZoom(factor: number): void {
  zoomBehavior.scaleBy(select<SVGSVGElement, unknown>("#map"), factor);
}

export function setZoomExtent(min: number, max: number): void {
  zoomBehavior.scaleExtent([min, max]);
}

/**
 * Pull the current view back inside the extents. d3 applies them to gestures only, so a scale or a
 * translate that a new viewport or a new map has put out of bounds stays there until asked
 */
export function constrainZoom(): void {
  const node = findEl<SVGSVGElement>("map");
  if (!node || !("__zoom" in node)) return; // no zoom behavior on the element yet
  zoomBehavior.scaleTo(select<SVGSVGElement, unknown>(node), zoomTransform(node).k);
}

export function setTranslateExtent(x0: number, y0: number, x1: number, y1: number): void {
  zoomBehavior.translateExtent([
    [x0, y0],
    [x1, y1]
  ]);
}
