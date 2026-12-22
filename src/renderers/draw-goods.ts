import { Goods } from "@/model/economy/goods-generator";
import { Output } from "@/model/economy/output";
import { Production } from "@/model/economy/production-generator";
import { Pack } from "@/model/graph/pack-generator";
import { Icons } from "@/model/icons";
import type { Burg } from "@/model/political/burgs-generator";
import { buildTraffic, clearTraffic, renderTraffic } from "@/renderers/draw-trade-traffic";
import type { Layer } from "@/renderers/layer";
import { Layers } from "@/renderers/layers";
import { viewport } from "@/renderers/viewport/viewport";
import {
  type Box,
  boundsIntersect,
  ViewportLayers,
  type ViewportRenderContext
} from "@/renderers/viewport/viewport-renderer";
import type { PackedGraph } from "@/types/packed-graph";
import { onViewportChange } from "@/ui/map/zoom";
import { log } from "@/utils/logger";
import { getPercentile, normalize, rn } from "@/utils/number-utils";
import { getBoundingBox } from "@/utils/path-utils";

const layer = ViewportLayers.register({ id: "goods", render: reconcileGoods });
let cellProduction: CellProduction[] = [];
let resourceIcons: ResourceIcon[] = [];
const DETAIL_ZOOM = 4.5;
const DETAIL_HYSTERESIS = 0.25;
let detailed = false;
let liveIcons: SVGGElement | null = null;
let liveCells: SVGGElement | null = null;
let detailBounds: Box | undefined;
let stopTracking: (() => void) | undefined;
let burgCircles: BurgCircle[] = [];
let sourcePack: PackedGraph | null = null;
let shownGoods = new Set<number>();
let trafficShown: Set<number> | null = null; // the goods the traffic was built for, built only once drawn

const ICON_FRAME = 100; // every goods icon is drawn in a 0 0 100 100 frame
const OVERVIEW_SATURATION = 0.95; // percentile from which cells get the darkest color and burgs the biggest circle
const PIE_GOODS = 5; // a burg pie shows its most valuable goods, the rest in one sector
const MIN_SECTOR = 0.04; // a sector thinner than this (about 14°) is a sliver: such goods join the rest, drawn this wide
const OTHER_FILL = "#9e9e9e";
const LINEWORK = 0.4; // icon lines are this share of the circle outline

/** A goods icon's `<use>` lines, width carried into the frame, to match the marker's drawing */
export function goodIconLines(): string {
  const { attrs, options } = styles.goods.groups.goodsIcons;
  const width = ((attrs["stroke-width"] ?? 1) * LINEWORK * ICON_FRAME) / options.size;
  return ` stroke="${attrs.stroke ?? "none"}" stroke-width="${rn(width, 2)}"`;
}

/** A good's icon on its circle, filling any svg: the interface draws a good as the map does */
export function goodBadge({ color, icon }: { color: string; icon: string }): string {
  return `<circle cx="50%" cy="50%" r="42%" fill="${color}" stroke="${Goods.getStroke(color)}"/><use href="${Icons.href(icon)}" x="10%" y="10%" width="80%" height="80%"${goodIconLines()}/>`;
}

/** a producing cell: the polygon points are re-read per frame, only the visible ones */
interface CellProduction extends Box {
  cellId: number;
  opacity: number; // relative output value; the group style dims it further
  colors: string[];
}

interface ResourceIcon {
  cellId: number;
  x: number;
  y: number;
  goodId: number;
  color: string;
  stroke: string;
  icon: string;
}

/** a burg's output of the shown goods: a pie by value, its area grows with the total */
interface BurgCircle {
  burgId: number;
  x: number;
  y: number;
  share: number; // of the saturation percentile's output value, at most 1
  sectors: PieSector[];
}

interface PieSector {
  goods: number[]; // one good, or the rest of the burg's goods
  color: string;
  share: number; // of the burg's output value
}

export async function drawGoods(): Promise<void> {
  if (!Icons.areSettled(["goods"])) await Icons.load("goods"); // settled icons draw at once, within the caller's log group

  log.time("drawGoods");
  buildScene();
  layer.render();
  log.timeEnd("drawGoods");
}

