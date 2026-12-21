// The Cell Info panel: everything known about the cell under the cursor
import { select } from "d3";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { Output } from "@/model/economy/output";
import { Production } from "@/model/economy/production-generator";
import { Grid } from "@/model/graph/grid-generator";
import { Pack } from "@/model/graph/pack-generator";
import type { Point } from "@/model/graph/voronoi";
import type { Feature } from "@/model/physical/features-generator";
import {
  convertTemperature,
  getArea,
  getAreaUnit,
  getCellPopulation,
  getFriendlyPrecipitation,
  getHeight
} from "@/model/units";
import { ClimateDisplay } from "@/renderers/climate-display";
import { Dialog } from "@/ui/dialog/dialog";
import { toast } from "@/ui/toasts";
import { debounce, getLatitude, getLongitude, isCtrlClick } from "@/utils/common-utils";
import { t } from "@/utils/i18n";
import { log } from "@/utils/logger";
import { ensureEl, getPointer } from "@/utils/node-utils";
import { rn, si } from "@/utils/number-utils";

let pinned: Point | null = null;

function open(): void {
  cleanup();
  renderDialog();
  select<SVGGElement, unknown>("#viewbox").on("touchmove.cellInfo mousemove.cellInfo", updateCellInfo);
  ensureEl("viewbox").addEventListener("click", pinOnCtrlClick, true);

  Dialog.open("cellInfo", {
    width: "22em",
    title: t("Cell Details"),
    position: { my: "right top", at: "right-10 top+10", of: "svg" },
    onClose: cleanup
  });
}

function cleanup(): void {
  select<SVGGElement, unknown>("#viewbox").on(".cellInfo", null);
  document.getElementById("viewbox")?.removeEventListener("click", pinOnCtrlClick, true);
  pinned = null;
  Dialog.destroy("cellInfo");
}

function renderDialog(): void {
  const HTML = /* html */ `<div id="cellInfo" class="dialog stable" style="user-select: text">
    <style>
      #cellInfo .pin { display: flex; align-items: center; gap: 0.7em; min-height: 2.4em; margin: 0 0 0.8em; padding-bottom: 0.5em; border-bottom: 1px solid var(--dark-solid); color: #666; font-size: 0.9em; line-height: 1.2 }
      #cellInfo .pin .icon-pin { font-size: 1.3em; opacity: 0.5 }
      #cellInfo.pinned .pin { color: #333; font-weight: bold }
      #cellInfo.pinned .pin .icon-pin { color: var(--header); opacity: 1 }
    </style>
    <p class="pin"><span class="icon-pin"></span><span id="infoPin"></span></p>
    <p><b>${t("Cell")}:</b> <span id="infoCell"></span> <b>X:</b> <span id="infoX"></span> <b>Y:</b> <span id="infoY"></span></p>
    <p><b>${t("Latitude")}:</b> <span id="infoLat"></span></p>
    <p><b>${t("Longitude")}:</b> <span id="infoLon"></span></p>
    <p><b>${t("Geozone")}:</b> <span id="infoGeozone"></span></p>
    <p><b>${t("Area")}:</b> <span id="infoArea">0</span></p>
    <p><b>${t("Type")}:</b> <span id="infoFeature">n/a</span></p>
    <p><b>${t("Precipitation")}:</b> <span id="infoPrec">0</span></p>
    <p><b>${t("River")}:</b> <span id="infoRiver">${t("No")}</span></p>
    <p><b>${t("Population")}:</b> <span id="infoPopulation">0</span></p>
    <p><b>${t("Elevation")}:</b> <span id="infoElevation">0</span></p>
    <p><b>${t("Depth")}:</b> <span id="infoDepth">0</span></p>
    <p><b>${t("Temperature")}:</b> <span id="infoTemp">0</span></p>
    <p><b>${t("Wind")}:</b> <span id="infoWind"></span></p>
    <p><b>${t("Biome")}:</b> <span id="infoBiome">n/a</span></p>
    <p><b>${t("State")}:</b> <span id="infoState">n/a</span></p>
    <p><b>${t("Province")}:</b> <span id="infoProvince">n/a</span></p>
    <p><b>${t("Culture")}:</b> <span id="infoCulture">n/a</span></p>
    <p><b>${t("Religion")}:</b> <span id="infoReligion">n/a</span></p>
    <p><b>${t("Burg")}:</b> <span id="infoBurg">n/a</span></p>
    <p><b>${t("Good")}:</b> <span id="infoGood">n/a</span></p>
    <p><b>${t("Market")}:</b> <span id="infoMarket">n/a</span></p>
    <p><b>${t("Cell Production")}:</b> <span id="infoCellProduction">n/a</span></p>
    <p><b>${t("Burg Production")}:</b> <span id="infoBurgProduction">n/a</span></p>
  </div>`;

  ensureEl("dialogs").insertAdjacentHTML("beforeend", HTML);
  renderPin();
}

