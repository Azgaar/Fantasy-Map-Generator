// Global layers registry: owns the layers list, their order and the stack of their elements
import { Icons } from "@/model/icons";
import { drawBiomes } from "@/renderers/layers/draw-biomes";
import { drawBorders } from "@/renderers/layers/draw-borders";
import { drawCells } from "@/renderers/layers/draw-cells";
import { drawCoastline } from "@/renderers/layers/draw-coastline";
import { drawCoordinates } from "@/renderers/layers/draw-coordinates";
import { drawCultures } from "@/renderers/layers/draw-cultures";
import { drawEmblems, removeEmblems } from "@/renderers/layers/draw-emblems";
import { drawFlow, removeFlow } from "@/renderers/layers/draw-flows";
import { drawGoods, removeGoods } from "@/renderers/layers/draw-goods";
import { drawGrid } from "@/renderers/layers/draw-grid";
import { drawIce } from "@/renderers/layers/draw-ice";
import { drawJourneys } from "@/renderers/layers/draw-journeys";
import { drawKoppen, removeKoppen } from "@/renderers/layers/draw-koppen";
import { drawLakes } from "@/renderers/layers/draw-lakes";
import { drawLandmass } from "@/renderers/layers/draw-landmass";
import { drawMarkets, removeMarkets } from "@/renderers/layers/draw-markets";
import { drawMeasurers } from "@/renderers/layers/draw-measurers";
import { drawMilitary } from "@/renderers/layers/draw-military";
import { drawPopulation } from "@/renderers/layers/draw-population";
import { drawPrecipitation } from "@/renderers/layers/draw-precipitation";
import { drawProvinces } from "@/renderers/layers/draw-provinces";
import { drawReligions } from "@/renderers/layers/draw-religions";
import { drawRivers, removeRivers } from "@/renderers/layers/draw-rivers";
import { drawRoutes, removeRoutes } from "@/renderers/layers/draw-routes";
import { drawScaleBar, removeScaleBar } from "@/renderers/layers/draw-scalebar";
import { drawStates } from "@/renderers/layers/draw-states";
import { drawTemperature } from "@/renderers/layers/draw-temperature";
import { drawTexture } from "@/renderers/layers/draw-texture";
import { drawVignette } from "@/renderers/layers/draw-vignette";
import { drawZones } from "@/renderers/layers/draw-zones";
import { drawFrame, fitInFrame, removeFrame } from "@/renderers/layers/frame/draw-frame";
import { drawHeightmap } from "@/renderers/layers/heightmap/draw-heightmap";
import { BurgIcons } from "@/renderers/layers/icons/burg-icons";
import { MarkerIcons } from "@/renderers/layers/icons/marker-icons";
import { ReliefIcons } from "@/renderers/layers/icons/relief-icons";
import { INDEXES_ATTRS } from "@/renderers/layers/indexes";
import { MapLabels } from "@/renderers/layers/labels/map-labels";
import { redrawLegend } from "@/renderers/layers/legend/draw-legend";
import { OceanCanvas } from "@/renderers/layers/ocean/ocean-canvas";
import { TradeAnimation } from "@/renderers/layers/trade/trade-animation";
import { drawFogging } from "@/renderers/overlays/fogging";
import type { Point } from "@/types/global";
import { log } from "@/utils/logger";
import { createEl, ensureEl, findEl } from "@/utils/node-utils";
import { Layer } from "./layer";
import { LegendBoxes } from "./legend/legend-boxes";

export interface LayersState {
  order: string[];
  active: string[];
}

export class LayersRegistry<Id extends string = string> {
  private active = new Set<Id>();
  private listeners = new Set<() => void>();
  private readonly defaultOrder: Id[]; // the registration order

  constructor(private layers: Layer<Id>[]) {
    for (const layer of layers) if (layer.params.permanent) this.active.add(layer.id);
    this.defaultOrder = layers.map(layer => layer.id);
  }

