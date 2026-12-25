import { greatest, max, mean, rollups, sum } from "d3";
import { RELATIONS } from "@/data/diplomacy";
import { PROSPERITY_LEVEL_LABELS } from "@/data/id-labels";
import type { KoppenClass } from "@/data/koppen";
import { Accounts } from "@/model/economy/accounts";
import { DEAL_KINDS } from "@/model/economy/deals";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { Prosperity } from "@/model/economy/prosperity";
import { MapEntities } from "@/model/map-entities";
import { Climate } from "@/model/physical/climate/climate";
import { Koppen } from "@/model/physical/climate/koppen";
import type { Burg } from "@/model/political/burgs-generator";
import { Military, type Regiment } from "@/model/political/military-generator";
import type { Province } from "@/model/political/provinces-generator";
import { Stability } from "@/model/political/stability";
import type { State } from "@/model/political/states-generator";
import { Development } from "@/model/society/development-generator";
import { Meanings } from "@/model/society/names/meanings";
import { Dates } from "@/model/story/dates";
import { Events } from "@/model/story/events";
import {
  convertTemperature,
  formatPrice,
  getArea,
  getAreaUnit,
  getCellPopulation,
  getDistance,
  getHeight,
  getPeople
} from "@/model/units";
import type { Good } from "@/types/economy";
import type { Emblem } from "@/types/emblems";
import { t } from "@/utils/i18n";
import { rn, si } from "@/utils/number-utils";
import { capitalize } from "@/utils/string-utils";

export const ATLAS_TYPES = ["state", "province", "burg"] as const;
export type AtlasType = (typeof ATLAS_TYPES)[number];

/** Sheets in CSS pixels, no higher than the paper: Firefox would print a blank page after each */
export const ATLAS_PAPERS = { A4: { width: 794, height: 1122 }, Letter: { width: 816, height: 1056 } };
export type AtlasPaper = keyof typeof ATLAS_PAPERS;

/** In the order of the page. An id is unique across the groups */
export const ATLAS_PARTS = {
  page: ["note", "arms", "preview", "mapProvinces", "locator", "scale", "veil", "tint"],
  maps: [
    "states",
    "provinces",
    "cultures",
    "religions",
    "population",
    "elevation",
    "biomes",
    "koppen",
    "development",
    "prosperity",
    "goods",
    "markets",
    "temperature",
    "precipitation"
  ],
  figures: [
    "people",
    "general",
    "diplomacy",
    "military",
    "land",
    "burgs",
    "economy",
    "output",
    "bought",
    "trade",
    "climate",
    "rivers",
    "markers",
    "events"
  ]
} as const;
export type AtlasMap = (typeof ATLAS_PARTS.maps)[number];
export type AtlasFigure = (typeof ATLAS_PARTS.figures)[number];
export type AtlasPart = (typeof ATLAS_PARTS.page)[number] | AtlasMap | AtlasFigure;

const STATE_ONLY: AtlasPart[] = ["mapProvinces", "diplomacy", "trade"];
const UNFIT: Record<AtlasType, AtlasPart[]> = {
  state: ["preview", "bought"],
  province: ["preview", "provinces", "bought", ...STATE_ONLY],
  burg: ["veil", ...ATLAS_PARTS.maps, "burgs", "rivers", ...STATE_ONLY] // only what is told of the burg itself
};
// not on a page until the user adds them
const OPTIONAL: Record<AtlasType, AtlasPart[]> = {
  state: ["states", "prosperity", "goods", "markets", "temperature", "precipitation", "trade", "rivers", "markers"],
  province: ["states", "prosperity", "markets", "temperature", "precipitation", "military"],
  burg: []
};

const ROWS = 5; // of a list, and how many where there is room
const MAX_ROWS = 8;
const STANCES = ["Enemy", "Rival", "Ally", "Friendly", "Suzerain", "Vassal"];
const BURG_FEATURES = {
  capital: t("Capital"),
  port: t("Port"),
  citadel: t("Citadel"),
  walls: t("Walls"),
  plaza: t("Plaza"),
  temple: t("Temple"),
  shanty: t("Shanty town")
};