/** The line on top: how to pin a point, or that one is pinned */
function renderPin(): void {
  ensureEl("cellInfo").classList.toggle("pinned", Boolean(pinned));
  set(
    "infoPin",
    pinned
      ? t("Pinned. Ctrl/Cmd + click again to release")
      : t("Ctrl/Cmd + click the map to pin a point and copy its X, Y")
  );
}

const updateCellInfo = debounce((event: MouseEvent | TouchEvent): void => {
  const node = event.currentTarget as SVGElement | null;
  if (!node || !pack.cells?.p || pinned) return;

  const point = getPointer(event, node);
  const packCellId = Pack.findCell(...point);
  if (packCellId === undefined) return;

  const gridCellId = Grid.findCell(point[0], point[1]);
  updateFields(point, packCellId, gridCellId);
}, 100);

function updateFields(point: Point, cellId: number, gridCellId: number): void {
  const { cells } = pack;
  set("infoX", rn(point[0], 2));
  set("infoY", rn(point[1], 2));

  // from the exact point, not the rounded X/Y
  const latitude = getLatitude(point[1], options.map.geography.coordinates, options.map.graph.height, 4);
  set("infoLat", toDMS(latitude, "lat"));
  set("infoLon", toDMS(getLongitude(point[0], options.map.geography.coordinates, options.map.graph.width, 4), "lon"));
  set("infoGeozone", getGeozone(latitude));

  const featureId = cells.f[cellId];
  const feature = pack.features[featureId];

  set("infoCell", cellId);
  set("infoArea", cells.area[cellId] ? `${si(getArea(cells.area[cellId]))} ${getAreaUnit()}` : "n/a");
  set("infoElevation", getElevation(feature, cells.h[cellId]));
  set("infoDepth", getDepth(feature, point));
  set("infoTemp", convertTemperature(grid.cells.temp[gridCellId]));
  set("infoWind", ClimateDisplay.getWind(...point, null));
  set("infoPrec", cells.h[cellId] >= 20 ? getFriendlyPrecipitation(cellId, pack, grid) : "n/a");
  set("infoRiver", cells.h[cellId] >= 20 && cells.r[cellId] ? getRiverInfo(cells.r[cellId]) : "no");
  set("infoState", getStateInfo(cellId));
  set("infoProvince", getNamedInfo(pack.provinces, cells.province[cellId], "fullName"));
  set("infoCulture", getCultureInfo(cells.culture[cellId]));
  set("infoReligion", getNamedInfo(pack.religions, cells.religion[cellId], "name"));
  set("infoPopulation", getFriendlyPopulation(cellId));
  set("infoBurg", getNamedInfo(pack.burgs, cells.burg[cellId], "name"));
  set("infoFeature", featureId ? `${feature.subtype || feature.type} (${featureId})` : "n/a");
  set("infoBiome", options.map.biomes[cells.biome[cellId]].name);
  const good = Goods.get(cells.good[cellId]);
  set("infoGood", good ? `${good.name} (${good.i})` : "no");
  set("infoMarket", getMarketInfo(cells.market?.[cellId]));

  set("infoCellProduction", listProduction(Output.ofCell(cellId)));

  const burgId = cells.burg[cellId];
  set("infoBurgProduction", burgId ? listProduction(Production.getBurgProduction(pack.burgs[burgId])) : "n/a");
}

/** "x,y" to the precision markers store, for the clipboard */
export function pointText([x, y]: Point): string {
  return `${rn(x, 2)},${rn(y, 2)}`;
}

/** Ctrl+click pins the panel to a point and copies its "x,y"; another Ctrl+click releases it */
function pinOnCtrlClick(event: MouseEvent): void {
  if (!isCtrlClick(event)) return;
  event.stopPropagation();
  event.preventDefault();
  if (pinned) {
    pinned = null;
    renderPin();
    return;
  }
  const point = getPointer(event, ensureEl("viewbox") as unknown as SVGElement);
  const cellId = Pack.findCell(...point);
  if (cellId === undefined) return;
  pinned = point;
  updateFields(point, cellId, Grid.findCell(point[0], point[1]));
  renderPin();
  navigator.clipboard
    ?.writeText(pointText(point))
    .then(() => toast(t("Copied to clipboard"), "success"))
    .catch(error => log.error("The point could not be copied", error));
}