  /** create missing layer elements, stack them in registration order and apply the current state */
  init(): void {
    for (const layer of this.layers) {
      ensureEl(layer.parent).append(layer.mount());
      this.setVisible(layer, this.active.has(layer.id));
    }
  }

  /** put the camera on every layer that follows it */
  setCamera({ x, y, scale }: { x: number; y: number; scale: number }): void {
    const transform = `translate(${x} ${y}) scale(${scale})`;
    for (const layer of this.layers) {
      if (layer.parent !== "viewbox") continue;
      layer.find()?.parentElement?.setAttribute("transform", transform);
      if (this.active.has(layer.id)) layer.canvas?.paint();
    }
  }

  /** let the browser hit what the canvas layers show at a map point; false when it can already */
  standIn(place: Point | string): boolean {
    const canvases = this.layers.filter(layer => this.active.has(layer.id)).flatMap(({ canvas }) => canvas ?? []);
    return canvases.map(canvas => canvas.standIn?.(place)).some(Boolean);
  }

  /** the element of a map object; one that is drawn on a canvas gets a stand-in */
  findElement(id: string): Element | null {
    if (!findEl(id)) this.standIn(id);
    return findEl(id);
  }

  /** a copy of the map as one svg: the shared defs, the layers that are on and one camera over the ones that follow it */
  toSvg({ x, y, scale, width, height }: { x: number; y: number; scale: number; width: number; height: number }) {
    const svg = createEl<SVGSVGElement>("svg", "fantasyMap", { width: String(width), height: String(height) });
    svg.setAttribute("version", "1.1");
    svg.setAttributeNS("http://www.w3.org/2000/xmlns/", "xmlns:xlink", "http://www.w3.org/1999/xlink");
    svg.dataset.layer = "map";
    if (styles.map.attrs.filter) svg.setAttribute("filter", styles.map.attrs.filter);

    const viewbox = createEl("g", "viewbox", { transform: `translate(${x} ${y}) scale(${scale})` });
    const shapeRendering = ensureEl("viewbox").style.shapeRendering;
    if (shapeRendering) viewbox.setAttribute("shape-rendering", shapeRendering);

    svg.append(ensureEl("mapDefs").querySelector("defs")!.cloneNode(true), viewbox);
    for (const layer of this.layers) {
      if (!this.active.has(layer.id)) continue;
      const drawn = layer.find()?.parentElement?.children ?? [layer.createGroup()]; // an editor may draw next to the group
      for (const group of drawn) (layer.parent === "viewbox" ? viewbox : svg).append(group.cloneNode(true));
    }
    return svg;
  }

  get all(): readonly Layer<Id>[] {
    return this.layers;
  }

  has(id: string): id is Id {
    return this.layers.some(layer => layer.id === id);
  }

  get(id: Id): Layer<Id> {
    const layer = this.layers.find(layer => layer.id === id);
    if (!layer) throw new Error(`Layer ${id} is not registered`);
    return layer;
  }

  isOn(id: Id): boolean {
    return this.active.has(id);
  }

  /** turn on the layers that are off and draw them */
  show(...ids: Id[]): void {
    const inactiveLayers = ids.filter(id => !this.active.has(id));
    if (!inactiveLayers.length) return;

    this.change(inactiveLayers, true);
    this.draw(...inactiveLayers);
    this.emit();
  }

  /** turn off the layers that are on; a permanent layer has no off state and is ignored */
  hide(...ids: Id[]): void {
    const activeLayers = ids.filter(id => this.active.has(id) && !this.get(id).params.permanent);
    if (!activeLayers.length) return;

    this.change(activeLayers, false);
    this.emit();
  }

  toggle(id: Id): void {
    this.active.has(id) ? this.hide(id) : this.show(id);
  }

