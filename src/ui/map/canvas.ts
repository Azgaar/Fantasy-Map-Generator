import { select } from "d3";
import { Options } from "@/model/options/options-model";
import { FeatureMasks } from "@/renderers/feature-masks";
import { getFrameCover } from "@/renderers/layers/frame/draw-frame";
import { Layers } from "@/renderers/layers/layers";
import { fitLegendBox } from "@/renderers/layers/legend/draw-legend";
import { viewport } from "@/renderers/viewport/viewport";
import { ViewportLayers } from "@/renderers/viewport/viewport-renderer";
import { Camera } from "@/ui/map/camera";
import { findEl } from "@/utils/node-utils";

/** Resize everything that covers the whole map to the graph extent */
export function applyGraphSize(): void {
  const { width, height } = options.map.graph;

  const cover = (group: SVGGElement | null) =>
    select(group).selectAll("rect").attr("x", 0).attr("y", 0).attr("width", width).attr("height", height);

  cover(Layers.get("landmass").find());
  cover(Layers.get("fogging").find());
  select("#deftemp").select("mask#fog > rect").attr("width", width).attr("height", height);
  select("#deftemp").selectAll("mask#water > rect, mask#sea > rect").attr("width", width).attr("height", height);
}

/**
 * The zoom floor is the scale at which the map covers the viewport inside the frame, derived from them:
 * a map larger than the window zooms out until it fits, a smaller one in until it covers. It is
 * also what the panel shows, so the control never claims a limit the canvas does not enforce.
 * Rounded up, so the rounding itself cannot leave a hairline of canvas at the edge
 */
export function applyZoomExtent(): void {
  const { width, height } = options.map.graph;
  viewport.inset = getFrameCover();
  const [across, down] = [viewport.width - viewport.inset * 2, viewport.height - viewport.inset * 2];
  const cover = Math.ceil(Math.max(across / width, down / height) * 1000) / 1000;

  Options.set(o => (o.app.zoomExtent.min = cover));
  const input = findEl<HTMLInputElement>("zoomExtentMin");
  if (input) input.value = String(cover);

  Camera.setScaleExtent(cover, options.app.zoomExtent.max);
  Camera.constrain(); // d3 applies a new extent to gestures only; the current view has to be pulled in
}

/** Refit the map when its frame comes, goes or changes its depth; a map shown whole stays whole */
export function fitToFrame(): void {
  if (viewport.inset === getFrameCover()) return;
  const isWhole = viewport.scale <= options.app.zoomExtent.min;
  applyZoomExtent();
  if (isWhole) Camera.reset(0);
}

/** Set the map window on screen and re-fit everything drawn in screen space */
export function setViewport(width: number, height: number): void {
  viewport.resize(width, height);
  select("#map").style("width", `${width}px`).style("height", `${height}px`);

  Camera.setTranslateExtent(0, 0, options.map.graph.width, options.map.graph.height);
  applyZoomExtent();
  FeatureMasks.fit();

  const showViewport = (id: string, value: number) => {
    const input = findEl<HTMLInputElement>(id);
    if (input) input.value = String(value);
  };
  showViewport("viewportWidth", viewport.width);
  showViewport("viewportHeight", viewport.height);

  Layers.setCamera(viewport); // a canvas takes the size of the window
  Layers.draw("scaleBar", "frame");
  fitLegendBox();
  ViewportLayers.schedule(); // a larger window shows more of the map
}

/**
 * The viewport a map opens at, and the one a window resize settles on: the size the user set if
 * they set one, otherwise the whole browser window. The extent does not bound it - a map smaller
 * than the window is scaled up to cover it, never letterboxed
 */
export function fitMapToScreen(): void {
  const kept = options.app.viewport;
  const wanted = kept ?? { width: window.innerWidth, height: window.innerHeight };

  // a hidden or headless tab reports no size, which would collapse the viewport
  const width = wanted.width > 0 ? wanted.width : options.map.graph.width;
  const height = wanted.height > 0 ? wanted.height : options.map.graph.height;
  setViewport(width, height);
}

/** Show the map as its data is, after an operation that resized or undrew it failed and was rolled back */
export function redrawMap(): void {
  Options.save(); // the rolled-back options replace the ones the operation stored
  applyGraphSize();
  fitMapToScreen();
  Camera.reset(0);
  Layers.drawAll();
}
