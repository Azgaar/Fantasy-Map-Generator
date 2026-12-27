// Draws the pages of the atlas: a page is one HTML string with its own styles

import { group, interpolateOrRd, interpolateYlGnBu, lab, least, line, max, rollups, scaleLinear, sum, ticks } from "d3";
import { GOODS_ICON_SET } from "@/data/goods";
import { ATLAS_LABELS, eraName, PROSPERITY_LEVEL_LABELS } from "@/data/id-labels";
import { KOPPEN_CLASSES, KOPPEN_CODES } from "@/data/koppen";
import {
  ATLAS_PARTS,
  Atlas,
  type AtlasFigure,
  type AtlasMap,
  type AtlasPart,
  type AtlasRow,
  type AtlasSign
} from "@/model/atlas";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { PROSPERITY_COLORS, PROSPERITY_LEVELS } from "@/model/economy/prosperity";
import { Icons } from "@/model/icons";
import { MapEntities } from "@/model/map-entities";
import { Koppen } from "@/model/physical/climate/koppen";
import { Coastline } from "@/model/physical/coastline-generator";
import { BurgPreview } from "@/model/political/burg-preview/burg-preview";
import { Development } from "@/model/society/development-generator";
import { Dates } from "@/model/story/dates";
import { convertTemperature, getArea, getAreaUnit, getCellPopulation, getDistance, getHeight } from "@/model/units";
import type { Emblem } from "@/types/emblems";
import type { Region } from "@/types/global";
import { getBase64 } from "@/utils/file-utils";
import { t } from "@/utils/i18n";
import { distanceSquared, minmax, rn, si } from "@/utils/number-utils";
import { getIsolines } from "@/utils/path-utils";
import { capitalize, escapeHtml } from "@/utils/string-utils";
import { Hatches } from "./hatches";
import { goodBadge } from "./layers/draw-goods";
import { getTemperatureColor } from "./layers/draw-temperature";
import { HeightmapColorSchemes } from "./layers/heightmap/heightmap-color-schemes";
import { buildFillPaths } from "./layers/isoline-fills";
import { getEraColor } from "./overlays/development-overlay";
import { frameRegion } from "./region";
import { addDefinitions, loadSvgPicture } from "./svg-picture";

const RESOLUTION = 3; // pixels of a picture per CSS pixel
const MARGIN = 28; // at the sides of a sheet
const COLUMN = 176; // four of them: the last holds the figures, the map takes the others
const PLATE_HEIGHT = 88; // of a small map
const MIN_MAP = 240; // height the main map and the preview keep, the parts that leave less for them are cut
const LONG_NOTE = 330; // letters, a longer one takes two columns
const MAX_NOTE = 1200;
const KEYS = 4;
const ARMS = 9;

const PAPER = "#f8f3e6";
const WATER = "#c5d6db";
const BLANK = "#ebe3d0"; // land with nothing to show

// what is drawn once the layout tells the size of the map
const MAP_SLOT = "<!--map-->";
const LOCATOR_SLOT = "<!--locator-->";

const MIN_SPAN = 50; // map units, the least of the map to show
const BURG_SPAN = 32; // and around a burg

const PREVIEW_WIDTH = 1600; // of the picture of a page
const PREVIEW_TIMEOUT = 20; // seconds

const COIN = "🟡";
const PRICED: AtlasFigure[] = ["output", "bought", "trade"];

const DENSITY_STEPS = 10;
const HEIGHT_STEP = 5;
const ZERO = 100; // keeps a temperature above 0, which is blank
const UNIFORM = 0.97; // share of the land

export interface AtlasPage {
  title: string;
  html: string;
  missing: AtlasPart[]; // chosen, but there is nothing to show or no room
}

/** Pictures of the map and of emblems, as the services make them */
interface Pictures {
  map: (region: Region, scale: number, type: "image/jpeg", hidden?: string) => Promise<string>;
  emblem: (id: string, coa: Emblem, size: number) => Promise<string>;
}

type Emblems = Map<string, string>; // pictures by emblem id
type Preview = { src: string; width: number; height: number; credit: string }; // credit is the site that has drawn it

interface Coloring {
  value: (cell: number) => number; // whole; cells of a value share a color, 0 stays blank
  color: (value: number) => string;
  label: (value: number) => string;
  scale?: true; // the values are steps of a scale, not kinds
  sign?: (value: number) => AtlasSign; // else a square of the color
}

type Theme = Coloring & { id: AtlasMap; areas: [value: number, area: number][] }; // the largest first

class AtlasRendererModule {
  private preview: { link: string; picture: Preview | null } | undefined; // the latest, kept while the user chooses the parts

