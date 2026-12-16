import { select } from "d3";
import { FEATURE_SUBTYPE_LABELS } from "@/data/id-labels";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { Output } from "@/model/economy/output";
import { Production } from "@/model/economy/production-generator";
import { TradeTraffic } from "@/model/economy/trade-traffic";
import { Grid } from "@/model/graph/grid-generator";
import { Pack } from "@/model/graph/pack-generator";
import { MapEntities } from "@/model/map-entities";
import { Koppen } from "@/model/physical/climate/koppen";
import { Development } from "@/model/society/development-generator";
import { Dates } from "@/model/story/dates";
import { Notes } from "@/model/story/notes";
import { convertTemperature, getCellPopulation, getFriendlyHeight, getFriendlyPrecipitation } from "@/model/units";
import { ClimateDisplay } from "@/renderers/climate-display";
import { goodBadge } from "@/renderers/draw-goods";
import { Layers } from "@/renderers/layers";
import { isDevelopmentOverlayShown } from "@/renderers/overlays/development-overlay";
import type { Good } from "@/types/economy";
import type { Point } from "@/types/global";
import { developmentTip } from "@/ui/development-view";
import { getDataTip } from "@/ui/hover-tooltip";
import { highlightEmblemElement } from "@/ui/map/highlight";
import { resolveTarget } from "@/ui/map/map-targets";
import { StatusLine } from "@/ui/status-line";
import { sentences, t } from "@/utils/i18n";
import { addStyle, findEl, getPointer } from "@/utils/node-utils";
import { rn, si } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";

// the hovered entity's notes, top right
addStyle(
  "notes",
  /* css */ `
  #notes {
    display: none;
    position: fixed;
    width: 28vw;
    right: 1vw;
    top: 1vw;
    font-size: 1.2em;
    border: 1px solid #5e4fa2;
    background: rgba(255, 250, 228, 0.7);
    box-shadow: 2px 2px 5px -3px #3a2804;
  }

  @media screen and (max-width: 600px) {
    #notes {
      width: 50vw;
    }
  }

  #notesHeader {
    font-weight: bold;
    font-size: 1.3em;
    padding: 16px 0 4px 12px;
    border-bottom: 1px solid #5e4fa2;
  }

  #notesBody {
    padding: 14px 12px;
    max-height: 80vh;
    overflow: auto;
  }

  #notesBody > iframe {
    user-select: none;
  }

  #notesBody p {
    margin: 4px;
  }
`
);

/**
 * Get the composed path of a node (including shadow DOM and window)
 * @param {Node | Window} node - The starting node or window
 * @returns {Array<Node>} - The composed path as an array
 */
const getComposedPath = (node: Node | Window): Array<Node | Window> => {
  const { parentNode, host, defaultView } = node as Partial<Pick<Node, "parentNode"> & ShadowRoot & Document>;
  const parent = parentNode || host || defaultView;
  return parent ? [node, ...getComposedPath(parent)] : [node];
};

export function handleMouseMove(event: MouseEvent | TouchEvent): void {
  const node = event.currentTarget as SVGElement | null;
  if (!node || !pack.cells?.p) return;

  const point = getPointer(event, node);
  const cellId = Pack.findCell(point[0], point[1]);
  if (cellId === undefined) return;

  showNotes(event);

  const gridCellId = Grid.findCell(point[0], point[1]);
  showMapTooltip(point, event, cellId, gridCellId);
}

let currentNoteId: string | null = null; // currently displayed note, to not rerender too often

/** Show the note box for the hovered element, if it has a note */
export function showNotes(event: Event): void {
  if (findEl("notesEditor")) return;

  const ref = resolveTarget(event.target instanceof Element ? event.target : null);
  const id = ref && MapEntities.key(ref);
  const note = ref && Notes.get(ref);

  if (ref && note) {
    if (currentNoteId === id) return;
    currentNoteId = id ?? null;

    const notesEl = findEl("notes");
    if (notesEl) notesEl.style.display = "block";
    const header = findEl("notesHeader");
    if (header) header.textContent = MapEntities.getName(ref);
    const body = findEl("notesBody");
    if (body) body.innerHTML = note;
    return;
  }

  if (options.app.notesPinned || findEl("markerEditor") || (event as MouseEvent).shiftKey) return;

  const notesEl = findEl("notes");
  if (notesEl) notesEl.style.display = "none";
  const header = findEl("notesHeader");
  if (header) header.innerHTML = "";
  const body = findEl("notesBody");
  if (body) body.innerHTML = "";
  currentNoteId = null;
}

function getPopulationTip(cellId: number): string {
  const [rural, urban] = getCellPopulation(cellId, pack);
  return t("Cell population: {{total}}; Rural: {{rural}}; Urban: {{urban}}", {
    total: si(rural + urban),
    rural: si(rural),
    urban: si(urban)
  });
}

