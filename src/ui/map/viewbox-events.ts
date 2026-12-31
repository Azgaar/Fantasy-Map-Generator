// Default interaction on the map canvas: pan/zoom, click-to-edit, the context menu and hover tooltips
import { drag, select } from "d3";
import { Controllers } from "@/controllers";
import type { LabelType } from "@/model/annotations/labels-generator";
import { Layers } from "@/renderers/layers/layers";
import { dragLegendBox, legendBoxFromEvent } from "@/renderers/layers/legend/draw-legend";
import { LegendBoxes } from "@/renderers/layers/legend/legend-boxes";
import { TradeMarkers } from "@/renderers/layers/trade/trade-markers";
import { StatusLine } from "@/ui/status-line";
import { debounce } from "@/utils/common-utils";
import { sentences, t } from "@/utils/i18n";
import { findEl } from "@/utils/node-utils";
import { Camera } from "./camera";
import { fitToFrame } from "./canvas";
import { getMapTarget } from "./map-pointer";
import { handleMouseMove } from "./map-tooltip";

const onMouseMove = debounce(handleMouseMove, 100);

export function applyDefaultViewboxEvents(): void {
  Camera.attach();
  window.addEventListener("map:framed", fitToFrame);

  select<SVGGElement, unknown>("#viewbox")
    .style("cursor", "default")
    .on(".drag", null)
    .on("click", onClick)
    .on("contextmenu", onContextMenu)
    .on("touchmove mousemove", onMouseMove);

  select(Layers.get("legend").getEl())
    .on("pointerover", () =>
      StatusLine.readout(sentences(t("Drag to change the position"), t("Click to hide the legend box")))
    )
    .on("pointerout", () => StatusLine.readout(""))
    .on("click", hideLegendBox)
    .call(drag<SVGGElement, unknown>().on("start", dragLegendBox));

  select(Layers.get("scaleBar").find())
    .on("pointerover", () => StatusLine.readout(t("Units Editor")))
    .on("pointerout", () => StatusLine.readout(""))
    .on("click", () => Controllers.UnitsEditor.open());

  select(Layers.get("frame").getChild("title"))
    .on("pointerover", () => StatusLine.readout(t("Frame")))
    .on("pointerout", () => StatusLine.readout(""))
    .on("click", () => Controllers.StyleEditor.open("frame"));
}

/** A click on a legend box hides that box alone */
function hideLegendBox(event: MouseEvent): void {
  const name = legendBoxFromEvent(event)?.dataset.legend;
  if (name) LegendBoxes.hide(name);
}

// layer id, or a declared child group's name -> editor to open. The click target is resolved by walking up its ancestors
type Opener = (target: SVGElement, parent: SVGElement) => void;

const PARENT_EDITORS: Record<string, Opener> = {
  ice: target => Controllers.IceEditor.open(target),
  relief: target => Controllers.ReliefEditor.open(target),
  goodsCells: () => Controllers.GoodsEditor.open(),
  goodsTraffic: () => Controllers.GoodsEditor.open()
};

const GRAND_EDITORS: Record<string, Opener> = {
  emblems: target => Controllers.EmblemsEditor.open(undefined, undefined, undefined, target),
  routes: target => Controllers.RouteEditor.open(target.id),
  rivers: target => Controllers.RiverEditor.open(target.id),
  journeys: (_target, parent) => Controllers.JourneyEditor.open(Number(parent.id.replace("journey", ""))),
  markers: target => Controllers.MarkersEditor.open(undefined, target),
  rulers: () => Controllers.MeasurersEditor.open(),
  goodsIcons: () => Controllers.GoodsEditor.open(),
  goodsBurgs: (_target, parent) => Controllers.BurgEconomyOverview.open(Number(parent.dataset.id)),
  lakes: target => Controllers.LakesEditor.open(target),
  trade: (_target, parent) => {
    const deal = TradeMarkers.getDeal(parent.id);
    if (deal) Controllers.TradeDetails.open(deal);
  },
  markets: (target, parent) => {
    if (target.classList.contains("pin")) Controllers.MarketOverview.open(Number(parent.dataset.id));
  }
};

const GREAT_EDITORS: Record<string, Opener> = {
  burgIcons: target => Controllers.BurgEditor.open(Number(target.dataset.id)),
  markers: target => Controllers.MarkersEditor.open(undefined, target),
  rulers: () => Controllers.MeasurersEditor.open()
};

/** A layer group's id, or the name of a child group the layer declares; user-named groups have no key */
function groupKey(element: SVGElement): string {
  if (element.dataset.layer) return element.dataset.layer;
  const layer = element.parentElement?.dataset.layer;
  const name = element.dataset.group;
  const isDeclared = layer && Layers.has(layer) && Layers.get(layer).children.some(child => child.id === name);
  return isDeclared && name ? name : "";
}

/** Open the editor for a map element, as a click on it does; false when it has none */
export function openEditor(element: Element): boolean {
  const target = element as SVGElement;
  const parent = target.parentElement as SVGElement | null;
  const grand = parent?.parentElement as SVGElement | null;
  const great = grand?.parentElement as SVGElement | null;
  const ancestor = great?.parentElement as SVGElement | null;
  if (!parent || !grand || !great || !ancestor) return false;

  const label = target.closest<SVGTextElement>("[data-layer=labels] text[data-label-type]");
  if (label) {
    const id = Number(label.dataset.id);
    const type = label.dataset.labelType as LabelType;
    // a burg's or a state's label opens its editor; a second click, the label's
    const isEditorOpen = findEl(`${type}Editor`)?.dataset.entity === `${type}:${id}`;
    if (type === "burg" && !isEditorOpen) Controllers.BurgEditor.open(id);
    else if (type === "state" && !isEditorOpen) Controllers.StateEditor.open(id);
    else Controllers.LabelsEditor.open(type, id);
    return true;
  }

  const regiment = target.closest("[data-layer=military] > g > g");
  if (regiment) {
    Controllers.RegimentEditor.open(`#${regiment.id}`);
    return true;
  }

  const open = PARENT_EDITORS[groupKey(parent)] || GRAND_EDITORS[groupKey(grand)] || GREAT_EDITORS[groupKey(great)];
  open?.(target, parent);
  return Boolean(open);
}

function onClick(event: MouseEvent): void {
  const target = getMapTarget(event);
  if (target && !options.map.viewOnly) openEditor(target);
}

/** Right-click on the map belongs to the context menu; Shift+right-click keeps the browser's own */
function onContextMenu(event: MouseEvent): void {
  if (event.shiftKey || options.app.mode || options.map.viewOnly) return;
  event.preventDefault();
  Controllers.ContextMenu.open(event);
}