export type AtlasBearer = { id: string; name: string; coa?: Emblem }; // of a coat of arms

/** What a row or a key is marked with */
export type AtlasSign = { good: Good } | { koppen: KoppenClass } | { color: string };

/** A fact in words, or a bar as long as its share of the longest of the list */
export interface AtlasRow {
  label: string;
  text?: string;
  sign?: AtlasSign;
  bar?: { share: number; color?: string };
  spare?: boolean; // only where there is room
}

type Fact = [label: string, value: string | number | false | undefined, sign?: AtlasSign];

/** What a page of the atlas tells of a state, a province or a burg */
export class Atlas {
  readonly title: string;
  readonly cells: number[]; // its land
  readonly burg: Burg | undefined; // when it is one: a place in a land, not a land with borders
  readonly seat: Burg | undefined; // itself or its capital, marked on the maps
  private readonly entity: State | Province | Burg;
  private readonly parts: Set<AtlasPart>;

  constructor(
    readonly type: AtlasType,
    readonly id: number
  ) {
    const { cells, states, provinces, burgs } = pack;
    this.title = MapEntities.getName({ type, id });
    this.entity = { state: states, province: provinces, burg: burgs }[type][id];
    this.burg = type === "burg" ? burgs[id] : undefined;
    const capital = burgs[type === "state" ? states[id].capital : type === "province" ? provinces[id].burg : id];
    this.seat = capital?.i ? capital : undefined; // the first of the list is a blank
    this.cells = Array.from(cells.i).filter(cell => cells.h[cell] >= 20 && this.owns(cell));
    this.parts = new Set(Atlas.getChosenParts(type));
  }

  /** Of a sheet, in CSS pixels */
  static get size(): { width: number; height: number } {
    return ATLAS_PAPERS[options.app.export.atlas.paper];
  }

  /** The parts that can tell something of the type */
  static getParts(type: AtlasType): AtlasPart[] {
    return Object.values(ATLAS_PARTS)
      .flat()
      .filter(part => !UNFIT[type].includes(part));
  }

  static getChosenParts(type: AtlasType): AtlasPart[] {
    const chosen = options.app.export.atlas[type];
    return Atlas.getParts(type).filter(part => (chosen ? chosen.includes(part) : !OPTIONAL[type].includes(part)));
  }

  has(part: AtlasPart): boolean {
    return this.parts.has(part);
  }

  /** What there is nothing to tell of has no row */
  getRows(figure: AtlasFigure): AtlasRow[] {
    return this[figure]();
  }

  /** The main figures, the lists do not repeat them */
  get headline(): AtlasRow[] {
    const { type, burg, cells } = this;
    const area = getArea(sum(cells, cell => pack.cells.area[cell]));
    return this.toRows(
      [t("Population"), si(sum(this.getPopulation()))],
      [t("Group"), burg?.group && capitalize(burg.group)],
      [t("Area"), !burg && `${si(area)} ${getAreaUnit()}`],
      [t("Provinces"), type === "state" && String(this.members.length)],
      [t("Burgs"), !burg && String(this.getBurgs().length)],
      [t("Elevation"), type !== "state" && this.getElevation()],
      [t("Total forces"), this.countTroops(this.getRegiments(), ({ a }) => a)]
    );
  }

  /** The note's text without its markup */
  get note(): string {
    const spaced = (this.entity.note ?? "").replaceAll("><", "> <"); // the text of paragraphs would run together
    return new DOMParser().parseFromString(spaced, "text/html").body.textContent.trim();
  }

  get arms(): AtlasBearer {
    return this.toBearer(this.type, this.entity);
  }

  /** The provinces of a state, the burgs of a province */
  get members(): AtlasBearer[] {
    if (this.type === "burg") return [];
    if (this.type === "province") return this.getBurgs().map(burg => this.toBearer("burg", burg));
    const provinces = pack.provinces.filter(({ i, removed, state }) => i && !removed && state === this.id);
    return provinces.map(province => this.toBearer("province", province));
  }