/** Selected goods in detail, or with none selected an overview of every good by output value */
function buildScene(): void {
  detailBounds = undefined;
  const selected = new Set(options.map.goods.filter(good => good.visible).map(good => good.i));
  const shown = selected.size ? selected : new Set(options.map.goods.map(good => good.i));
  if (selected.size) buildCellProduction(selected);
  else buildCellOverview();
  buildResourceIcons(shown);
  buildBurgCircles(shown);
  shownGoods = shown;
  trafficShown = null;
  sourcePack = pack;
}

/** Layer teardown: drop the cached scene and the drawn content */
export function removeGoods(layer: Layer): void {
  stopTracking?.();
  stopTracking = undefined;
  liveIcons = liveCells = null;
  detailed = false;
  sourcePack = null;
  cellProduction = [];
  resourceIcons = [];
  burgCircles = [];
  trafficShown = null;
  clearTraffic();

  for (const child of Array.from(layer.getEl().children)) child.replaceChildren();
}

function reconcileGoods({ root, bounds }: ViewportRenderContext): void {
  if (!Layers.isOn("goods")) return;
  if (sourcePack !== pack) detailed = false;
  if (sourcePack !== pack || root !== document) buildScene();

  const { goodsCells, goodsTraffic, goodsIcons, goodsBurgs } = styles.goods.groups;
  const child = (id: string) => Layers.get("goods").find(root, id);
  const cells = child("goodsCells");

  if (goodsTraffic.options.render && trafficShown !== shownGoods) {
    buildTraffic(shownGoods); // the slowest part, so only once drawn
    trafficShown = shownGoods;
  }
  const traffic = child("goodsTraffic");
  if (traffic) {
    traffic.setAttribute("fill", "none");
    traffic.innerHTML = goodsTraffic.options.render ? renderTraffic(bounds) : "";
  }

  const icons = child("goodsIcons");
  if (root !== document) {
    // Exports retain full detail independent of the interactive camera.
    if (cells) cells.innerHTML = goodsCells.options.render ? renderCellProduction(bounds) : "";
    if (icons) {
      icons.removeAttribute("data-dots");
      icons.innerHTML = goodsIcons.options.render ? renderResourceIcons(bounds) : "";
    }
  } else {
    if (liveIcons !== icons || liveCells !== cells) detailBounds = undefined;
    liveIcons = icons;
    liveCells = cells;
    stopTracking ??= onViewportChange(updateGoodsDetail);
    updateGoodsDetail();
  }

  const burgs = child("goodsBurgs");
  if (burgs) burgs.innerHTML = goodsBurgs.options.render ? renderBurgCircles(bounds) : "";
}

function buildCellProduction(displayedGoods: Set<number>): void {
  cellProduction = [];
  if (!displayedGoods.size) return;

  // First pass: accumulate total production per cell to find the global max
  const cellTotals = new Map<number, { produced: Map<number, number>; total: number }>();
  const rural = Output.getRural();
  let maxTotal = 0;
  for (const cellId of pack.cells.i) {
    let total = 0;
    const filteredProduced = Object.entries(rural[cellId]).reduce((map, [goodId, amount]) => {
      if (displayedGoods.has(+goodId)) {
        map.set(+goodId, amount);
        total += amount;
      }
      return map;
    }, new Map<number, number>());
    if (!total) continue;

    cellTotals.set(cellId, { produced: filteredProduced, total });
    if (total > maxTotal) maxTotal = total;
  }
  if (maxTotal === 0) return;

  // Second pass: colors with opacity normalized against the global max, plus the box to cull on
  for (const [cellId, { produced, total }] of cellTotals) {
    const colors: string[] = [];
    for (const [goodId, amount] of produced) {
      if (amount <= 0) continue;
      const good = Goods.get(goodId);
      if (good) colors.push(good.color);
    }
    if (!colors.length) continue;

    const opacity = rn(0.1 + 0.9 * normalize(total, 0, maxTotal), 2);
    cellProduction.push({ cellId, colors, opacity, ...getPolygonBox(cellId) });
  }
}

/** A high percentile: a few outliers would leave the rest pale and small against the maximum */
function getSaturation(values: number[]): number {
  return getPercentile(values, OVERVIEW_SATURATION) || 1;
}