function set(id: string, value: string | number) {
  ensureEl(id).innerHTML = String(value);
}

export function getCultureInfo(cultureId: number): string {
  if (!cultureId) return "no";
  const culture = pack.cultures[cultureId];
  if (!culture) return "no";
  const ancestry = culture.ancestry?.trim();
  return ancestry ? `${culture.name} (${ancestry}) (${cultureId})` : `${culture.name} (${cultureId})`;
}

function getNamedInfo<T, K extends keyof T>(elements: T[], id: number, key: K): string {
  if (!id) return "no";
  return `${elements[id]?.[key]} (${id})`;
}

function getStateInfo(cellId: number): string {
  const { cells } = pack;
  if (cells.h[cellId] < 20) return "no";
  const stateId = cells.state[cellId];
  return stateId ? `${pack.states[stateId].fullName} (${stateId})` : "neutral lands (0)";
}

function getMarketInfo(marketId: number | undefined): string {
  if (!marketId) return "no";
  const market = Markets.get(marketId);
  const centerBurg = market && pack.burgs[market.centerBurgId];
  return centerBurg ? `${centerBurg.name} market (${marketId})` : `market ${marketId}`;
}

function listProduction(produced: Record<string, number>): string {
  const entries = Object.entries(produced).filter(([, amount]) => amount > 0);
  if (!entries.length) return "none";
  return entries.map(([goodId, amount]) => `${Goods.get(Number(goodId))?.name || goodId}: ${rn(amount, 2)}`).join(", ");
}

// The formatters below have this panel as their only consumer, so they live here rather than in utils

/** Get the climate zone name for a latitude */
export function getGeozone(latitude: number): string {
  if (latitude > 66.5) return t("Arctic");
  if (latitude > 35) return t("Temperate North");
  if (latitude > 23.5) return t("Subtropical North");
  if (latitude > 1) return t("Tropical North");
  if (latitude > -1) return t("Equatorial");
  if (latitude > -23.5) return t("Tropical South");
  if (latitude > -35) return t("Subtropical South");
  if (latitude > -66.5) return t("Temperate South");
  return t("Antarctic");
}

/** Convert a coordinate to degrees-minutes-seconds format */
export function toDMS(coord: number, type: "lat" | "lon"): string {
  const degrees = Math.floor(Math.abs(coord));
  const minutesNotTruncated = (Math.abs(coord) - degrees) * 60;
  const minutes = Math.floor(minutesNotTruncated);
  const seconds = Math.floor((minutesNotTruncated - minutes) * 60);
  const cardinal = type === "lat" ? (coord >= 0 ? "N" : "S") : coord >= 0 ? "E" : "W";
  return `${degrees}°${minutes}′${seconds}″${cardinal}`;
}

/** Get surface elevation of a feature */
function getElevation(feature: Feature, h: number): string {
  if (feature.land) return `${getHeight(h)} (${h})`; // land: usual height
  if (feature.border) return `0 ${options.map.units.height.unit}`; // ocean: 0
  if (feature.type === "lake") return `${getHeight(feature.height)} (${feature.height})`; // lake: set on river generation
  return "n/a";
}

/** Get water depth at a point */
function getDepth(feature: Feature, [x, y]: Point): string {
  if (feature.land) return `0 ${options.map.units.height.unit}`; // land: 0

  const gridH = grid.cells.h[Grid.findCell(x, y)];
  // lake: difference between surface and bottom
  if (feature.type === "lake") return getHeight(gridH === 19 ? feature.height / 2 : gridH, true);

  return getHeight(gridH, true); // ocean: grid height
}

function getRiverInfo(riverId: number): string {
  const river = pack.rivers.find(river => river.i === riverId);
  return river ? `${river.name} ${river.type} (${riverId})` : "n/a";
}

/** Get user-friendly (real-world) population value in a cell */
function getFriendlyPopulation(cellId: number): string {
  const [rural, urban] = getCellPopulation(cellId, pack);
  return `${si(rural + urban)} (${si(rural)} rural, urban ${si(urban)})`;
}

export const CellInfo = { open };