  /** The lands it is a part of, the nearest first */
  get parents(): AtlasBearer[] {
    if (this.type === "state") return [];
    const province = this.burg && pack.provinces[pack.cells.province[this.burg.cell]];
    const state = pack.states[(this.entity as Province | Burg).state ?? 0];
    const lands: AtlasBearer[] = [];
    if (province?.i) lands.push(this.toBearer("province", province, province.fullName));
    if (state.i) lands.push(this.toBearer("state", state, state.fullName));
    return lands;
  }

  /** Mean temperature and precipitation by month */
  get months(): { temperature: number[]; precipitation: number[] } {
    const read = Climate.getMonthsReader();
    const years = this.cells.map(cell => read(pack.cells.g[cell]));
    const months = Array.from({ length: 12 }, (_, month) => month);
    return {
      temperature: months.map(month => mean(years, ({ temperature }) => temperature[month]) ?? 0),
      precipitation: months.map(month => mean(years, ({ precipitation }) => precipitation[month]) ?? 0)
    };
  }

  // The figures, each named by its id

  private people(): AtlasRow[] {
    const { burg, type, id } = this;
    const { cells, cultures, religions } = pack;
    const [rural, urban] = this.getPopulation();
    const culture = this.getCommonest(cell => cells.culture[cell]);
    const religion = this.getCommonest(cell => cells.religion[cell]);
    const development = burg ? cells.development?.[burg.cell] : Development.getAverages(cells[type])[id];
    const prosperity = this.getLiving()?.prosperity;
    const level = prosperity != null && PROSPERITY_LEVEL_LABELS[Prosperity.getLevel(prosperity)];
    return this.toRows(
      [t("Urban"), rural && this.percent(urban / (rural + urban))],
      [t("Culture"), culture && cultures[culture.kind].name + culture.share],
      [t("Religion"), religion && religions[religion.kind].name + religion.share],
      [t("Development"), development !== undefined && Development.describe(development)],
      [t("Prosperity"), level && `${this.percent(prosperity!)}, ${level}`]
    );
  }

  private general(): AtlasRow[] {
    const { burg, seat, type, id, entity } = this;
    if (burg) {
      const features = Object.entries(BURG_FEATURES).filter(([feature]) => burg[feature as keyof typeof BURG_FEATURES]);
      const market = Markets.ofBurg(burg);
      return this.toRows(
        [t("Meaning"), burg.meaning && Meanings.gloss(burg.meaning)],
        [t("Features", { context: "burg" }), features.map(([, label]) => label).join(", ")],
        [t("River"), pack.rivers.find(({ i }) => i === pack.cells.r[burg.cell])?.name],
        [t("Market"), market && Markets.getName(market)]
      );
    }
    const stability = (type === "state" ? Stability.get(id) : Stability.getProvince(id))?.stability;
    return this.toRows(
      [t("Form name"), "formName" in entity && entity.formName],
      [t("Capital"), seat?.name],
      [t("Stability"), stability !== undefined && this.percent(stability)]
    );
  }

  private diplomacy(): AtlasRow[] {
    const stances = STANCES.map((stance): Fact => {
      const others = pack.states.filter(
        ({ i, removed, diplomacy }) => i && !removed && diplomacy?.[this.id] === stance
      );
      return [RELATIONS[stance].label, others.map(({ name }) => name).join(", ")];
    });
    return this.toRows(...stances);
  }

  private military(): AtlasRow[] {
    const regiments = this.getRegiments();
    const units = options.map.military.units.map(({ name }): Fact => {
      const troops = this.countTroops(regiments, ({ u }) => u[name] || 0);
      return [capitalize(name.replaceAll("_", " ")), troops];
    });
    return this.toRows([t("Regiments"), regiments.length], ...units);
  }