/** Describe the hovered map element in the status line, else the active layer's value in the cell */
export function showMapTooltip(point: Point, event: Event, cellId: number, gridCellId: number): void {
  const target = event.target as SVGElement;
  const path = (event.composedPath ? event.composedPath() : getComposedPath(target)) as HTMLElement[];
  const isOnMap = Boolean(path[path.length - 8]);
  const group = path[path.length - 7]?.dataset?.layer ?? ""; // the hovered layer
  const tip =
    getDataTip(target) ||
    (isOnMap ? (getElementTip({ group, target, event, path, cellId }) ?? getCellTip(point, cellId, gridCellId)) : "");
  StatusLine.readout(tip || "");
}

/** Add what a click on the element does; on a view-only map clicks open nothing, and an empty tip shows the layer's */
function withHint(text?: string, hint = t("Click to edit")): string | undefined {
  if (options.map.viewOnly) return text || undefined;
  return text ? sentences(text, hint) : hint;
}

interface TipContext {
  group: string;
  target: SVGElement;
  event: Event;
  path: HTMLElement[];
  cellId: number;
}

/**
 * Get the tooltip for the hovered element.
 * Returns undefined if the element is not interactive, so the layer tip is shown instead
 */
function getElementTip({ group, target, event, path, cellId }: TipContext): string | undefined {
  const parent = target.parentNode as SVGElement;
  const burgElement = target.closest<SVGElement>("[data-label-type='burg'][data-id], [data-layer=burgIcons] [data-id]");
  if (burgElement) {
    const burgId = Number(burgElement.dataset.id);
    const burg = pack.burgs[burgId];
    if (!burg) return withHint();
    const population = si(
      (burg.population || 0) * options.map.units.population.scale * options.map.units.population.urbanization.rate
    );
    const values = { burg: burg.name, group: burg.group, population };
    const name = burg.port ? t("{{burg}} {{group}} port", values) : t("{{burg}} {{group}}", values);
    return withHint(sentences(name, `${t("Population")}: ${population}`));
  }

  const labelElement = target.closest<SVGElement>("[data-layer=labels] [data-label-type]");
  if (labelElement) return withHint(escapeHtml(getLabelText(labelElement)));

  if (group === "military")
    return withHint(escapeHtml(target.closest<SVGElement>("[data-layer=military] > g > g")?.dataset.name ?? ""));

  if (group === "emblems" && target.tagName === "use") return getEmblemTip(target, parent, event);

  if (group === "rivers") {
    const ref = resolveTarget(target);
    return withHint(escapeHtml(ref ? MapEntities.getName(ref) : ""));
  }

  if (group === "routes") {
    const ref = resolveTarget(target);
    if (ref && MapEntities.get(ref)) {
      const name = MapEntities.getName(ref);
      return withHint(name ? escapeHtml(name) : undefined);
    }
    return undefined;
  }

  if (group === "relief" || group === "ice") return withHint();

  if (group === "markers")
    return withHint(undefined, t("Click to edit the Marker. Hold Shift to not close the assosiated note"));

  if (group === "rulers")
    return findEl("measurersEditor") ? t("Drag the measurer or its points to edit") : t("Measurers Editor");

  // markets and goods swallow the tip even when there is nothing to say, layer values are not shown below them
  if (group === "markets") return getMarketTip(target) ?? "";

  if (group === "goods") return getGoodsTip(target, cellId) ?? "";

  if (group === "lakes" && pack.cells.h[cellId] < 20) {
    const lake = pack.features[Number(target.dataset.f)];
    const name = lake?.name ? [escapeHtml(lake.name)] : [];
    const subtype = lake?.subtype || "lake";
    return withHint(sentences(...name, FEATURE_SUBTYPE_LABELS[subtype] ?? subtype));
  }

  if (group === "zones") {
    const zoneId = Number(path[path.length - 8].dataset.id);
    const zone = pack.zones.find(zone => zone.i === zoneId);
    return zone?.name;
  }

  if (group === "journeys") {
    const match = target.id?.match(/^segment(\d+)_(\d+)$/);
    if (match) {
      const journey = pack.journeys?.find(j => j.i === +match[1]);
      const segment = journey?.segments?.find(s => s.i === +match[2]);
      if (journey && segment) {
        const name = escapeHtml(`${journey.name}: ${segment.name}`);
        return withHint(segment.note ? sentences(name, `“${escapeHtml(segment.note)}”`) : name);
      }
    }
    return withHint();
  }

  return undefined;
}