/** Every producing cell in its most valuable good's color, opacity by its output value */
function buildCellOverview(): void {
  cellProduction = [];
  const rural = Output.getRural();
  const cells: [number, number, string][] = [];
  for (const cellId of pack.cells.i) {
    let value = 0;
    let top: { color: string; value: number } | null = null;
    for (const [goodId, units] of Object.entries(rural[cellId])) {
      const good = Goods.get(+goodId);
      const goodValue = good ? units * good.value : 0;
      if (!good || goodValue <= 0) continue;
      value += goodValue;
      if (!top || goodValue > top.value) top = { color: good.color, value: goodValue };
    }
    if (top) cells.push([cellId, value, top.color]);
  }

  const saturation = getSaturation(cells.map(([, value]) => value));
  for (const [cellId, value, color] of cells) {
    const opacity = rn(0.1 + 0.9 * Math.min(1, value / saturation), 2);
    cellProduction.push({ cellId, colors: [color], opacity, ...getPolygonBox(cellId) });
  }
}

/** Every burg producing the shown goods as a pie of them, sized by its output value */
function buildBurgCircles(shown: Set<number>): void {
  const values: [Burg, number, PieSector[]][] = [];
  for (const burg of pack.burgs) {
    if (!burg.i || burg.removed || !burg.production) continue;
    // output in money: units at the goods' base prices
    const goods = Object.entries(Production.getBurgProduction(burg))
      .flatMap(([goodId, units]) => {
        const good = shown.has(+goodId) ? Goods.get(+goodId) : undefined;
        const value = good ? units * good.value : 0;
        return good && value > 0 ? [{ good, value }] : [];
      })
      .sort((a, b) => b.value - a.value);
    const value = goods.reduce((total, good) => total + good.value, 0);
    if (!value) continue;

    const own = goods.slice(0, PIE_GOODS).filter(({ value: goodValue }) => goodValue / value >= MIN_SECTOR);
    const rest = goods.slice(own.length);
    const restShare = rest.reduce((total, good) => total + good.value, 0) / value;
    const restDrawn = rest.length ? Math.max(restShare, MIN_SECTOR) : 0;
    const scale = (1 - restDrawn) / (1 - restShare); // the others give up what a widened rest takes
    const sectors: PieSector[] = own.map(({ good, value: goodValue }) => ({
      goods: [good.i],
      color: good.color,
      share: (goodValue / value) * scale
    }));
    if (rest.length) sectors.push({ goods: rest.map(({ good }) => good.i), color: OTHER_FILL, share: restDrawn });
    values.push([burg, value, sectors]);
  }
  const saturation = getSaturation(values.map(([, value]) => value));
  burgCircles = values.map(([burg, value, sectors]) => ({
    burgId: burg.i!,
    x: burg.x,
    y: burg.y,
    share: Math.min(1, value / saturation),
    sectors
  }));
}

/** Deposit cells, an icon at each cell's center, or at its burg's, in the middle of its pie */
function buildResourceIcons(shown: Set<number>): void {
  resourceIcons = [];
  if (!pack.cells.good) return;

  for (const cellId of pack.cells.i) {
    const goodId = pack.cells.good[cellId];
    if (!goodId || !shown.has(goodId)) continue;
    const good = Goods.get(goodId);
    if (!good) continue;

    const burg = pack.burgs[pack.cells.burg?.[cellId] || 0];
    const [x, y] = burg?.i && !burg.removed ? [burg.x, burg.y] : pack.cells.p[cellId];
    resourceIcons.push({
      cellId,
      x,
      y,
      goodId,
      color: good.color,
      stroke: Goods.getStroke(good.color),
      icon: good.icon
    });
  }
}

function renderCellProduction(bounds: Box): string {
  const markup: string[] = [];

  for (const cell of cellProduction) {
    if (!boundsIntersect(cell, bounds)) continue;
    const points = Pack.getPolygon(cell.cellId).join(" ");
    for (const color of cell.colors) {
      markup.push(`<polygon points="${points}" fill="${color}" fill-opacity="${cell.opacity}"/>`);
    }
  }

  return markup.join("");
}