  private land(): AtlasRow[] {
    const { temp, prec } = grid.cells;
    const { g, biome } = pack.cells;
    const { type, burg, cells } = this;
    const koppen = this.getCommonest(cell => Koppen.getClass(cell));
    const home = burg && options.map.biomes[biome[burg.cell]];
    return this.toRows(
      [t("Elevation"), type === "state" && this.getElevation()],
      [t("Temperature"), convertTemperature(mean(cells, cell => temp[g[cell]]) ?? 0)],
      [t("Precipitation"), `${rn((mean(cells, cell => prec[g[cell]]) ?? 0) * 100)} mm`],
      [t("Köppen"), koppen && Koppen.getShortName(koppen.kind) + koppen.share, koppen && { koppen: koppen.kind }],
      [t("Biome"), home?.name, home && { color: home.color }]
    );
  }

  private burgs(): AtlasRow[] {
    const burgs = this.getBurgs().map(({ name = "", population = 0 }) => ({ name, value: getPeople(0, population) }));
    return this.toBars(
      burgs.map(burg => ({ ...burg, color: "#a98f62" })),
      si
    );
  }

  private economy(): AtlasRow[] {
    const living = this.getLiving();
    if (!living) return [];
    const needs = this.burg && Prosperity.getBurg(this.id)?.needs;
    return this.toRows(
      [t("Product"), formatPrice(living.product)],
      [t("Wealth"), formatPrice(living.wealth)],
      [t("Needs met"), needs !== undefined && this.percent(needs)]
    );
  }

  private output(): AtlasRow[] {
    const { burg, type, id } = this;
    if (!burg) return this.toGoods((type === "state" ? Accounts.getOutput(id) : Accounts.ofProvince(id)?.output) ?? []);
    const values: number[] = [];
    for (const [good, units] of burg.production ?? []) values[good] = units * (Goods.get(good)?.value ?? 0);
    return this.toGoods(values);
  }

  private bought(): AtlasRow[] {
    const values: number[] = [];
    for (const [burg, , good, kind, units, price] of pack.deals) {
      const isPurchase = kind === DEAL_KINDS.input || kind === DEAL_KINDS.demand;
      if (burg === this.id && isPurchase) values[good] = (values[good] ?? 0) + units * price;
    }
    return this.toGoods(values);
  }

  private trade(): AtlasRow[] {
    const { exports, imports, partners } = Accounts.getTrade(this.id);
    if (!partners.size) return [];
    const flows = Array.from(partners, ([id, flow]) => ({ ...pack.states[id], value: flow.exports + flow.imports }));
    return [
      ...this.toRows([t("Exports"), this.price(exports)], [t("Imports"), this.price(imports)]),
      ...this.toBars(flows, value => this.price(value))
    ];
  }

  private climate(): AtlasRow[] {
    const { temperature, precipitation } = this.months;
    const [coldest, warmest] = [Math.min(...temperature), Math.max(...temperature)];
    return this.toRows(
      [t("Temperature"), `${convertTemperature(coldest)} – ${convertTemperature(warmest)}`],
      [t("Precipitation"), `${rn(Math.min(...precipitation))} – ${rn(Math.max(...precipitation))} mm`]
    );
  }

  private rivers(): AtlasRow[] {
    const ids = new Set(this.cells.map(cell => pack.cells.r[cell]));
    const rivers = pack.rivers.filter(({ i }) => ids.has(i)).sort((a, b) => b.length - a.length);
    return this.trim(rivers.map(({ name, length }) => ({ label: name, text: getDistance(length) })));
  }

  private markers(): AtlasRow[] {
    const markers = pack.markers.filter(({ cell, name }) => name && this.owns(cell));
    return this.trim(markers.map(({ name }) => ({ label: name! })));
  }

  /** The latest of its history; for a place, of the battles fought there */
  private events(): AtlasRow[] {
    const { type, id } = this;
    const events =
      type === "state"
        ? Events.list({ state: id })
        : Events.list({ type: "battle" }).filter(({ cell }) => this.owns(cell!));
    const rows = events.map(({ name, start, end }) => ({ label: name, text: Dates.formatRange(start, end, "brief") }));
    return this.trim(rows.reverse()).reverse();
  }