/** Get the full label text, joining lines of multi-line labels rendered as tspans */
function getLabelText(labelElement: SVGElement): string {
  const tspans = labelElement.querySelectorAll("tspan");
  const text = tspans.length
    ? Array.from(tspans, tspan => tspan.textContent ?? "").join(" ")
    : (labelElement.textContent ?? "");
  return text.replaceAll("|", " ").trim();
}

function getEmblemTip(target: SVGElement, parent: SVGElement, event: Event): string | undefined {
  const [elements, type] =
    parent.dataset.group === "burgEmblems"
      ? ([pack.burgs, "burg"] as const)
      : parent.dataset.group === "provinceEmblems"
        ? ([pack.provinces, "province"] as const)
        : ([pack.states, "state"] as const);

  const element = elements[Number(target.dataset.i)];
  if ((event as MouseEvent).shiftKey) highlightEmblemElement(type, element);

  select(target).raise();
  select(parent).raise();

  const name = "fullName" in element ? element.fullName || element.name : element.name;
  const emblem =
    type === "burg"
      ? t("{{name}} burg emblem", { name })
      : type === "province"
        ? t("{{name}} province emblem", { name })
        : t("{{name}} state emblem", { name });
  return withHint(sentences(emblem, t("Hold Shift to show associated area or place")));
}

function getMarketTip(target: SVGElement): string | undefined {
  const marketEl = target.closest<SVGElement>("[data-id]");
  if (!marketEl) return undefined;

  const market = Markets.get(Number(marketEl.dataset.id));
  if (!market) return undefined;

  return withHint(t("{{burg}} market", { burg: Markets.getName(market) }), t("Click to view"));
}

/** The displayed goods as badged amounts, the most valuable first, as the overview colors cells */
function listGoods(produced: Iterable<[number | string, number]>, format = (_good: Good, units: number) => `${units}`) {
  return [...produced]
    .flatMap(([goodId, units]) => {
      const good = Goods.get(+goodId);
      return good && units > 0 && Goods.isDisplayed(good) ? [{ good, units, worth: units * good.value }] : [];
    })
    .sort((a, b) => b.worth - a.worth)
    .map(({ good, units, worth }) => ({
      good,
      worth,
      badge: badgeOf(good, format(good, units))
    }));
}

function badgeOf(good: Good, text: string): string {
  return `<svg width="1.2em" height="1.2em" style="vertical-align: middle; margin: 0 0.1em 0 0.3em">${goodBadge(good)}</svg>${text}`;
}

/** The displayed goods the line's link at the cell carries a day, the most valuable first */
function getTrafficTip(target: SVGElement, cellId: number): string | undefined {
  const cells = target.dataset.cells?.split(",").map(Number) ?? [];
  const at = Math.min(Math.max(0, cells.indexOf(cellId)), cells.length - 2);
  const link = cells.length > 1 ? TradeTraffic.get(cells[at], cells[at + 1]) : undefined;
  if (!link) return undefined;

  const MAX_LISTED = 5;
  const carried = listGoods(link.goods, (good, units) => {
    const amount = rn(units, units < 10 ? 1 : 0);
    return !good.unit ? `${amount}` : amount === 1 ? `${amount} ${good.unit}` : `${amount} ${good.unit}s`;
  });
  const goods = carried.slice(0, MAX_LISTED).map(({ badge }) => badge);
  if (carried.length > MAX_LISTED) goods.push("…");
  const list = goods.join(" ");
  return link.water
    ? t("By water a day: {{- goods}}", { goods: list })
    : t("By land a day: {{- goods}}", { goods: list });
}

function getGoodsTip(target: SVGElement, cellId: number): string | undefined {
  if (target.closest("[data-layer=goods] > [data-group=goodsTraffic]")) return getTrafficTip(target, cellId);

  const icon = target.closest<SVGElement>("[data-layer=goods] > [data-group=goodsIcons] [data-i]");
  if (icon) {
    const good = Goods.get(Number(icon.dataset.i));
    if (!good) return undefined;
    const depositCell = Number(icon.dataset.cell);
    const units = Output.ofCell(depositCell)[good.i] || 0;
    const production = t("Deposit production: {{- production}}", { production: badgeOf(good, `${units}`) });
    const level = Development.ofCell(depositCell);
    if (units || !good.development || level >= good.development) return production;
    return sentences(
      production,
      t("Needs development {{required}}, here {{level}}", { required: good.development, level })
    );
  }

  if (target.closest("[data-layer=goods] > [data-group=goodsCells]")) {
    const production = listGoods(Object.entries(Output.ofCell(cellId)))
      .map(({ badge }) => badge)
      .join(" ");
    return t("Cell rural production: {{- production}}", { production });
  }

  if (target.closest("[data-layer=goods] > [data-group=goodsBurgs]")) {
    const burgEl = target.closest<SVGElement>("[data-id]");
    const burg = burgEl && pack.burgs[Number(burgEl.dataset.id)];
    if (!burg || burg.removed) return undefined;

    select(burgEl).raise();
    // a pie sector: only its goods, each with its share of the burg's output value
    const sector = target.closest<SVGElement>("[data-goods]")?.dataset.goods?.split(",").map(Number);
    const produced = listGoods(Object.entries(Production.getBurgProduction(burg)));
    const total = produced.reduce((sum, { worth }) => sum + worth, 0) || 1;
    const production = produced
      .filter(({ good }) => !sector || sector.includes(good.i))
      .map(({ badge, worth }) => {
        const percent = (worth / total) * 100;
        return `${badge} (${percent < 1 ? "<1" : rn(percent)}%)`;
      })
      .join(" ");
    return withHint(
      t("{{burg}} urban production: {{- production}}", { burg: burg.name, production }),
      t("Click to view")
    );
  }

  return undefined;
}