function updateGoodsDetail(): void {
  const { x, y, width, height, scale } = viewport;
  // A single decision for both groups, with a dead band when reversing zoom.
  const next = scale >= (detailed ? DETAIL_ZOOM - DETAIL_HYSTERESIS : DETAIL_ZOOM);
  const left = -x / scale;
  const top = -y / scale;
  const right = (width - x) / scale;
  const bottom = (height - y) / scale;
  if (
    detailBounds &&
    next === detailed &&
    (!next ||
      (left >= detailBounds.x0 &&
        top >= detailBounds.y0 &&
        right <= detailBounds.x1 &&
        bottom <= detailBounds.y1 &&
        detailBounds.x1 - detailBounds.x0 <= (3 * width) / scale))
  )
    return;

  // Refresh synchronously in the camera frame, before the next paint.
  const pad = 200 / scale;
  detailBounds = {
    x0: left - pad,
    y0: top - pad,
    x1: right + pad,
    y1: bottom + pad
  };
  detailed = next;
  const { goodsIcons, goodsCells } = styles.goods.groups;
  if (liveIcons) {
    liveIcons.toggleAttribute("data-dots", !detailed);
    liveIcons.innerHTML = goodsIcons.options.render ? renderResourceIcons(detailed ? detailBounds : undefined) : "";
  }
  if (liveCells) {
    liveCells.innerHTML = detailed && goodsCells.options.render ? renderCellProduction(detailBounds) : "";
  }
}

function renderResourceIcons(bounds?: Box): string {
  const { circle: drawCircle, size: iconSize } = styles.goods.groups.goodsIcons.options;
  const half = iconSize / 2;
  const lines = goodIconLines();
  const markup: string[] = [];

  for (const { cellId, x, y, goodId, color, stroke, icon } of resourceIcons) {
    if (bounds && !boundsIntersect({ x0: x - half, y0: y - half, x1: x + half, y1: y + half }, bounds)) continue;
    markup.push(
      `<g data-i="${goodId}" data-cell="${cellId}">${
        !bounds || drawCircle ? `<circle cx="${x}" cy="${y}" r="${half}" fill="${color}" stroke="${stroke}" />` : ""
      }${bounds ? `<use href="${Icons.href(icon)}" x="${rn(x - half, 2)}" y="${rn(y - half, 2)}" width="${iconSize}" height="${iconSize}"${lines}/>` : ""}</g>`
    );
  }

  return markup.join("");
}

function renderBurgCircles(bounds: Box): string {
  // the area grows with the output, the biggest circle's radius 1.5 times the size setting
  const maxRadius = styles.goods.groups.goodsBurgs.options.size * 1.5;
  const markup: string[] = [];
  for (const { burgId, x, y, share, sectors } of burgCircles) {
    const r = Math.max(0.3, maxRadius * Math.sqrt(share));
    if (!boundsIntersect({ x0: x - r, y0: y - r, x1: x + r, y1: y + r }, bounds)) continue;
    markup.push(`<g data-id="${burgId}">${renderPie(x, y, r, sectors)}</g>`);
  }
  return markup.join("");
}

/** Sectors clockwise from the top, the most valuable first */
function renderPie(x: number, y: number, r: number, sectors: PieSector[]): string {
  if (sectors.length === 1) {
    const [{ goods, color }] = sectors;
    return `<circle data-goods="${goods}" cx="${rn(x, 1)}" cy="${rn(y, 1)}" r="${rn(r, 2)}" fill="${color}"/>`;
  }

  const point = (angle: number) => `${rn(x + r * Math.sin(angle), 2)},${rn(y - r * Math.cos(angle), 2)}`;
  let start = 0;
  return sectors
    .map(({ goods, color, share }) => {
      const end = start + share * 2 * Math.PI;
      const large = end - start > Math.PI ? 1 : 0;
      const path = `M${rn(x, 2)},${rn(y, 2)}L${point(start)}A${rn(r, 2)},${rn(r, 2)} 0 ${large} 1 ${point(end)}Z`;
      start = end;
      return `<path data-goods="${goods}" d="${path}" fill="${color}"/>`;
    })
    .join("");
}

function getPolygonBox(cellId: number): Box {
  return getBoundingBox(Pack.getPolygon(cellId));
}