  // Facts of several figures

  private owns(cell: number): boolean {
    return pack.cells[this.type][cell] === this.id;
  }

  /** The largest first */
  private getBurgs(): Burg[] {
    return pack.burgs
      .filter(burg => burg.i && !burg.removed && this.owns(burg.cell))
      .sort((a, b) => (b.population || 0) - (a.population || 0));
  }

  private getPopulation(): [rural: number, urban: number] {
    const people = this.cells.map(cell => getCellPopulation(cell, pack));
    return [this.burg ? 0 : sum(people, ([rural]) => rural), sum(people, ([, urban]) => urban)];
  }

  private getElevation(): string {
    return getHeight(mean(this.cells, cell => pack.cells.h[cell]) ?? 0);
  }

  /** What it makes and how it lives, none before the economy has run */
  private getLiving() {
    const { burg, type, id } = this;
    if (!burg) return type === "state" ? Accounts.ofState(id) : Accounts.ofProvince(id);
    const { product, population } = burg;
    if (product === undefined) return null;
    const wealth = population ? product / population : 0;
    return { product, wealth, prosperity: Prosperity.getBurg(id)?.prosperity };
  }

  /** Those of a state, or standing on the land */
  private getRegiments(): Regiment[] {
    if (this.type === "state") return pack.states[this.id].military ?? [];
    return pack.states.flatMap(({ military = [] }) => military.filter(({ cell }) => this.owns(cell)));
  }

  private countTroops(regiments: Regiment[], count: (regiment: Regiment) => number): string {
    const points = sum(regiments, count);
    return points ? si(Military.getTroops(points)) : "";
  }

  /** The kind of land most of its people have in common, with their share unless it is all */
  private getCommonest<T>(getKind: (cell: number) => T): { kind: T; share: string } | undefined {
    const countPeople = (cells: number[]) => sum(cells, cell => sum(getCellPopulation(cell, pack)));
    const people = rollups(this.cells, countPeople, getKind);
    const [kind, count] = greatest(people, ([, count]) => count) ?? [];
    if (kind === undefined || !count) return undefined;
    const share = count / sum(people, ([, count]) => count);
    return { kind, share: share < 0.995 ? `, ${this.percent(share)}` : "" };
  }

  // Rows and wording

  private toBearer(type: AtlasType, { i, name, coa }: State | Province | Burg, fullName = ""): AtlasBearer {
    return { id: `${type}COA${i}`, name: fullName || name || "", coa };
  }

  private toRows(...facts: Fact[]): AtlasRow[] {
    return facts.flatMap(([label, value, sign]) => (value ? { label, text: String(value), sign } : []));
  }

  /** The largest first */
  private toBars(
    rows: { name: string; value: number; color?: string; sign?: AtlasSign }[],
    format: (value: number) => string
  ): AtlasRow[] {
    const most = max(rows, ({ value }) => value) || 1;
    const sorted = rows.sort((a, b) => b.value - a.value);
    return this.trim(
      sorted.map(({ name, value, color, sign }) => ({
        label: name,
        text: format(value),
        sign,
        bar: { share: value / most, color }
      }))
    );
  }

  /** By value of each good, at its id */
  private toGoods(values: number[]): AtlasRow[] {
    const goods = values.flatMap((value, id) => {
      const good = Goods.get(id);
      return good && rn(value, 2) ? { ...good, value, sign: { good } } : [];
    });
    return this.toBars(goods, value => this.price(value));
  }

  /** The first rows of a list, some of them for where there is room */
  private trim(rows: AtlasRow[]): AtlasRow[] {
    return rows.slice(0, MAX_ROWS).map((row, i) => ({ ...row, spare: i >= ROWS }));
  }

  private percent(share: number): string {
    return `${rn(share * 100)}%`;
  }

  private price(value: number): string {
    return value < 10 ? String(rn(value, 2)) : si(value);
  }
}