  /* Turn on the listed layers and turn off every other user-controlled one */
  set(ids: readonly string[]): void {
    const known = this.layers.filter(layer => ids.includes(layer.id)).map(layer => layer.id);
    const drawn = known.filter(id => !this.active.has(id));
    const hidden = this.layers
      .filter(layer => !layer.params.permanent && !known.includes(layer.id) && this.active.has(layer.id))
      .map(layer => layer.id);

    this.change(hidden, false);
    this.change(drawn, true);
    this.draw(...drawn);
    this.emit();
  }

  /** draw the listed layers that are ON, always in layer order */
  draw(...ids: Id[]): void {
    for (const layer of this.layers) {
      if (!layer.params.draw || !ids.includes(layer.id) || !this.active.has(layer.id)) continue;
      const start = performance.now();
      layer.params.draw(layer);
      performance.measure(layer.id, { start, detail: "Layers" });
    }
  }

  /** load the icons of the layers that are ON, for a full draw not to outrun them */
  async loadIcons(): Promise<void> {
    const layers = this.layers.filter(layer => this.active.has(layer.id));
    await Icons.loadAll(layers.flatMap(layer => layer.params.icons?.() ?? []));
  }

  drawAll(): void {
    log.group("Layers Rendering");
    log.time("Layers Rendering");
    const start = performance.now();

    try {
      this.draw(...this.layers.map(layer => layer.id));
    } finally {
      // a throwing renderer must not leave the group open: every later render would nest inside it
      log.timeEnd("Layers Rendering");
      performance.measure("Layers Rendering", { start });
      log.groupEnd();
    }
  }

  eraseAll(): void {
    for (const layer of this.layers) {
      if (layer.parent !== "viewbox") continue;
      if (layer.params.erase) layer.params.erase(layer);
      else this.eraseContent(layer);
    }
  }

  move(id: Id, before?: Id): void {
    if (before === id) return; // cannot be moved before itself
    const layer = this.get(id);
    const target = before ? this.get(before) : undefined;
    this.layers.splice(this.layers.indexOf(layer), 1);

    const isSibling = (other: Layer<Id>) => other.parent === layer.parent;
    const index = target && isSibling(target) ? this.layers.indexOf(target) : this.layers.findLastIndex(isSibling) + 1;
    this.layers.splice(index, 0, layer);

    this.init();
    this.emit();
  }

  /** put every layer back in registration order, keeping which ones are on */
  resetOrder(): void {
    this.restore({ order: this.defaultOrder, active: this.state.active });
  }

  get state(): LayersState {
    return {
      order: this.layers.map(layer => layer.id),
      active: this.layers.filter(layer => this.active.has(layer.id) && !layer.params.permanent).map(layer => layer.id)
    };
  }