  /** The main map is drawn as it is styled and layered now, in the room the rest of the page leaves. One page at a time */
  async draw(atlas: Atlas, pictures: Pictures): Promise<AtlasPage> {
    const { type, id, title, burg } = atlas;
    const page = atlas.has("preview") ? await BurgPreview.get(burg!) : null;
    const svg = page?.generator?.getAtlasLink?.(page.frame);
    const link = page?.generator?.noAtlas ? undefined : (svg ?? page?.frame);
    const [preview, emblems] = await Promise.all([
      link ? this.getPreview(link, !!svg).catch(() => null) : null,
      this.drawEmblems(atlas, pictures.emblem),
      Icons.loadAll([GOODS_ICON_SET.id])
    ]);
    const { layout, map, shown } = this.layOut(this.renderPage(atlas, emblems, preview));
    const region = this.getRegion(atlas, map);
    // JPEG, as browsers print any other picture into a PDF uncompressed
    const picture = await pictures.map(region, RESOLUTION, "image/jpeg", this.getHidden(atlas));
    const html = layout
      .replace(MAP_SLOT, () => this.renderMap(atlas, emblems, region, picture))
      .replace(LOCATOR_SLOT, () => this.renderLocation(region))
      .replace(/(\bid="|href="#|url\(#)/g, `$1${type}${id}-`); // a file can hold many pages
    const missing = ["preview" as const, ...ATLAS_PARTS.maps, ...ATLAS_PARTS.figures].filter(
      part => atlas.has(part) && !shown.has(part)
    );
    return { title, html, missing };
  }

  async toImage({ html }: AtlasPage): Promise<Blob> {
    const { width, height } = Atlas.size;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.innerHTML = /* html */ `<foreignObject width="100%" height="100%">${html}</foreignObject>`;

    const canvas = document.createElement("canvas");
    canvas.width = width * RESOLUTION;
    canvas.height = height * RESOLUTION;
    canvas.getContext("2d")!.drawImage(await loadSvgPicture(svg, canvas.width, canvas.height), 0, 0);
    // not toBlob: it waits for the browser to idle, up to 7 seconds a page in a background tab
    return (await fetch(canvas.toDataURL())).blob();
  }

  /** What goes before a page, or several, to make it a standalone HTML file */
  getHead(title: string): string {
    return `<!doctype html><meta charset="utf-8" /><title>${escapeHtml(title)}</title><style>body { margin: 0 }</style>`;
  }

  // The page

  private renderPage(atlas: Atlas, emblems: Emblems, preview: Preview | null): string {
    const { lore } = options.map;
    const note = atlas.has("note") ? atlas.note : "";
    const text = note.length > MAX_NOTE ? `${note.slice(0, MAX_NOTE).replace(/\s\S{0,30}$/, "")}…` : note; // not all languages have spaces
    const plates = this.getThemes(atlas).map(theme => this.renderPlate(atlas, theme));
    const figures = ATLAS_PARTS.figures.map(id => (atlas.has(id) ? this.renderFigure(atlas, id) : ""));
    return /* html */ `
      ${this.renderStyle(atlas)}
      <div class="page">
        ${this.renderShapes(atlas)}
        ${this.renderHeader(atlas, emblems)}
        ${text ? `<p class="note ${text.length > LONG_NOTE ? "long" : ""}">${escapeHtml(text)}</p>` : ""}
        <div class="body">
          <div class="main">
            ${preview ? this.renderPreview(preview) : ""}
            <div class="map">${MAP_SLOT}</div>
            ${atlas.has("mapProvinces") ? "" : this.renderArms(atlas, emblems)}
            <div class="cells">${plates.join("")}${figures.join("")}</div>
          </div>
          <div class="side"></div>
        </div>
        <div class="footer">
          <span>${escapeHtml(lore.name)}, ${escapeHtml(Dates.format(Dates.write(lore.calendar)))}</span>
          <span>${t("Azgaar's Fantasy Map Generator")}</span>
        </div>
      </div>`;
  }

  private renderStyle(atlas: Atlas): string {
    const { width, height } = Atlas.size;
    const { gap } = this;
    return /* html */ `<style>
      @page { size: ${options.app.export.atlas.paper}; margin: 0; }
      .page {
        box-sizing: border-box; display: flex; flex-direction: column; gap: 10px; overflow: hidden; break-after: page;
        width: ${width}px; height: ${height}px; margin: 0 auto; padding: 24px ${MARGIN}px 14px;
        background: ${atlas.has("tint") ? PAPER : "#fff"}; color: #2f2922;
        font: 10.5px/1.4 "Helvetica Neue", Helvetica, Arial, sans-serif; print-color-adjust: exact; -webkit-print-color-adjust: exact;
      }
      .page:last-child { break-after: auto; }
      .page h1, .page h2, .page h3 { margin: 0; font-family: Georgia, "Times New Roman", serif; font-weight: normal; }
      .page h1 { font-size: 30px; line-height: 1.1; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
      .page h2 { font-size: 13px; font-style: italic; color: #7a6d59; }
      .page h2 img { width: 17px; height: 17px; margin: 0 3px 0 10px; vertical-align: -4px; }
      .page h3 { display: flex; justify-content: space-between; font-size: 12.5px; border-bottom: 1px solid #d8cbb0; margin-bottom: 3px; }
      .page h3 span { font-size: 8px; line-height: 17px; }
      .page svg { display: block; }
      .page [hidden] { display: none; }
      .header { display: flex; align-items: center; gap: 16px; }
      .header > * { flex: none; }
      .header > div { flex: 1; min-width: 0; }
      .headline { display: flex; flex-wrap: wrap; gap: 4px 20px; margin-top: 6px; color: #7a6d59; font-size: 9px; }
      .headline b { display: block; color: #2f2922; font-size: 14px; line-height: 1.15; font-weight: 600; }
      .note { margin: 0; font: 11px/1.4 Georgia, "Times New Roman", serif; }
      .note.long { columns: 2; column-gap: ${gap * 2}px; }
      .body { flex: 1; min-height: 0; display: flex; gap: ${gap}px; }
      .body > div { display: flex; flex-direction: column; gap: 8px; }
      .main { flex: 1; min-width: 0; }
      .side { flex: none; width: ${COLUMN}px; }
      .cells:empty { display: none; }
      .map, .preview { position: relative; flex: 1 0 ${MIN_MAP}px; border: 1px solid #8d7f69; overflow: hidden; }
      .map > *, .preview > * { position: absolute; }
      .preview { flex-grow: 99; } /* in full before the map grows */
      .preview img { width: 100%; height: 100%; }
      .preview span { right: 4px; bottom: 1px; font-size: 7px; opacity: 0.6; }
      .map > img, .map > span { transform: translate(-50%, -50%); }
      .map > span { font: 8px/1 Georgia, "Times New Roman", serif; white-space: nowrap; }
      .map > span, .scale { -webkit-text-stroke: 2.5px #ffffffb0; paint-order: stroke fill; }
      .map > svg { inset: -0.5px; width: calc(100% + 1px); height: calc(100% + 1px); } /* no gap at the frame in Firefox */
      .scale { left: 16px; bottom: 12px; font-size: 9px; }
      .scale div { display: flex; height: 4px; border: 1px solid #2f2922; background: #fff; }
      .scale i { flex: 1; }
      .scale i:nth-child(odd) { background: #2f2922; }
      .scale p { position: relative; height: 13px; margin: 0; }
      .scale span { position: absolute; transform: translateX(-50%); white-space: nowrap; }
      .arms { display: flex; gap: 2px; }
      .arms h2 { line-height: 34px; margin-right: 6px; }
      .arms div { flex: 0 1 62px; min-width: 0; text-align: center; font-size: 8.5px; line-height: 1.15; }
      .arms img { width: 34px; height: 34px; }
      .arms span { overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
      .cells { display: grid; grid-template-columns: repeat(auto-fill, minmax(${COLUMN - 1}px, 1fr)); gap: 8px ${gap}px; }
      .keys { margin-top: 3px; font-size: 9px; }
      .keys div, .bar span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .keys i, .fact i { display: inline-block; width: 7px; height: 7px; margin-right: 3px; }
      .page .sign { display: inline-block; width: 1.4em; height: 1.4em; margin-right: 3px; vertical-align: -0.35em; }
      .code { padding: 0 3px; margin-right: 4px; border-radius: 2px; font-size: 0.8em; font-weight: 600; }
      .steps { display: flex; align-items: center; gap: 4px; margin-top: 4px; font-size: 9px; }
      .steps div { flex: 1; display: flex; }
      .steps i { flex: 1; height: 7px; }
      .fact { display: flex; justify-content: space-between; gap: 8px; }
      .fact b { text-align: right; font-weight: 600; }
      [data-part="events"] b { white-space: nowrap; }
      .bar { display: grid; grid-template-columns: 74px 1fr 32px; align-items: center; gap: 5px; }
      .bar.signed { grid-template-columns: 90px 1fr 26px; gap: 4px; }
      .bar i { height: 6px; }
      .bar b { text-align: right; font-weight: normal; }
      .footer { display: flex; justify-content: space-between; color: #7a6d59; font-size: 8.5px; }
    </style>`;
  }

  /** Between the columns */
  private get gap(): number {
    return rn((Atlas.size.width - MARGIN * 2 - COLUMN * 4) / 3, 2);
  }

  private renderHeader(atlas: Atlas, emblems: Emblems): string {
    const { type, id, title, arms } = atlas;
    const { width, height } = options.map.graph;
    const picture = (id: string, attrs = "") => (emblems.get(id) ? `<img src="${emblems.get(id)}" ${attrs} />` : "");
    const parents = atlas.parents.map(({ id, name }) => `${picture(id) || ", "}${escapeHtml(name)}`).join("");
    const headline = atlas.headline.map(({ label, text }) => `<span><b>${escapeHtml(text!)}</b>${label}</span>`);
    const context = MapEntities.getContext({ type, id });
    const locator = /* html */ `
      <svg viewBox="0 0 ${width} ${height}" width="118" height="84">
        <rect width="${width}" height="${height}" fill="${WATER}" />
        <use href="#island" fill="${PAPER}" /><use href="#lake" />${LOCATOR_SLOT}
      </svg>`;
    return /* html */ `<div class="header">
        ${picture(arms.id, 'width="84" height="84"')}
        <div>
          <h1>${escapeHtml(title)}</h1>
          <h2>${MapEntities.getDisplay({ type, id }).kind}${parents || (context && `, ${escapeHtml(context)}`)}</h2>
          <div class="headline">${headline.join("")}</div>
        </div>
        ${atlas.has("locator") ? locator : ""}
      </div>`;
  }

  /** The arms of its provinces or burgs, and how many more there are */
  private renderArms({ type, members }: Atlas, emblems: Emblems): string {
    const bearers = members.filter(({ coa }) => coa);
    const arms = bearers.flatMap(({ id, name }) =>
      emblems.get(id) ? `<div><img src="${emblems.get(id)}" /><span>${escapeHtml(name)}</span></div>` : []
    );
    if (!arms.length) return "";
    const rest = bearers.length - arms.length;
    return /* html */ `<div class="arms">
        <h2>${ATLAS_LABELS[type === "state" ? "provinces" : "burgs"]}</h2>${arms.join("")}${rest ? `<h2>+${rest}</h2>` : ""}
      </div>`;
  }

  private renderFigure(atlas: Atlas, id: AtlasFigure): string {
    const rows = atlas.getRows(id).map(row => this.renderRow(row));
    if (id === "climate") rows.unshift(this.renderClimate(atlas.months));
    const coin = PRICED.includes(id) ? COIN : ""; // once for all the rows
    const title = `<h3>${ATLAS_LABELS[id]}<span>${coin}</span></h3>`;
    return rows.length ? `<section data-part="${id}">${title}${rows.join("")}</section>` : "";
  }

  private renderRow({ label, text, sign, bar, spare }: AtlasRow): string {
    const hidden = spare ? "hidden" : "";
    const name = escapeHtml(label);
    const mark = sign ? this.renderSign(sign) : "";
    if (!text) return `<div ${hidden}>${name}</div>`;
    if (!bar) return `<div ${hidden} class="fact"><span>${name}</span><b>${mark}${escapeHtml(text)}</b></div>`;
    const style = `width: ${rn(bar.share * 100)}%; background: ${this.toPlainColor(bar.color)}`;
    return `<div ${hidden} class="bar ${sign ? "signed" : ""}"><span>${mark}${name}</span><i style="${style}"></i><b>${text}</b></div>`;
  }

  /** The year: rain as columns, warmth as a line */
  private renderClimate({ temperature, precipitation }: Atlas["months"]): string {
    const [width, height] = [176, 62];
    const column = width / 12;
    const rain = scaleLinear([0, Math.max(50, ...precipitation)], [0, height]);
    const warmth = scaleLinear([Math.min(...temperature) - 2, Math.max(...temperature) + 2], [height, 0]);
    const columns = precipitation.map((mm, month) => {
      const size = rn(rain(mm), 1);
      return `<rect x="${rn(month * column + 2, 1)}" y="${height - size}" width="${rn(column - 4, 1)}" height="${size}" fill="#a9c4d4" />`;
    });
    const path = line<number>((_, month) => (month + 0.5) * column, warmth).digits(1)(temperature);
    const months = columns.map((_, i) => `<span>${escapeHtml(Dates.monthName(i + 1, undefined, true))}</span>`);
    return `<svg width="${width}" height="${height}">${columns.join("")}<path d="${path}" fill="none" stroke="#b3402e" stroke-width="1.5" /></svg>
      <div style="display: flex; justify-content: space-around; font-size: 7px">${months.join("")}</div>`;
  }

  /** A good as the map draws it, a Köppen class as its code, anything else as a square of its color */
  private renderSign(sign: AtlasSign): string {
    if ("good" in sign) return `<svg class="sign" viewBox="0 0 100 100">${goodBadge(sign.good)}</svg>`;
    if ("color" in sign) return `<i style="background: ${this.toPlainColor(sign.color)}"></i>`;
    const { color } = KOPPEN_CLASSES[sign.koppen];
    const ink = lab(color).l > 60 ? "#2f2922" : "#fff";
    return `<span class="code" style="background: ${color}; color: ${ink}">${sign.koppen}</span>`;
  }

  /** Pictures of the coats of arms on the page, by emblem id */
  private async drawEmblems(atlas: Atlas, draw: Pictures["emblem"]): Promise<Emblems> {
    const emblems: Emblems = new Map();
    const bearers = atlas.members.filter(({ coa }) => coa).slice(0, atlas.has("mapProvinces") ? undefined : ARMS);
    const others = atlas.has("arms") ? [...atlas.parents, ...bearers] : [];
    const pictures = [atlas.arms, ...others].map(async ({ id, coa }) => {
      if (coa) emblems.set(id, await draw(id, coa, 200).catch(() => ""));
    });
    await Promise.all(pictures);
    return emblems;
  }

  /**
   * Finds a place for every part, away from the styles of the app: the small maps under the main one while it keeps its
   * height, the figures aside. Under the maps go those that fill their last row or have no room aside
   */
  private layOut(content: string) {
    const host = document.createElement("div");
    host.setAttribute("style", "all: initial; position: fixed; visibility: hidden");
    document.body.append(host);
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = content;

    const [main, cells, side] = [".main", ".cells", ".side"].map(name => root.querySelector<HTMLElement>(name)!);
    const overflows = () => [main, side].some(column => column.scrollHeight > column.clientHeight);
    const place = (part: Element, ...columns: Element[]) =>
      columns.some(column => {
        column.append(part);
        if (overflows()) part.remove();
        return part.isConnected;
      });

    const figures = Array.from(cells.querySelectorAll("section"));
    for (const figure of figures) figure.remove();
    while (cells.lastChild && overflows()) cells.lastChild.remove();

    const climate = figures.filter(({ dataset }) => dataset.part === "climate"); // looks well among the maps
    const free = (3 - (cells.children.length % 3)) % 3;
    for (const figure of new Set([...climate, ...figures.toReversed()].slice(0, free))) place(figure, cells);
    for (const figure of figures) if (!figure.isConnected) place(figure, side, cells);

    for (const row of root.querySelectorAll<HTMLElement>("[hidden]")) {
      row.hidden = false;
      if (!side.contains(row) || overflows()) row.remove();
    }
    if (!side.children.length) side.remove(); // the map takes its place
    const sign = root.querySelector<SVGSVGElement>(".sign");
    if (sign) addDefinitions(sign, root.querySelector(".page")!); // a saved page has only what is in it

    const { clientWidth: width, clientHeight: height } = root.querySelector(".map")!;
    host.remove();
    const shown = new Set(Array.from(root.querySelectorAll<HTMLElement>("[data-part]"), ({ dataset }) => dataset.part));
    return { layout: root.innerHTML, map: { width, height }, shown };
  }

  // The main map

  private renderMap(atlas: Atlas, emblems: Emblems, region: Region, picture: string): string {
    const land = 'clip-path="url(#land)"';
    // everything is dimmed, the sea less, and the own land is drawn again
    const veil = atlas.has("veil")
      ? `${this.renderVeil(0.3)}${this.renderVeil(0.45, land)}<g ${land}><use href="#picture" clip-path="url(#own)" /></g>`
      : "";
    const border = `<use href="#border" stroke-width="${this.pixels(region, 1.5)}" />`;
    const { x0, y0, x1, y1 } = region;
    return /* html */ `
      <svg viewBox="${this.viewBox(region)}" preserveAspectRatio="none">
        <image id="picture" href="${picture}" x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" preserveAspectRatio="none" />
        ${atlas.burg ? "" : veil + border}
        ${atlas.has("mapProvinces") ? `<use href="#provinces" stroke-width="${this.pixels(region, 0.8)}" stroke-dasharray="${this.pixels(region, 3)} ${this.pixels(region, 2)}" />` : ""}
      </svg>
      ${atlas.has("mapProvinces") ? this.renderProvinces(atlas, emblems, region) : ""}
      ${atlas.has("scale") ? this.renderScale(region) : ""}`;
  }

  /** Arms and names of the provinces of a state, the largest first. A name with no room is left out */
  private renderProvinces({ cells, seat }: Atlas, emblems: Emblems, region: Region): string {
    const unit = this.pixels(region, 1);
    const toPage = (x: number, y: number) => ({ x: (x - region.x0) / unit, y: (y - region.y0) / unit });
    const { p, area, province } = pack.cells;
    const shields = Array.from(group(cells, cell => province[cell]))
      .filter(([id]) => id)
      .sort(([, a], [, b]) => b.length - a.length)
      .map(([id, land]) => {
        const { name } = pack.provinces[id];
        const pole = MapEntities.getPosition({ type: "province", id }) ?? p[land[0]];
        const [x, y] = p[least(land, cell => distanceSquared(p[cell], pole))!]; // the pole of a tiny one can lie outside
        const arms = emblems.get(`provinceCOA${id}`);
        const size = arms ? minmax((Math.sqrt(sum(land, cell => area[cell])) / unit) * 0.4, 10, 30) : 0;
        return { name, arms, ...toPage(x, y), width: size, height: size };
      });

    // boxes by their centers. The capital has its name on the map
    const taken: { x: number; y: number; width: number; height: number }[] = [...shields];
    if (seat) taken.push({ ...toPage(seat.x, seat.y), width: seat.name!.length * 5, height: 20 });
    const place = ({ x, y }: { x: number; y: number }) => `style="left: ${rn(x)}px; top: ${rn(y)}px"`;
    return shields
      .map(shield => {
        const { name, arms, x, y, height } = shield;
        const label = [y + height / 2 + 5, y - height / 2 - 5]
          .map(y => ({ x, y, width: name.length * 4, height: 7 }))
          .find(({ y, width, height }) =>
            taken.every(
              box =>
                box === shield ||
                Math.abs(box.x - x) * 2 > box.width + width ||
                Math.abs(box.y - y) * 2 > box.height + height
            )
          );
        if (label) taken.push(label);
        const picture = arms ? `<img src="${arms}" width="${rn(height)}" ${place(shield)} />` : "";
        return `${picture}${label ? `<span ${place(label)}>${escapeHtml(name)}</span>` : ""}`;
      })
      .join("");
  }

  /** Four parts of a round distance */
  private renderScale(region: Region): string {
    const { scale } = options.map.units.distance;
    const distance = ticks(0, ((region.x1 - region.x0) / 4) * scale, 2).at(-1)!;
    const labels = ["0", rn(distance / 2, 2), getDistance(distance / scale)];
    const marks = labels.map((label, i) => `<span style="left: ${i * 50}%">${escapeHtml(String(label))}</span>`);
    return /* html */ `<div class="scale">
        <p>${marks.join("")}</p>
        <div style="width: ${rn(distance / scale / this.pixels(region, 1))}px"><i></i><i></i><i></i><i></i></div>
      </div>`;
  }

  /** Where the main map is on the locator */
  private renderLocation(region: Region): string {
    const [x, y, width, height] = this.viewBox(region).split(" ");
    return `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="#b3261e" fill-opacity="0.15" stroke="#b3261e" stroke-width="${options.map.graph.width / 90}" />`;
  }

  /** The part of the map a picture of it shows */
  private getRegion(atlas: Atlas, picture: { width: number; height: number }): Region {
    const region = frameRegion(MapEntities.getPoints(atlas), picture, false, atlas.burg ? BURG_SPAN : MIN_SPAN);
    if (!region) throw new Error(`${atlas.title} has no place on the map`);
    return region;
  }

  /** What the main map leaves out: the page draws the provinces in the place of the name of the state, which is its title */
  private getHidden(atlas: Atlas): string | undefined {
    if (!atlas.has("mapProvinces") || !atlas.members.length) return undefined;
    const labels = `[data-label-type="province"], [data-label-type="state"][data-id="${atlas.id}"]`;
    return `${labels}, [data-group="provinceEmblems"], [data-group="stateEmblems"] [data-i="${atlas.id}"]`;
  }

  // The small maps

  /** A small map colored by the theme, with its keys */
  private renderPlate(atlas: Atlas, { id, value, color, label, scale, sign, areas }: Theme): string {
    const { cells } = pack;
    const region = this.getRegion(atlas, { width: COLUMN, height: PLATE_HEIGHT });
    const margin = 20; // cells reach over the frame
    const isShown = ([x, y]: [number, number]) =>
      x > region.x0 - margin && x < region.x1 + margin && y > region.y0 - margin && y < region.y1 + margin;
    const values = cells.i.map(cell => (isShown(cells.p[cell]) && cells.h[cell] >= 20 ? value(cell) : 0));
    const isolines = getIsolines(pack, cell => values[cell], { fill: true, waterGap: true });
    const fills = this.shorten(buildFillPaths(`${id}-`, isolines, color));

    const total = sum(areas, ([, area]) => area);
    const kinds = areas
      .filter(([, area]) => area / total >= 0.005) // less is 0%
      .slice(0, KEYS)
      .map(([value, area]) => {
        const text = `${escapeHtml(label(value))} ${rn((area / total) * 100)}%`;
        return `<div>${this.renderSign(sign?.(value) ?? { color: color(value) })}${text}</div>`;
      });
    const steps = areas.map(([value]) => value).sort((a, b) => a - b);
    const ramp = steps.map(value => `<i style="background: ${color(value)}"></i>`).join("");
    const keys = scale
      ? `<div class="steps">${escapeHtml(label(steps[0]))}<div>${ramp}</div>${escapeHtml(label(steps.at(-1)!))}</div>`
      : `<div class="keys">${kinds.join("")}</div>`;

    const hair = this.pixels(region, 1);
    const seat = atlas.seat
      ? `<circle cx="${atlas.seat.x}" cy="${atlas.seat.y}" r="${hair * 2}" fill="#fff" stroke="#2f2922" stroke-width="${hair}" />`
      : "";
    return /* html */ `<div data-part="${id}">
        <h3>${ATLAS_LABELS[id]}</h3>
        <svg viewBox="${this.viewBox(region)}" width="${COLUMN}" height="${PLATE_HEIGHT}" style="background: ${BLANK}">
          <g id="${id}-fills" fill-rule="evenodd">${fills}</g>
          ${this.renderVeil(0.6)}<use href="#${id}-fills" clip-path="url(#own)" />
          <use href="#sea" /><use href="#lake" /><use href="#border" stroke-width="${hair}" />${seat}
        </svg>
        ${keys}
      </div>`;
  }

  /** The chosen themes with something to show on the land: neither blank nor nearly all of one color */
  private getThemes(atlas: Atlas): Theme[] {
    const land = atlas.cells;
    const getLandArea = (cells: number[]) => sum(cells, cell => pack.cells.area[cell]);
    const colorings = Object.entries(this.getColorings(land)) as [AtlasMap, Coloring][];
    return colorings.flatMap(([id, coloring]) => {
      if (!atlas.has(id)) return [];
      const { value, color } = coloring;
      const areas = rollups(land, getLandArea, value).filter(([value]) => value);
      const colors = rollups(
        areas,
        areas => sum(areas, ([, area]) => area),
        ([value]) => color(value)
      );
      const widest = max(colors, ([, area]) => area);
      if (!widest || widest / getLandArea(land) > UNIFORM) return [];
      return [{ id, ...coloring, areas: areas.sort((a, b) => b[1] - a[1]) }];
    });
  }

  private getColorings(land: number[]): Record<AtlasMap, Coloring> {
    const { cells, states, provinces, cultures, religions, markets } = pack;
    const scheme = HeightmapColorSchemes.get(styles.heightmap.groups.landHeights.options.scheme);
    const getDensity = (cell: number) => sum(getCellPopulation(cell, pack)) / getArea(cells.area[cell]);
    const densest = max(land, getDensity) || 1;

    return {
      states: this.colorEntities(cells.state, states),
      provinces: this.colorEntities(cells.province, provinces),
      cultures: this.colorEntities(cells.culture, cultures),
      religions: this.colorEntities(cells.religion, religions),
      population: {
        value: cell => Math.min(DENSITY_STEPS, Math.ceil(Math.sqrt(getDensity(cell) / densest) * DENSITY_STEPS)),
        color: step => interpolateOrRd(step / DENSITY_STEPS),
        label: step => `${si((step / DENSITY_STEPS) ** 2 * densest)}/${getAreaUnit()}`,
        scale: true
      },
      elevation: {
        value: cell => Math.floor(cells.h[cell] / HEIGHT_STEP) * HEIGHT_STEP,
        color: height => HeightmapColorSchemes.getColor(height, scheme),
        label: height => getHeight(height),
        scale: true
      },
      biomes: this.colorEntities(cells.biome, options.map.biomes),
      koppen: {
        value: cell => KOPPEN_CODES.indexOf(Koppen.getClass(cell)) + 1,
        color: index => KOPPEN_CLASSES[KOPPEN_CODES[index - 1]].color,
        label: index => capitalize(Koppen.getShortName(KOPPEN_CODES[index - 1])),
        sign: index => ({ koppen: KOPPEN_CODES[index - 1] })
      },
      development: {
        value: cell => (cells.development?.[cell] ? Development.getEraIndex(cells.development[cell]) + 1 : 0),
        color: era => getEraColor(era - 1),
        label: era => eraName(Development.eras[era - 1].name)
      },
      prosperity: {
        value: cell => (cells.prosperity?.[cell] ? Math.min(9, Math.floor(cells.prosperity[cell] / 10)) + 1 : 0),
        color: level => PROSPERITY_COLORS[PROSPERITY_LEVELS[level - 1]],
        label: level => PROSPERITY_LEVEL_LABELS[PROSPERITY_LEVELS[level - 1]]
      },
      goods: { ...this.colorEntities(cells.good, options.map.goods), sign: id => ({ good: Goods.get(id)! }) },
      markets: { ...this.colorEntities(cells.market, markets), label: id => Markets.getName(Markets.get(id)!) },
      temperature: {
        value: cell => Math.round(grid.cells.temp[cells.g[cell]]) + ZERO,
        color: value => getTemperatureColor(value - ZERO),
        label: value => convertTemperature(value - ZERO),
        scale: true
      },
      precipitation: {
        value: cell => grid.cells.prec[cells.g[cell]] + 1,
        color: value => interpolateYlGnBu(value / 30), // the deepest at 3000 mm
        label: value => `${(value - 1) * 100} mm`,
        scale: true
      }
    };
  }

  private colorEntities(ids: ArrayLike<number> | undefined, entities: { i: number; name?: string; color?: string }[]) {
    const find = (id: number) => entities.find(({ i }) => i === id);
    return {
      value: (cell: number) => ids?.[cell] ?? 0,
      color: (id: number) => this.toPlainColor(find(id)?.color),
      label: (id: number) => find(id)?.name ?? ""
    };
  }

  // The shapes of the maps

  /** The shapes every map of the page draws */
  private renderShapes(atlas: Atlas): string {
    const outline = (type: string) =>
      pack.features.flatMap(feature => (feature?.type === type ? Coastline.getFeaturePath(feature) : [])).join("");
    const islands = outline("island");
    // laid over the small maps: to clip each by the land makes a printed PDF twice as big
    const { width, height } = options.map.graph; // a frame can be wider than the map
    const sea = `<path id="sea" d="M${-width},${-height}H${width * 2}V${height * 2}H${-width}Z${islands}" fill="${WATER}" fill-rule="evenodd" />`;
    return /* html */ `<svg width="0" height="0" style="position: absolute"><defs>
        <path id="island" d="${islands}" />
        <path id="lake" d="${outline("lake")}" fill="${WATER}" />
        <clipPath id="land"><use href="#island" /></clipPath>
        ${atlas.burg ? "" : sea + this.renderOwn(atlas.cells)}
      </defs></svg>`;
  }

  /** The land to keep clear and its border. No masks, as Chrome loses parts of them in print */
  private renderOwn(land: number[]): string {
    const { cells, vertices, features } = pack;
    const own = new Set(land);
    const isWater = (cell: number) => cells.h[cell] < 20;
    const near = new Set(land.flatMap(cell => cells.c[cell].filter(isWater))); // the drawn coast reaches into it
    const lakes = new Set(Array.from(near, cell => cells.f[cell]).filter(id => features[id].type === "lake"));
    const isClear = (cell: number) => own.has(cell) || near.has(cell) || lakes.has(cells.f[cell]);
    const clear = getIsolines(pack, cell => (isClear(cell) ? 1 : 0), { fill: true })[1].fill!;

    const getEdges = (isEdge: (cell: number, next: number) => boolean) => {
      const edges = land.flatMap(cell =>
        cells.c[cell]
          .filter(next => !isWater(next) && isEdge(cell, next))
          .map(next =>
            cells.v[cell].filter(vertex => vertices.c[vertex].includes(next)).map(vertex => vertices.p[vertex])
          )
          .map(edge => `M${edge.join("L")}`)
      );
      return this.shorten(edges.join(""));
    };
    const provinces = getEdges(
      (cell, next) => cell < next && own.has(next) && cells.province[cell] !== cells.province[next]
    );
    return /* html */ `
      <clipPath id="own"><path d="${this.shorten(clear)}" clip-rule="evenodd" /></clipPath>
      <path id="border" d="${getEdges((_, next) => !own.has(next))}" fill="none" stroke="#2f2922" stroke-linecap="round" />
      <path id="provinces" d="${provinces}" fill="none" stroke="#2f2922" stroke-opacity="0.7" />`;
  }

  private renderVeil(opacity: number, attrs = ""): string {
    const { width, height } = options.map.graph;
    return `<rect width="${width}" height="${height}" fill="${PAPER}" fill-opacity="${opacity}" ${attrs} />`;
  }

  private viewBox({ x0, y0, x1, y1 }: Region): string {
    return [x0, y0, x1 - x0, y1 - y0].map(value => rn(value, 2)).join(" ");
  }

  /** A size on the page in the units of the map of the region */
  private pixels({ x0, x1, width }: Region, size: number): number {
    return rn(((x1 - x0) / width) * size, 4);
  }

  /** Two decimals are enough, and the paths are most of a page's size */
  private shorten(path: string): string {
    return path.replace(/(\.\d\d)\d+/g, "$1");
  }

  /** The page has no hatchings of the map */
  private toPlainColor(fill = "#999999"): string {
    const hatching = Hatches.parse(fill);
    return escapeHtml(hatching ? hatching.background || hatching.color : fill);
  }

  // The picture of a burg by its link

  forgetPreview(): void {
    this.preview = undefined;
  }

  /** Rejects when the site is out of reach or lets no other site read it, null when the page draws nothing */
  private async getPreview(link: string, svg: boolean): Promise<Preview | null> {
    if (this.preview?.link !== link) this.preview = { link, picture: await this.loadPreview(link, svg) };
    return this.preview.picture;
  }

  private async loadPreview(link: string, svg: boolean): Promise<Preview | null> {
    const url = new URL(link);
    const signal = AbortSignal.timeout(PREVIEW_TIMEOUT * 1000);
    // also before a frame, which does not tell that the site is out of reach
    const response = await fetch(link, { mode: svg ? "no-cors" : "cors", signal });
    if (svg) return this.requestSvg(url);
    if (!response.ok) throw new Error(`${link}: ${response.status}`);
    const isPage = !!response.headers.get("content-type")?.startsWith("text/html");
    const src = isPage ? await this.runPage(await response.text(), url) : await this.readImage(await response.blob());
    if (!src) return null;
    const image = new Image();
    image.src = src;
    await image.decode();
    return { src: image.src, width: image.width, height: image.height, credit: isPage ? url.hostname : "" };
  }

  /** Asks the page for its drawing, null when it sends none in time. Framed by its address, as a fetch loses the part after # */
  private async requestSvg(url: URL): Promise<Preview | null> {
    const frame = this.createFrame("allow-scripts allow-same-origin", PREVIEW_WIDTH);
    const done = new AbortController();
    const { signal } = done;
    const timer = setTimeout(() => done.abort(), PREVIEW_TIMEOUT * 1000);
    try {
      const reply = new Promise<Blob | null>(resolve => {
        const receive = ({ origin, source, data }: MessageEvent) => {
          if (origin !== url.origin || source !== frame.contentWindow || data?.type !== "settlemaker:svg") return;
          const { image } = data;
          resolve(image instanceof Blob && image.type === "image/svg+xml" ? image : null);
        };
        const request = () => frame.contentWindow?.postMessage({ type: "settlemaker:export-svg" }, url.origin);
        window.addEventListener("message", receive, { signal });
        frame.addEventListener("load", request, { signal });
        signal.addEventListener("abort", () => resolve(null));
      });
      frame.src = url.href;
      document.body.append(frame);
      const svg = await reply;
      return svg && { ...(await this.toJpeg(svg)), credit: url.hostname };
    } finally {
      clearTimeout(timer);
      done.abort();
      frame.remove();
    }
  }

  /** Sized before it is drawn, as Firefox squeezes an SVG that has only a viewBox */
  private async toJpeg(blob: Blob): Promise<{ src: string; width: number; height: number }> {
    const page = new DOMParser().parseFromString(await blob.text(), "image/svg+xml");
    const svg = page.documentElement as unknown as SVGSVGElement;
    const box = svg.viewBox.baseVal;
    const canvas = document.createElement("canvas");
    canvas.width = PREVIEW_WIDTH;
    canvas.height = Math.round((PREVIEW_WIDTH * box.height) / box.width);
    const { width, height } = canvas;
    canvas.getContext("2d")!.drawImage(await loadSvgPicture(svg, width, height), 0, 0);
    return { src: canvas.toDataURL("image/jpeg", 0.9), width, height };
  }

  /** Transparent but in view, as browsers do not animate a frame out of it */
  private createFrame(sandbox: string, height: number): HTMLIFrameElement {
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", sandbox);
    frame.style.cssText = `position: fixed; inset: 0 auto auto 0; z-index: -1; opacity: 0; pointer-events: none; border: none; width: ${PREVIEW_WIDTH}px; height: ${height}px`;
    return frame;
  }

  /** Takes what the page draws, null when it draws nothing in time. Waits while the tab is hidden */
  private async runPage(html: string, url: URL): Promise<string | null> {
    const ratio = Number(url.searchParams.get("height")) / Number(url.searchParams.get("width")) || 1; // of a village
    const frame = this.createFrame("allow-scripts", PREVIEW_WIDTH * ratio);
    frame.srcdoc = this.renderSandbox(html, url);
    document.body.append(frame);

    const done = new AbortController();
    try {
      return await new Promise(resolve => {
        const receive = ({ source, data }: MessageEvent) => {
          if (source === frame.contentWindow && String(data).startsWith("data:image/")) resolve(data);
        };
        window.addEventListener("message", receive, { signal: done.signal });
        let left = PREVIEW_TIMEOUT;
        const count = () => {
          if (done.signal.aborted) return;
          if (!document.hidden) left--;
          if (left) setTimeout(count, 1000);
          else resolve(null);
        };
        count();
      });
    } finally {
      done.abort();
      frame.remove();
    }
  }

  /** The page with no access to the app and no scripts of other sites, posting its canvas once it is drawn */
  private renderSandbox(html: string, { origin, pathname, search, hash }: URL): string {
    const settings = `${search}&${hash.slice(1)}`; // a site keeps them after ? or #
    return /* html */ `
      <base href="${origin}${pathname}" />
      <meta http-equiv="Content-Security-Policy" content="script-src ${origin} 'unsafe-inline'" />
      <script>
        // the frame has no address to keep the settings in
        window.URLSearchParams = class extends URLSearchParams {
          constructor(init) { super(init || ${JSON.stringify(settings)}); }
        };
        history.replaceState = () => {};

        // a WebGL canvas cannot be read
        const { getContext } = HTMLCanvasElement.prototype;
        HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
          return type === "2d" ? getContext.call(this, type, ...rest) : null;
        };

        const sample = new OffscreenCanvas(32, 32).getContext("2d");
        const watch = setInterval(() => {
          const canvas = document.querySelector("canvas");
          if (!canvas?.width) return;
          sample.drawImage(canvas, 0, 0, 32, 32);
          const colors = new Set(new Uint32Array(sample.getImageData(0, 0, 32, 32).data.buffer));
          if (colors.size < 16) return; // still blank or a loading bar
          clearInterval(watch);
          parent.postMessage(canvas.toDataURL("image/jpeg", 0.85), "*");
        }, 30);
      </script>
      ${html}`;
  }

  private async readImage(blob: Blob): Promise<string> {
    const url = URL.createObjectURL(blob);
    const data = await new Promise(resolve => getBase64(url, resolve));
    URL.revokeObjectURL(url);
    return data as string;
  }

  /** Never higher than its shape asks. An image of the user is kept whole, a drawn one has empty land at the edges to lose */
  private renderPreview({ src, width, height, credit }: Preview): string {
    const mainWidth = Atlas.size.width - MARGIN * 2 - COLUMN - this.gap;
    return /* html */ `<div class="preview" data-part="preview" style="max-height: ${rn((mainWidth * height) / width)}px">
        <img src="${escapeHtml(src)}" style="object-fit: ${credit ? "cover" : "contain"}" /><span>${credit}</span>
      </div>`;
  }
}

export const AtlasRenderer = new AtlasRendererModule();