/** ", July" after the name of a value that the climate layers show for a month */
function inMonth(): string {
  const month = ClimateDisplay.getMonth();
  return month ? `, ${Dates.monthName(month)}` : "";
}

/** The wind, what its shading marks and the sea current at the point while their layers are on, then the value of the data layer under them */
function getCellTip(point: Point, cellId: number, gridCellId: number): string {
  const [x, y] = point;
  const isLand = pack.cells.h[cellId] >= 20;
  const tips = [
    Layers.isOn("winds") && `${t("Wind")}${inMonth()}: ${ClimateDisplay.getWind(x, y)}`,
    Layers.isOn("winds") && styles.winds.options.shading && ClimateDisplay.getWindZones(x, y, cellId).join(", "),
    Layers.isOn("currents") && !isLand && ClimateDisplay.getCurrent(x, y),
    getLayerTip(point, cellId, gridCellId, isLand)
  ].filter(tip => !!tip) as string[];
  return tips.length ? sentences(...tips) : "";
}

/** The value of the active data layer in the hovered cell */
function getLayerTip(point: Point, cellId: number, gridCellId: number, isLand: boolean): string | undefined {
  const { cells } = pack;
  if (Layers.isOn("precipitation") && isLand) {
    if (!ClimateDisplay.getMonth()) {
      return t("Annual Precipitation: {{value}}", { value: getFriendlyPrecipitation(cellId, pack, grid) });
    }
    return `${t("Precipitation")}${inMonth()}: ${rn((ClimateDisplay.getCell(gridCellId).prec * 100) / 12)} mm`;
  }
  if (Layers.isOn("population")) return getPopulationTip(cellId);
  if (Layers.isOn("temperature")) {
    return `${t("Temperature")}${inMonth()}: ${convertTemperature(ClimateDisplay.getCell(gridCellId).temp)}`;
  }
  if (isDevelopmentOverlayShown() && cells.development?.[cellId]) {
    return developmentTip(cells.development[cellId]);
  }
  if (Layers.isOn("biomes") && cells.biome[cellId]) {
    if (ClimateDisplay.isKoppenShown()) return `${t("Climate")}: ${Koppen.getLabel(Koppen.getClass(cellId))}`;
    const biomeId = cells.biome[cellId];
    return `${t("Biome")}: ${escapeHtml(options.map.biomes.list[biomeId].name)}`;
  }
  if (Layers.isOn("religions") && cells.religion[cellId]) {
    const religionId = cells.religion[cellId];
    const religion = pack.religions[religionId];
    const name = religion.name;
    if (religion.type === "Cult") return `${t("Cult")}: ${escapeHtml(name)}`;
    if (religion.type === "Heresy") return `${t("Heresy")}: ${escapeHtml(name)}`;
    if (religion.type === "Folk") return `${t("Folk religion")}: ${escapeHtml(name)}`;
    return `${t("Organized religion")}: ${escapeHtml(name)}`;
  }
  if (cells.state[cellId] && (Layers.isOn("provinces") || Layers.isOn("states"))) {
    const stateId = cells.state[cellId];
    const provinceId = cells.province[cellId];
    const province = provinceId ? `${pack.provinces[provinceId].fullName}, ` : "";
    return province + pack.states[stateId].fullName;
  }
  if (Layers.isOn("cultures") && cells.culture[cellId]) {
    const cultureId = cells.culture[cellId];
    const culture = pack.cultures[cultureId];
    const ancestry = culture?.ancestry?.trim();
    const name = ancestry ? `${culture.name} (${ancestry})` : culture?.name || "";
    return `${t("Culture")}: ${escapeHtml(name)}`;
  }
  if (Layers.isOn("cells")) return `${t("Cell")}: ${cellId} (${t("Grid")}: ${gridCellId})`;
  if (Layers.isOn("heightmap")) return `${t("Height")}: ${getFriendlyHeight(point, pack, grid)}`;
}