  /** apply stored state; nothing is drawn or erased, the caller draws */
  restore({ order, active }: LayersState): void {
    const ranks = new Map<string, number>();
    let previous = -1;
    for (const layer of this.layers) {
      const index = order.indexOf(layer.id);
      previous = index === -1 ? previous + 1e-3 : index;
      ranks.set(layer.id, previous);
    }

    this.layers.sort((a, b) => ranks.get(a.id)! - ranks.get(b.id)!);
    this.active = new Set(
      this.layers.filter(layer => layer.params.permanent || active.includes(layer.id)).map(layer => layer.id)
    );
    this.init();
    this.emit();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  /** flip the state and the visibility of the given layers, in layer order */
  private change(ids: readonly Id[], on: boolean): void {
    for (const layer of this.layers) {
      if (!ids.includes(layer.id)) continue;

      on ? this.active.add(layer.id) : this.active.delete(layer.id);
      this.setVisible(layer, on);

      if (on) continue;
      if (layer.params.erase) layer.params.erase(layer);
      else if (!layer.params.keepContent) this.eraseContent(layer);
    }
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }

  /** default teardown: drop the content, keeping the declared skeleton */
  private eraseContent(layer: Layer<Id>): void {
    const group = layer.find();
    if (!group) return; // an incomplete map has no content to clear for this layer
    const declared = layer.children.map(child => child.id);
    for (const child of Array.from(group.children)) {
      if (declared.includes(child.id)) child.replaceChildren();
      else child.remove();
    }
  }

  private setVisible(layer: Layer<Id>, visible: boolean): void {
    layer.mount().style.display = visible ? "" : "none";
  }
}

// this order is the z-order, the init order and the draw order
const mapLayers = [
  new Layer({
    id: "ocean",
    parent: "viewbox",
    permanent: true,
    canvas: OceanCanvas,
    draw: layer => OceanCanvas.draw(layer),
    erase: () => OceanCanvas.clear()
  }),
  new Layer({ id: "landmass", parent: "viewbox", permanent: true, keepContent: true, draw: drawLandmass }),
  new Layer({ id: "texture", parent: "viewbox", draw: drawTexture }),
  new Layer({
    id: "heightmap",
    parent: "viewbox",
    children: ["oceanHeights", "landHeights"].map(id => ({ id, tag: "g" })),
    draw: layer => {
      drawHeightmap(layer);
      LegendBoxes.refreshAltitude();
    }
  }),
  new Layer({
    id: "lakes",
    parent: "viewbox",
    keepContent: true,
    draw: drawLakes
  }),
  new Layer({
    id: "koppen",
    parent: "viewbox",
    draw: layer => {
      drawKoppen(layer);
      LegendBoxes.refreshKoppen();
    },
    erase: removeKoppen
  }),
  new Layer({ id: "biomes", parent: "viewbox", draw: drawBiomes }),
  new Layer({
    id: "cells",
    parent: "viewbox",
    children: [{ id: "cellIndexes", tag: "g", attrs: INDEXES_ATTRS }],
    draw: drawCells
  }),
  new Layer({
    id: "grid",
    parent: "viewbox",
    children: [{ id: "gridIndexes", tag: "g", attrs: INDEXES_ATTRS }],
    draw: drawGrid
  }),
  new Layer({ id: "coordinates", parent: "viewbox", draw: drawCoordinates }),
  new Layer({
    id: "compass",
    parent: "viewbox",
    children: [{ id: "compassRose", tag: "use", attrs: { href: "#defs-compass-rose" } }]
  }),
  new Layer({ id: "rivers", parent: "viewbox", draw: drawRivers, erase: removeRivers }),
  new Layer({
    id: ReliefIcons.id,
    parent: "viewbox",
    icons: () => ReliefIcons.getIconSets(),
    canvas: ReliefIcons,
    draw: layer => void ReliefIcons.draw(layer),
    erase: () => ReliefIcons.clear()
  }),
  new Layer({ id: "religions", parent: "viewbox", draw: drawReligions }),
  new Layer({ id: "cultures", parent: "viewbox", draw: drawCultures }),
  new Layer({
    id: "states",
    parent: "viewbox",
    children: ["statesBody", "statesHalo"].map(id => ({ id, tag: "g" })),
    draw: drawStates
  }),
  new Layer({ id: "provinces", parent: "viewbox", draw: drawProvinces }),
  new Layer({ id: "zones", parent: "viewbox", draw: drawZones }),
  new Layer({
    id: "borders",
    parent: "viewbox",
    children: ["stateBorders", "provinceBorders"].map(id => ({ id, tag: "g" })),
    draw: drawBorders
  }),
  new Layer({
    id: "routes",
    parent: "viewbox",
    draw: drawRoutes,
    erase: removeRoutes
  }),
  new Layer({
    id: "coastline",
    parent: "viewbox",
    children: ["sea_island", "lake_island"].map(id => ({ id, tag: "g" })),
    permanent: true,
    keepContent: true,
    draw: drawCoastline
  }),
  new Layer({ id: "ice", parent: "viewbox", draw: drawIce }),
  new Layer({
    id: "goods",
    parent: "viewbox",
    children: ["goodsCells", "goodsTraffic", "goodsBurgs", "goodsIcons"].map(id => ({ id, tag: "g" })),
    icons: () => ["goods"],
    draw: drawGoods,
    erase: removeGoods
  }),
  new Layer({
    id: "markets",
    parent: "viewbox",
    draw: drawMarkets,
    erase: removeMarkets
  }),
  new Layer({
    id: "trade",
    parent: "viewbox",
    keepContent: true,
    draw: () => TradeAnimation.start(),
    erase: () => TradeAnimation.stop()
  }),
  new Layer({ id: "temperature", parent: "viewbox", draw: drawTemperature }),
  new Layer({ id: "precipitation", parent: "viewbox", draw: drawPrecipitation }),
  new Layer({
    id: "winds",
    parent: "viewbox",
    attrs: { fill: "none", "pointer-events": "none", "stroke-linecap": "round", "stroke-linejoin": "round" },
    draw: drawFlow,
    erase: removeFlow
  }),
  new Layer({
    id: "currents",
    parent: "viewbox",
    attrs: { fill: "none", "pointer-events": "none", "stroke-linecap": "round", "stroke-linejoin": "round" },
    draw: drawFlow,
    erase: removeFlow
  }),
  new Layer({
    id: "population",
    parent: "viewbox",
    children: ["rural", "urban", "populationCells"].map(id => ({ id, tag: "g" })),
    draw: drawPopulation
  }),
  new Layer({
    id: "emblems",
    parent: "viewbox",
    children: ["burgEmblems", "provinceEmblems", "stateEmblems"].map(id => ({ id, tag: "g" })),
    draw: drawEmblems,
    erase: removeEmblems
  }),
  new Layer({
    id: BurgIcons.id,
    parent: "viewbox",
    icons: () => BurgIcons.getIconSets(),
    canvas: BurgIcons,
    draw: layer => void BurgIcons.draw(layer),
    erase: () => BurgIcons.clear()
  }),
  new Layer({
    id: "labels",
    parent: "viewbox",
    canvas: MapLabels,
    draw: layer => MapLabels.draw(layer),
    erase: () => MapLabels.clear()
  }),
  new Layer({ id: "military", parent: "viewbox", draw: drawMilitary }),
  new Layer({ id: "fogging", parent: "viewbox", attrs: { mask: "url(#fog)" }, permanent: true, draw: drawFogging }),
  new Layer({
    id: MarkerIcons.id,
    parent: "viewbox",
    icons: () => MarkerIcons.getIconSets(),
    canvas: MarkerIcons,
    draw: layer => void MarkerIcons.draw(layer),
    erase: () => MarkerIcons.clear()
  }),
  new Layer({ id: "journeys", parent: "viewbox", draw: drawJourneys }),
  new Layer({ id: "rulers", parent: "viewbox", draw: drawMeasurers }),
  new Layer({ id: "controls", parent: "viewbox", permanent: true, keepContent: true }),
  new Layer({
    id: "scaleBar",
    parent: "map",
    children: [{ id: "scaleBarBack", tag: "rect", attrs: { "data-group": "back" } }],
    draw: () => drawScaleBar(),
    erase: removeScaleBar
  }),
  new Layer({
    id: "vignette",
    parent: "map",
    attrs: { mask: "url(#vignette-mask)" },
    keepContent: true,
    draw: drawVignette
  }),
  new Layer({
    id: "frame",
    parent: "map",
    children: ["paper", "trim", "band", "scale", "outer", "inner", "corners", "title"].map(group => ({
      id: `frame${group[0].toUpperCase()}${group.slice(1)}`,
      tag: "g",
      attrs: { "data-group": group, ...(group === "title" && { "pointer-events": "all", cursor: "pointer" }) }
    })),
    draw: layer => {
      drawFrame(layer);
      fitInFrame();
    },
    erase: layer => {
      removeFrame(layer);
      fitInFrame();
    }
  }),
  new Layer({ id: "legend", parent: "map", permanent: true, keepContent: true, draw: redrawLegend })
];

export type LayerId = (typeof mapLayers)[number]["id"];
export const Layers = new LayersRegistry(mapLayers);
