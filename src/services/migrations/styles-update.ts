// Styles and style presets of older versions, brought to the styles store

import type { z } from "zod";
import { OCEAN_PATTERNS } from "@/data/ocean-patterns";
import { FONT_STYLES, FONT_WEIGHTS, LINECAPS, LINEJOINS, MAP_FILTERS, TEXT_DECORATIONS } from "@/data/style-choices";
import { IconSets } from "@/model/icon-sets";
import { CustomIcons, type IconPicture, Icons, IMAGE_FRAME } from "@/model/icons";
import { Relief } from "@/model/physical/relief-generator";
import { Styles } from "@/model/styles/styles";
import { stylesSchema } from "@/model/styles/styles-schema";
import { getHeightUnitRatio, heightToMeters } from "@/model/units";
import { getContourInterval } from "@/renderers/layers/heightmap/heightmap-contours";
import { type LayerId, Layers } from "@/renderers/layers/layers";
import type { StylesData } from "@/types/styles";
import { toColorHex } from "@/utils/color-utils";
import { isImageIcon } from "@/utils/file-utils";
import { log } from "@/utils/logger";
import { getPath } from "@/utils/object-utils";
import { safeParseJSON } from "@/utils/string-utils";

// selector -> store path, plus the legacy-key -> option-name renames for that node.
type PresetRoute = {
  path: string[];
  options?: Record<string, string>;
  bools?: string[];
  strings?: string[]; // options that must stay strings
  rename?: Record<string, string>; // legacy attr -> the attr the store keeps it as
  kind?: "label" | "burg" | "anchor" | "route" | "lake";
  drop?: string[];
  ownAttrs?: boolean;
};

const SELECTOR_ALIASES: Record<string, string> = {
  "#terrs #landHeights": "#terrs > #landHeights",
  "#terrs #oceanHeights": "#terrs > #oceanHeights"
};

const PRESET_ROUTES: Record<string, PresetRoute> = {
  // legacy kept the pick in data-filter, the store in the filter attr: normalizeStyles folds the option into it
  "#map": { path: ["map"], options: { "data-filter": "dataFilter" }, drop: ["background-color"] },
  "#armies": { path: ["military"], options: { "box-size": "boxSize" }, drop: ["font-size"] }, // sized from the box
  "#biomes": { path: ["biomes"], drop: ["mask"] },
  "#cells": { path: ["cells"], rename: { opacity: "stroke-opacity" } },
  "#gridOverlay": { path: ["grid"], options: { type: "type", scale: "scale", dx: "dx", dy: "dy" } },
  "#coordinates": { path: ["coordinates"], rename: { "data-size": "font-size" }, drop: ["font-size"] },
  "#compass": { path: ["compass"], drop: ["shape-rendering"] },
  "#compass > use": { path: ["compass", "groups", "compassRose"], options: { transform: "transform" } },
  "#rivers": { path: ["rivers", "groups", "regular"] },
  "#freshwater": { path: ["lakes", "groups", "freshwater"] },
  "#salt": { path: ["lakes", "groups", "salt"] },
  "#sinkhole": { path: ["lakes", "groups", "sinkhole"] },
  "#frozen": { path: ["lakes", "groups", "frozen"] },
  "#lava": { path: ["lakes", "groups", "lava"] },
  "#dry": { path: ["lakes", "groups", "dry"] },
  "#sea_island": {
    path: ["coastline", "groups", "sea_island"],
    drop: ["auto-filter", "stroke-dasharray", "stroke-linecap"]
  },
  "#lake_island": { path: ["coastline", "groups", "lake_island"], drop: ["stroke-dasharray", "stroke-linecap"] },
  "#terrs > #landHeights": {
    path: ["heightmap", "groups", "landHeights"],
    options: {
      scheme: "scheme",
      terracing: "terracing",
      skip: "skip",
      relax: "relax",
      curve: "curve"
    }
  },
  "#terrs > #oceanHeights": {
    path: ["heightmap", "groups", "oceanHeights"],
    options: {
      scheme: "scheme",
      terracing: "terracing",
      skip: "skip",
      relax: "relax",
      curve: "curve",
      "data-render": "render"
    },
    bools: ["render"]
  },
  "#terrain": { path: ["relief"], options: { set: "set", size: "size", density: "density" } },
  "#relig": { path: ["religions"] },
  "#cults": { path: ["cultures"] },
  "#statesBody": { path: ["states", "groups", "statesBody"] },
  // #statesHalo's stroke-width is the zoom-derived render value; data-width is the base
  "#statesHalo": {
    path: ["states", "groups", "statesHalo"],
    rename: { "data-width": "stroke-width" },
    drop: ["stroke-width"]
  },
  "#provs": { path: ["provinces"], drop: ["data-size", "fill", "font-size", "font-family"] },
  "#zones": { path: ["zones"] },
  "#stateBorders": { path: ["borders", "groups", "stateBorders"] },
  "#provinceBorders": { path: ["borders", "groups", "provinceBorders"] },
  "#roads": { path: ["routes", "groups", "roads"] },
  "#trails": { path: ["routes", "groups", "trails"] },
  "#searoutes": { path: ["routes", "groups", "searoutes"] },
  "#journeys": { path: ["journeys"] },
  "#temperature": { path: ["temperature"], rename: { opacity: "stroke-opacity" } },
  "#ice": { path: ["ice"] },
  "#prec": { path: ["precipitation"] },
  "#population": { path: ["population"] },
  "#rural": { path: ["population", "groups", "rural"] },
  "#urban": { path: ["population", "groups", "urban"] },
  "#emblems": { path: ["emblems"] },
  "#texture": { path: ["texture"], options: { "data-href": "href", "data-x": "x", "data-y": "y" } },
  "#goodsCells": { path: ["goods", "groups", "goodsCells"] },
  "#goodsIcons": {
    path: ["goods", "groups", "goodsIcons"],
    options: { "data-size": "size", "data-circle": "circle" },
    bools: ["circle"]
  },
  "#goodsBurgs": { path: ["goods", "groups", "goodsBurgs"], options: { "data-size": "size" } },
  "#markets": {
    path: ["markets"],
    options: { "data-size": "size", "font-size": "iconSize", "data-icon": "icon" },
    strings: ["icon"],
    drop: ["opacity", "fill"]
  },
  "#tradeAnimation": { path: ["trade"] },
  "#markers": { path: ["markers"], drop: ["rescale"] }, // markers are sized in em: they follow the zoom as text does
  "#ruler": { path: ["rulers"], rename: { "data-size": "font-size" } },
  "#scaleBar": {
    path: ["scaleBar"],
    options: { "data-bar-size": "barSize", "data-x": "x", "data-y": "y", "data-label": "label" },
    strings: ["label"]
  },
  "#scaleBarBack": {
    path: ["scaleBar", "groups", "back"],
    options: { "data-top": "top", "data-right": "right", "data-bottom": "bottom", "data-left": "left" }
  },
  "#legend": {
    path: ["legend"],
    options: { "data-columns": "columns" },
    rename: { "data-size": "font-size" },
    drop: ["data-x", "data-y"]
  },
  "#legendBox": { path: ["legend", "groups", "box"] },
  "#fogging": { path: ["fogging"] },
  "#vignette": { path: ["vignette"] },
  "#vignette-rect": {
    path: ["vignette"],
    options: { x: "x", y: "y", width: "width", height: "height", rx: "rx", ry: "ry", filter: "filter" },
    ownAttrs: false
  },
  "#oceanLayers": { path: ["ocean", "groups", "oceanLayers"], options: { layers: "outline" }, strings: ["outline"] },
  "#oceanBase": { path: ["ocean", "groups", "base"] },
  "#oceanicPattern": { path: ["ocean", "groups", "pattern"] },
  "#landmass": { path: ["landmass"] }
};

// layers that can carry an opacity the store keeps on their style groups alone, see the harvest
const STRANDED_OPACITY_LAYERS = [
  "regions",
  "terrs",
  "lakes",
  "coastline",
  "borders",
  "routes",
  "labels",
  "burgIcons",
  "anchors"
] as const;

// until v1.160 some layer groups kept an svg id of their own: saved maps carry it, the live map uses the layer id
const LEGACY_GROUP_IDS: Partial<Record<LayerId, string>> = {
  heightmap: "terrs",
  relief: "terrain",
  religions: "relig",
  cultures: "cults",
  states: "regions",
  provinces: "provs",
  grid: "gridOverlay",
  precipitation: "prec",
  trade: "tradeAnimation",
  rulers: "ruler"
};

// until v1.157 the layer registry declared stock lake and route groups: saved maps carry their ids
export const LEGACY_LAYER_CHILDREN: Record<string, string[]> = {
  lakes: ["freshwater", "salt", "sinkhole", "frozen", "lava", "dry"],
  routes: ["trails", "roads", "searoutes"]
};
const DEFAULT_ROUTE_GROUPS = Object.keys(Styles.defaults.routes.groups);
const DEFAULT_LAKE_GROUPS = Object.keys(Styles.defaults.lakes.groups);
// the attr and option keys the schema types as colors
const COLOR_KEYS = new Set(["fill", "stroke", "color", "shore"]);
const LABEL_SCHEMA_ATTRS = Object.keys(Object.values(Styles.defaults.labels.groups)[0].attrs);
const BURG_SCHEMA_ATTRS = Object.keys(Object.values(Styles.defaults.burgIcons.groups)[0].groups.icons.attrs);

// the root of a legacy map's saved svg
export type LegacySvg = NonElementParentNode & ParentNode;

// the shape of the legacy JS `style` object this upgrader absorbs
type LegacyStyleObj = {
  labels?: { groups?: Record<string, unknown> };
  burgIcons?: Record<string, unknown>;
  anchors?: Record<string, unknown>;
  relief?: { set?: unknown; size?: unknown; density?: unknown };
};

// a node of a preset record: its attrs and options bags, navigated by the route table
type PresetNode = { attrs?: Record<string, unknown>; options?: Record<string, unknown> };

// attrs that meant "not set" as "" or "inherit" before the schema pinned their formats (v1.154.0)
const EMPTY_MEANS_UNSET = new Set(["filter", "mask", "stroke-dasharray"]);
const INHERIT_MEANS_UNSET = new Set(["stroke-linecap", "stroke-linejoin"]);

// the fields the schema pins to a closed list, by their store path: a value outside it is "not set"
const CHOICE_AT: Record<string, Record<string, string>> = {
  "map.attrs.filter": MAP_FILTERS,
  "ocean.groups.pattern.attrs.href": OCEAN_PATTERNS
};

// a record node walked by key, without committing to the shape a given version wrote
type ShapeNode = { attrs?: Record<string, unknown>; options?: Record<string, unknown>; [key: string]: unknown };

// the fixed children that moved under their element's `groups` in v1.154.0
const FOLDED_CHILDREN: Record<string, string[]> = {
  borders: ["stateBorders", "provinceBorders"],
  coastline: ["sea_island", "lake_island"],
  compass: ["compassRose"],
  emblems: ["stateEmblems", "provinceEmblems", "burgEmblems"],
  goods: ["goodsCells", "goodsIcons", "goodsBurgs"],
  heightmap: ["landHeights", "oceanHeights"],
  legend: ["box"],
  ocean: ["base", "pattern", "oceanLayers", "oceanWaves"],
  population: ["rural", "urban"],
  scaleBar: ["back"],
  states: ["statesBody", "statesHalo"]
};

type BurgIconsPart = StylesData["burgIcons"]["groups"][string]["groups"]["icons"];
type BurgAnchorsPart = StylesData["burgIcons"]["groups"][string]["groups"]["anchors"];

type LakeGroupStyle = StylesData["lakes"]["groups"][string];

type Linecap = keyof typeof LINECAPS;
type Linejoin = keyof typeof LINEJOINS;
type FontStyle = keyof typeof FONT_STYLES;
type TextDecoration = keyof typeof TEXT_DECORATIONS;

const LINECAP_VALUES = Object.keys(LINECAPS) as Linecap[];
const LINEJOIN_VALUES = Object.keys(LINEJOINS) as Linejoin[];
const FONT_STYLE_VALUES = Object.keys(FONT_STYLES) as FontStyle[];
const TEXT_DECORATION_VALUES = Object.keys(TEXT_DECORATIONS) as TextDecoration[];

class StylesUpdateService {
  /** True for a style preset, whichever version saved it */
  isPreset(json: unknown): boolean {
    return typeof json === "object" && json !== null && (this.isLegacyPreset(json) || this.isStoreStyles(json));
  }

  /** A preset record as current styles, whichever version saved it; undefined for what is not a preset */
  readPreset(json: unknown): StylesData | undefined {
    if (!this.isPreset(json)) return undefined;
    if (this.isLegacyPreset(json as object))
      return this.presetFromLegacy(json as Record<string, Record<string, unknown>>, { onUnknown: "skip" });
    // the default preset is the shared record, so a copy is updated
    return Styles.parse(this.updatePreset(structuredClone(json)));
  }

  /** A preset in the styles layout brought to the current one, in place: presets name no version, so every one passes */
  updatePreset<T>(preset: T): T {
    const old = !(preset as { rivers?: { groups?: unknown } }).rivers?.groups;
    const normalized = this.normalizeStyles(preset);
    return old ? this.spaceContours(normalized) : normalized;
  }

  // The v1.150.0 style migration
  async migrateStyles(svg: LegacySvg, legacyStyleString: string | undefined): Promise<string> {
    const legacyStyleObj = legacyStyleString ? safeParseJSON(legacyStyleString) : undefined;
    if (legacyStyleObj) this.migrateLegacyStyleObj(legacyStyleObj); // updates pre-v1.150 style object

    this.harvestStylesFromSvg(svg, { hasStyleRecord: Boolean(legacyStyleObj) });
    return JSON.stringify(styles);
  }

  /** The first preset format is keyed by element selectors */
  isLegacyPreset(json: object): boolean {
    return Object.keys(json).some(key => key.startsWith("#"));
  }

  /** Presets before v1.157.0, which have no river groups, space contours in generator heights */
  private spaceContours<T>(preset: T): T {
    type Bag = { options?: { contours?: { interval?: number } } };
    const heightmap = (preset as { heightmap?: { groups?: Record<string, Bag> } }).heightmap?.groups;
    const respace = (group: Bag | undefined, heights: number, deepest: number) => {
      const contours = group?.options?.contours;
      if (!contours?.interval || contours.interval > 20) return;
      const count = Math.ceil(heights / contours.interval) - 1;
      contours.interval = getContourInterval(count, Math.abs(heightToMeters(deepest)) * getHeightUnitRatio());
    };
    respace(heightmap?.landHeights, 80, 100);
    respace(heightmap?.oceanHeights, 20, 0);
    return preset;
  }

  private migrateLegacyStyleObj(obj: unknown): void {
    const legacy = (typeof obj === "object" && obj !== null ? obj : {}) as LegacyStyleObj;
    if (legacy.labels?.groups)
      styles.labels.groups = Object.fromEntries(
        Object.entries(legacy.labels.groups).map(([name, group]) => [name, this.labelGroupFromLegacy(group)])
      );

    if (legacy.burgIcons || legacy.anchors) {
      const groups = styles.burgIcons.groups;
      const names = new Set([...Object.keys(legacy.burgIcons ?? {}), ...Object.keys(legacy.anchors ?? {})]);
      for (const name of names) {
        groups[name] = {
          groups: {
            icons: this.burgGroupFromLegacy(legacy.burgIcons?.[name]),
            anchors: this.anchorGroupFromLegacy(legacy.anchors?.[name])
          }
        };
      }
    }

    if (legacy.relief)
      styles.relief.options = {
        ...styles.relief.options,
        set: Relief.sets.find(set => set === legacy.relief?.set) ?? "simple",
        size: this.toNumber(legacy.relief.size, 1),
        density: this.toNumber(legacy.relief.density, 0.4)
      };
  }

  // migration for pre v1.150 maps: harvest the saved svg
  harvestStylesFromSvg(svg: LegacySvg, { hasStyleRecord = false } = {}): void {
    const harvested = this.stylesFromMap(svg);
    harvested.labels = structuredClone(styles.labels);
    // Empty legacy records need the saved SVG styles.
    if (hasStyleRecord && Object.keys(styles.burgIcons.groups).length) {
      harvested.burgIcons.groups = structuredClone(styles.burgIcons.groups);
    }
    harvested.relief.options = structuredClone(styles.relief.options);

    // the pre-v1.150 style editor wrote to the layer group itself whenever the layer had no groups
    const strandedOpacity: Record<(typeof STRANDED_OPACITY_LAYERS)[number], { attrs: { opacity: number | null } }[]> = {
      regions: [harvested.states.groups.statesBody],
      terrs: Object.values(harvested.heightmap.groups),
      lakes: Object.values(harvested.lakes.groups),
      coastline: Object.values(harvested.coastline.groups),
      borders: Object.values(harvested.borders.groups),
      routes: Object.values(harvested.routes.groups),
      labels: Object.values(harvested.labels.groups),
      burgIcons: Object.values(harvested.burgIcons.groups).map(entry => entry.groups.icons),
      anchors: Object.values(harvested.burgIcons.groups).map(entry => entry.groups.anchors)
    };
    for (const [layer, groups] of Object.entries(strandedOpacity)) {
      const opacity = svg.getElementById(layer)?.getAttribute("opacity");
      if (opacity === null || opacity === undefined) continue;
      for (const group of groups) group.attrs.opacity = Number(opacity) || null;
    }

    if (!svg.getElementById("legend")?.hasAttribute("data-columns"))
      harvested.legend.options.columns = styles.legend.options.columns;
    for (const key of ["stateEmblems", "provinceEmblems", "burgEmblems"] as const) {
      if (!svg.getElementById(key)?.hasAttribute("data-size"))
        harvested.emblems.groups[key].options = structuredClone(styles.emblems.groups[key].options);
    }
    // per-key: goodsIcons' circle and markets' fontSize/icon are still attr-authoritative
    if (!svg.getElementById("goodsIcons")?.hasAttribute("data-size"))
      harvested.goods.groups.goodsIcons.options.size = styles.goods.groups.goodsIcons.options.size;
    if (!svg.getElementById("goodsBurgs")?.hasAttribute("data-size"))
      harvested.goods.groups.goodsBurgs.options = structuredClone(styles.goods.groups.goodsBurgs.options);
    if (!svg.getElementById("markets")?.hasAttribute("data-size"))
      harvested.markets.options.size = styles.markets.options.size;
    for (const key of ["landHeights", "oceanHeights"] as const) {
      if (!svg.getElementById(key)?.hasAttribute("scheme"))
        harvested.heightmap.groups[key].options = structuredClone(styles.heightmap.groups[key].options);
    }
    if (!svg.getElementById("armies")?.hasAttribute("box-size"))
      harvested.military.options = structuredClone(styles.military.options);
    if (!svg.getElementById("gridOverlay")?.hasAttribute("type"))
      harvested.grid.options = structuredClone(styles.grid.options);
    if (!svg.getElementById("markets")?.hasAttribute("font-size"))
      harvested.markets.options.iconSize = styles.markets.options.iconSize;
    if (!svg.getElementById("markets")?.hasAttribute("data-icon"))
      harvested.markets.options.icon = styles.markets.options.icon;
    if (!svg.getElementById("goodsIcons")?.hasAttribute("data-circle"))
      harvested.goods.groups.goodsIcons.options.circle = styles.goods.groups.goodsIcons.options.circle;
    if (!svg.getElementById("texture")?.hasAttribute("data-href"))
      harvested.texture.options = structuredClone(styles.texture.options);
    if (!svg.getElementById("oceanLayers")?.hasAttribute("layers"))
      harvested.ocean.groups.oceanLayers.options.outline = styles.ocean.groups.oceanLayers.options.outline;
    if (!svg.getElementById("scaleBar")?.hasAttribute("data-bar-size"))
      harvested.scaleBar.options = structuredClone(styles.scaleBar.options);
    if (!svg.getElementById("scaleBarBack")?.hasAttribute("data-top"))
      harvested.scaleBar.groups.back.options = structuredClone(styles.scaleBar.groups.back.options);
    // the layer registry stamps its declared attrs after this runs, so a map predating one
    // harvests it as null; the store keeps the attr until the element itself carries it
    for (const layer of Layers.all) {
      const node = (harvested as unknown as Record<string, { attrs?: Record<string, unknown> }>)[layer.id]?.attrs;
      const stored = (styles as unknown as Record<string, { attrs?: Record<string, unknown> }>)[layer.id]?.attrs;
      if (!node || !stored) continue;
      const el = svg.getElementById(this.legacyGroupId(layer));
      for (const attr of Object.keys(layer.params.attrs ?? {})) {
        if (attr in node && !el?.hasAttribute(attr)) node[attr] = stored[attr];
      }
    }
    // old relief and goods icon art had its own line colour, so an old map's groups never set one
    if (!svg.getElementById("terrain")?.hasAttribute("stroke")) {
      harvested.relief.attrs.stroke = Styles.defaults.relief.attrs.stroke;
    }
    if (!svg.getElementById("goodsIcons")?.hasAttribute("stroke")) {
      harvested.goods.groups.goodsIcons.attrs.stroke = Styles.defaults.goods.groups.goodsIcons.attrs.stroke;
    }
    this.normalizeColorValues(harvested);
    Styles.set(harvested);
  }

  stylesFromMap(root: ParentNode = document): StylesData {
    const bags: Record<string, Record<string, unknown>> = {};

    for (const [selector, attrs] of Object.entries(this.harvestAttributes())) {
      const route = PRESET_ROUTES[selector];
      const nullable = route.ownAttrs === false ? [] : this.nullableAttrsAt(route.path);
      const el = root.querySelector(selector);

      if (!el) {
        // a map predating the child groups styles the layer group itself; leaving the child at its
        // default would stamp it over the parent, so record the parent's attrs as "not set" here
        const parent = this.layerElementFor(route, root);
        const inherited = parent ? nullable.filter(attr => parent.hasAttribute(attr)) : [];
        if (inherited.length) bags[selector] = Object.fromEntries(inherited.map(attr => [attr, null]));
        continue;
      }

      bags[selector] = this.harvestBag(el, attrs, nullable);
    }

    for (const el of root.querySelectorAll("#labels > *")) {
      const name = (el as HTMLElement).dataset.group || el.id.replace(/^labels-/, "");
      if (name)
        bags[`#labels > #${name}`] = this.harvestBag(
          el,
          [...LABEL_SCHEMA_ATTRS, "data-dx", "data-dy", "data-size"],
          LABEL_SCHEMA_ATTRS
        );
    }

    for (const el of root.querySelectorAll<SVGGElement>("#routes > g")) {
      if (el.id) el.dataset.group = el.id;
      if (el.id && !DEFAULT_ROUTE_GROUPS.includes(el.id)) {
        bags[`#routes > g#${el.id}`] = this.harvestBag(
          el,
          Object.keys(Object.values(Styles.defaults.routes.groups)[0].attrs)
        );
      }
    }

    for (const el of root.querySelectorAll<SVGGElement>("#lakes > g")) {
      if (el.id) el.dataset.group = el.id;
      if (el.id && !DEFAULT_LAKE_GROUPS.includes(el.id)) {
        // no nullables: an attr the custom group never carried keeps the freshwater default
        bags[`#lakes > g#${el.id}`] = this.harvestBag(
          el,
          Object.keys(Styles.defaults.lakes.groups.freshwater.attrs),
          []
        );
      }
    }

    for (const el of root.querySelectorAll("#burgIcons > g")) {
      if (el.id)
        bags[`#burgIcons > g#${el.id}`] = this.harvestBag(
          el,
          [...BURG_SCHEMA_ATTRS, "font-size", "size", "data-icon"],
          BURG_SCHEMA_ATTRS
        );
    }

    for (const el of root.querySelectorAll("#anchors > g")) {
      if (el.id)
        bags[`#anchors > g#${el.id}`] = this.harvestBag(
          el,
          [...BURG_SCHEMA_ATTRS, "font-size", "size", "data-icon"],
          BURG_SCHEMA_ATTRS
        );
    }

    for (const name of ["stateEmblems", "provinceEmblems", "burgEmblems"]) {
      const el = root.querySelector(`#emblems > #${name}`);
      if (el) bags[`#emblems > #${name}`] = this.harvestBag(el, ["data-size"], []);
    }

    return this.presetFromLegacy(bags, { onUnknown: "skip" });
  }

  presetFromLegacy(
    legacy: Record<string, Record<string, unknown>>,
    opts: { onUnknown?: "throw" | "skip" } = {}
  ): StylesData {
    const onUnknown = opts.onUnknown ?? "throw";
    const built = structuredClone(Styles.defaults) as unknown as StylesData;

    for (const [rawSelector, bag] of Object.entries(legacy)) {
      const selector = SELECTOR_ALIASES[rawSelector] ?? rawSelector;
      const route = this.routeFor(selector);
      if (!route) {
        this.fail(onUnknown, `unknown legacy selector "${selector}"`);
        continue;
      }
      if (route.kind) {
        if (route.kind === "burg" || route.kind === "anchor") {
          // `#burgIcons > g#name` and `#anchors > g#name` are the two parts of one burg group
          const name = route.path[2];
          const groups = built.burgIcons.groups;
          const entry = groups[name] ?? structuredClone(groups.town ?? Object.values(groups)[0]);
          if (route.kind === "burg") entry.groups.icons = this.burgGroupFromLegacy(bag);
          else entry.groups.anchors = this.anchorGroupFromLegacy(bag);
          groups[name] = entry;
          continue;
        }
        const parent = getPath(built, route.path.slice(0, -1)) as Record<string, unknown> | undefined;
        if (!parent) {
          this.fail(onUnknown, `unknown legacy selector "${selector}"`);
          continue;
        }
        parent[route.path.at(-1) as string] =
          route.kind === "label"
            ? this.labelGroupFromLegacy(bag)
            : route.kind === "lake"
              ? this.lakeGroupFromLegacy(bag)
              : this.routeGroupFromLegacy(bag);
        continue;
      }
      const node = getPath(built, route.path) as PresetNode | undefined;
      if (!node) {
        this.fail(onUnknown, `unknown legacy selector "${selector}"`);
        continue;
      }
      this.applyPresetBag(node, bag, route, selector, onUnknown);
    }

    return Styles.parse(this.normalizeStyles(built));
  }

  // anchors ignored data-icon before ports became stylable, so older records carry no icon or the burg default
  private anchorGroupFromLegacy(legacy: unknown): BurgAnchorsPart {
    const group = this.burgGroupFromLegacy(legacy);
    if (group.options.icon === "burgs-atlas-circle") group.options.icon = "ports-anchor";
    return group as BurgAnchorsPart;
  }

  // legacy wrote stored burg-group bags to the DOM verbatim with no per-key defaults; only size and icon are required by the renderer
  burgGroupFromLegacy(legacy: unknown): BurgIconsPart {
    const bag = (legacy ?? {}) as Record<string, unknown>;
    return {
      attrs: {
        opacity: this.numOr(bag.opacity, null),
        fill: this.strOr(bag.fill, null),
        "fill-opacity": this.numOr(bag["fill-opacity"], null),
        stroke: this.strOr(bag.stroke, null),
        "stroke-opacity": this.numOr(bag["stroke-opacity"], null),
        "stroke-width": this.numOr(bag["stroke-width"], null),
        "stroke-dasharray": this.strOr(bag["stroke-dasharray"], null),
        "stroke-linecap": this.oneOf(bag["stroke-linecap"], LINECAP_VALUES),
        "stroke-linejoin": this.oneOf(bag["stroke-linejoin"], LINEJOIN_VALUES),
        filter: this.strOr(bag.filter, null)
      },
      options: {
        // pre-1.9x maps carry the group size as a bare `size` attr instead of font-size
        size: this.toNumber(bag["font-size"], this.toNumber(bag.size, 1)),
        icon: this.legacyIconReference(this.burgIconId(this.strOr(bag["data-icon"], null)) ?? "burgs-atlas-circle")
      }
    };
  }

  labelGroupFromLegacy(legacy: unknown): StylesData["labels"]["groups"][string] {
    const bag = legacy as Record<string, unknown>;
    const opacity = this.numOr(bag.opacity, 1);
    return {
      attrs: {
        opacity: opacity === 0 ? 1 : opacity,
        fill: this.strOr(bag.fill, "#3e3e4b"),
        "fill-opacity": this.numOr(bag["fill-opacity"], null),
        stroke: this.strOr(bag.stroke, "#3a3a3a"),
        "stroke-opacity": this.numOr(bag["stroke-opacity"], null),
        "stroke-width": this.numOr(bag["stroke-width"], 0) ?? 0,
        "stroke-dasharray": this.strOr(bag["stroke-dasharray"], null),
        "stroke-linecap": this.oneOf(bag["stroke-linecap"], LINECAP_VALUES),
        "stroke-linejoin": this.oneOf(bag["stroke-linejoin"], LINEJOIN_VALUES),
        "letter-spacing": this.numOr(bag["letter-spacing"], 0),
        "font-size": this.strOr(bag["data-size"], null) ?? this.strOr(bag["font-size"], "18%") ?? "18%",
        "font-family": this.strOr(bag["font-family"], "Almendra SC") ?? "Almendra SC",
        "font-style": this.oneOf(bag["font-style"], FONT_STYLE_VALUES),
        "font-weight": this.oneOf(this.numOr(bag["font-weight"], null), FONT_WEIGHTS),
        "text-decoration": this.oneOf(bag["text-decoration"], TEXT_DECORATION_VALUES),
        style: this.labelStyleFromLegacy(bag)
      }
    };
  }

  private labelStyleFromLegacy(bag: Record<string, unknown>): string | null {
    const dx = this.toNumber(bag["data-dx"], 0);
    const dy = this.toNumber(bag["data-dy"], 0);
    const transform = dx || dy ? `transform: translate(${dx}em, ${dy}em)` : "";
    return this.stripDisplay([this.strOr(bag.style, null), transform].filter(Boolean).join("; "));
  }

  // pre-1.140 zoom auto-visibility hid a group with an inline display: none, which a map saved while
  // zoomed out carries in the style attribute; it is layer state, not style, and must not be persisted
  stripDisplay(style: string | null): string | null {
    const declarations = (style || "").split(";").map(declaration => declaration.trim());
    return declarations.filter(declaration => declaration && !/^display\s*:/.test(declaration)).join("; ") || null;
  }

  private routeGroupFromLegacy(legacy: object): StylesData["routes"]["groups"][string] {
    const bag = legacy as Record<string, unknown>;
    return {
      attrs: {
        opacity: this.numOr(bag.opacity, null),
        stroke: this.strOr(bag.stroke, null),
        "stroke-opacity": this.numOr(bag["stroke-opacity"], null),
        "stroke-width": this.numOr(bag["stroke-width"], null),
        "stroke-dasharray": this.strOr(bag["stroke-dasharray"], null),
        "stroke-linecap": this.oneOf(bag["stroke-linecap"], LINECAP_VALUES),
        "stroke-linejoin": this.oneOf(bag["stroke-linejoin"], LINEJOIN_VALUES),
        filter: this.strOr(bag.filter, null),
        mask: this.oneOf(bag.mask, ["url(#land)", "url(#water)"])
      }
    };
  }

  private numOr(value: unknown, fallback: number | null): number | null {
    return value === undefined ? fallback : value === null ? null : this.toNumber(value, 0);
  }

  private toNumber(value: unknown, fallback: number): number {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  private strOr(value: unknown, fallback: string | null): string | null {
    return value === undefined || value === "" ? fallback : value === null ? null : String(value);
  }

  // a legacy value outside the fixed list ("inherit", a stray weight) means "not set"
  private oneOf<T extends string | number>(value: unknown, allowed: readonly T[]): T | null {
    return allowed.includes(value as T) ? (value as T) : null;
  }

  // overlays a legacy bag onto a node already seeded with its Styles.defaults value: an absent
  // key leaves the default in place (legacy left it alone), an explicit null clears it.
  private applyPresetBag(
    node: PresetNode,
    bag: Record<string, unknown>,
    route: PresetRoute,
    selector: string,
    onUnknown: "throw" | "skip"
  ): void {
    // a route may map a legacy attr into an option the schema no longer declares; normalizeStyles folds it away
    if (route.options && !node.options) node.options = {};
    const options = node.options;
    const rest: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(bag)) if (key !== "id" && !route.drop?.includes(key)) rest[key] = value;
    for (const [from, to] of Object.entries(route.rename ?? {})) {
      if (!(from in rest)) continue;
      // the legacy base (data-size, data-width, opacity) outranks the render value beside it
      rest[to] = rest[from];
      delete rest[from];
    }

    const seen: Record<string, unknown> = {};
    for (const [legacyKey, optionKey] of Object.entries(route.options ?? {})) {
      if (!(legacyKey in rest)) continue;
      const value = this.coerce(rest[legacyKey]);
      delete rest[legacyKey];
      if (optionKey in seen && seen[optionKey] !== value) {
        this.fail(
          onUnknown,
          `unknown legacy attribute "${legacyKey}" on "${selector}" conflicts for option "${optionKey}"`
        );
        continue;
      }
      seen[optionKey] = value;
      if (options)
        options[optionKey] = route.bools?.includes(optionKey)
          ? Boolean(Number(value))
          : route.strings?.includes(optionKey) && value != null
            ? String(value)
            : value;
    }

    if (node.attrs && route.ownAttrs !== false) {
      for (const key of Object.keys(rest)) {
        if (key in node.attrs) {
          node.attrs[key] = this.coerceLegacyAttr(key, rest[key]);
          delete rest[key];
        }
      }
    }

    for (const key of Object.keys(rest)) this.fail(onUnknown, `unknown legacy attribute "${key}" on "${selector}"`);
  }

  private fail(onUnknown: "throw" | "skip", message: string): void {
    if (onUnknown === "skip") log.warn(message);
    else throw new Error(message);
  }

  /** Rewrite a store-format record in place so it matches the current schema: the shape and the string formats */
  normalizeStyles<T>(record: T): T {
    if (typeof record === "object" && record !== null) this.upgradeShape(record);
    const visit = (node: unknown, path: string[], bag: boolean): void => {
      if (typeof node !== "object" || node === null) return;
      for (const [key, value] of Object.entries(node)) {
        if (typeof value === "object") {
          visit(value, [...path, key], key === "attrs" || key === "options");
          continue;
        }
        if (!bag || typeof value !== "string") continue;
        const trimmed = value.trim();
        // a fixed-list value the schema does not know means "not set", not a substituted default look
        const choices = CHOICE_AT[[...path, key].join(".")];
        if (choices) {
          (node as Record<string, unknown>)[key] = trimmed in choices ? trimmed : null;
          continue;
        }
        const unset =
          (EMPTY_MEANS_UNSET.has(key) && trimmed === "") || (INHERIT_MEANS_UNSET.has(key) && trimmed === "inherit");
        (node as Record<string, unknown>)[key] = unset
          ? null
          : key === "font-size"
            ? this.fontSizeWithUnit(path, trimmed)
            : key === "icon" && (path[0] === "burgIcons" || path[0] === "markets")
              ? this.legacyIconReference(this.burgIconId(trimmed) ?? "")
              : trimmed;
      }
    };
    visit(record, [], false);
    this.normalizeColorValues(record);
    return record;
  }

  /** Symbol ids were `#icon-<name>` for burgs and ports alike before v1.154 derived them from the set directories:
   * the plain glyphs are the `atlas` style, `watabou-*` and `illustrated-*` already carried their style */
  private burgIconId(id: string | null): string | null {
    const legacy = id?.match(/^#icon-(.+)$/)?.[1];
    if (!legacy) return id;
    if (legacy === "anchor" || legacy === "harbor") return `ports-${legacy}`;
    if (legacy.startsWith("watabou-") || legacy.startsWith("illustrated-")) return `burgs-${legacy}`;
    return `burgs-atlas-${legacy}`;
  }

  // version ? folded the fields that mirrored or duplicated an attr into the attr itself
  private upgradeShape(record: unknown): void {
    const root = this.asNode(record);
    if (!root) return;
    this.foldChildrenIntoGroups(root);

    const px = (n: unknown) => (typeof n === "number" ? `${n}px` : n);
    const attrs = (node: ShapeNode): Record<string, unknown> => (node.attrs ??= {});
    // an option that became an attr; the options bag goes when nothing is left in it
    const toAttr = (node: unknown, option: string, attr: string, map: (v: unknown) => unknown = v => v) => {
      const target = this.asNode(node);
      const options = target?.options;
      if (!target || !options) return;
      if (options[option] !== undefined) attrs(target)[attr] = map(options[option]);
      delete options[option];
      if (!Object.keys(options).length) delete target.options;
    };
    const rename = (bag: unknown, from: string, to: string) => {
      const target = this.asNode(bag);
      if (!target || target[from] === undefined) return;
      target[to] = target[from];
      delete target[from];
    };

    toAttr(root.map, "dataFilter", "filter", picked => (picked ? `url(#filter-${picked})` : null));
    const ocean = this.asNode(root.ocean);
    if (ocean) {
      let groups = this.asNode(ocean.groups);
      if (!groups) {
        groups = {};
        ocean.groups = groups;
      }
      if (ocean.options && "pattern" in ocean.options) {
        const { pattern, patternOpacity } = ocean.options as { pattern: unknown; patternOpacity: unknown };
        groups.pattern = { attrs: { href: pattern, opacity: patternOpacity ?? 1 } };
        delete (ocean.options as Record<string, unknown>).pattern;
        delete (ocean.options as Record<string, unknown>).patternOpacity;
      }
    }
    toAttr(this.asNode(this.asNode(root.states)?.groups)?.statesHalo, "width", "stroke-width");
    const military = this.asNode(root.military);
    if (military?.options) delete military.options.fontSize; // the renderer sizes the font from the box
    if (military?.attrs) delete military.attrs["font-size"];
    const labels = this.asNode(root.labels);
    if (labels) delete labels.attrs; // the zoom sets the layer font the groups size from
    for (const group of Object.values(labels?.groups ?? {})) delete this.asNode(group)?.attrs?.filter; // a canvas has none
    toAttr(root.coordinates, "fontSize", "font-size", px);
    toAttr(root.rulers, "fontSize", "font-size", px);
    toAttr(root.legend, "fontSize", "font-size", px);
    const legendOptions = this.asNode(root.legend)?.options;
    if (legendOptions) for (const key of ["x", "y"]) delete legendOptions[key];
    const scaleBar = this.asNode(root.scaleBar);
    if (scaleBar?.attrs) scaleBar.attrs["font-size"] = px(scaleBar.attrs["font-size"] ?? 10);
    rename(this.asNode(root.temperature)?.attrs, "opacity", "stroke-opacity");
    rename(this.asNode(root.cells)?.attrs, "opacity", "stroke-opacity");
    const biomes = this.asNode(root.biomes);
    if (biomes?.attrs) delete biomes.attrs.mask; // the schema dropped the mask
    rename(this.asNode(root.markets)?.options, "fontSize", "iconSize");
    const markers = this.asNode(root.markers);
    if (markers?.options) delete markers.options.rescale;
    const seaIsland = this.asNode(this.asNode(this.asNode(root.coastline)?.groups)?.sea_island);
    if (seaIsland) delete seaIsland.options;
    // the schema dropped the coastline dash/linecap and the markets fill/opacity
    for (const key of ["sea_island", "lake_island"]) {
      const attrs = this.asNode(this.asNode(this.asNode(root.coastline)?.groups)?.[key])?.attrs;
      if (attrs) for (const attr of ["stroke-dasharray", "stroke-linecap"]) delete attrs[attr];
    }
    const marketAttrs = this.asNode(root.markets)?.attrs;
    if (marketAttrs) for (const attr of ["fill", "opacity"]) delete marketAttrs[attr];
    const compassAttrs = this.asNode(root.compass)?.attrs;
    if (compassAttrs) delete compassAttrs["shape-rendering"];
    this.placeCompassRose(root);
    const landHeights = this.asNode(this.asNode(this.asNode(root.heightmap)?.groups)?.landHeights);
    if (landHeights?.options) delete landHeights.options.render;
    this.groupRiverStyles(root);
  }

  /** v1.154.0 folded every fixed named child under its element's `groups` and merged the two burg records */
  private foldChildrenIntoGroups(root: ShapeNode): void {
    const nodeAt = (parent: ShapeNode, key: string): ShapeNode => {
      let node = this.asNode(parent[key]);
      if (!node) {
        node = {};
        parent[key] = node;
      }
      return node;
    };

    for (const [element, children] of Object.entries(FOLDED_CHILDREN)) {
      const node = this.asNode(root[element]);
      if (!node) continue;
      const groups = nodeAt(node, "groups");
      for (const child of children) {
        if (node[child] === undefined) continue;
        groups[child] = node[child];
        delete node[child];
      }
    }

    // the two burg records, keyed by the same group names, became the icons and anchors parts
    const element = this.asNode(root.burgIcons);
    if (!element) return;

    const oldIcons = this.asNode(element.burgIcons)?.groups as Record<string, unknown> | undefined;
    const oldAnchors = this.asNode(element.anchors)?.groups as Record<string, unknown> | undefined;
    if (!oldIcons && !oldAnchors) return;

    const groups = nodeAt(element, "groups");
    const partsOf = (name: string): ShapeNode => nodeAt(nodeAt(groups, name), "groups");
    for (const [name, part] of Object.entries(oldIcons ?? {})) partsOf(name).icons = part;
    for (const [name, part] of Object.entries(oldAnchors ?? {})) partsOf(name).anchors = part;
    delete element.burgIcons;
    delete element.anchors;
  }

  /** v1.157.0 split the rivers style into groups: the old style is the default group's */
  groupRiverStyles(record: unknown): void {
    const rivers = this.asNode(this.asNode(record)?.rivers);
    if (!rivers?.attrs || rivers.groups) return;
    const groups = structuredClone(Styles.defaults.rivers.groups) as Record<string, ShapeNode>;
    Object.assign(groups.regular.attrs!, rivers.attrs);
    rivers.groups = groups;
    delete rivers.attrs;
  }

  /** v1.165.0 places the compass rose from a corner of the map; it was a transform, from the top left one */
  placeCompassRose(record: unknown): void {
    const compass = this.asNode(this.asNode(record)?.compass);
    const rose = this.asNode(this.asNode(compass?.groups)?.compassRose);
    if (!compass || !rose) return;
    const transform = rose.attrs?.transform ?? rose.options?.transform;
    delete rose.attrs;
    delete rose.options?.transform;
    const match = String(transform).match(/translate\(([-\d.]+)[ ,]+([-\d.]+)\) scale\(([\d.]+)\)/);
    if (!match) return;
    const [x, y, size] = match.slice(1).map(Number);
    compass.options = { corner: "top-left", x, y, size };
  }

  private asNode(value: unknown): ShapeNode | undefined {
    return typeof value === "object" && value !== null ? (value as ShapeNode) : undefined;
  }

  // a font size used to take any unit; the schema pins one per element, so the number keeps its value and
  // takes that unit: a label group is relative to the layer (which is 100px before the zoom), the rest absolute
  private fontSizeWithUnit(path: string[], value: string): string {
    const size = Number.parseFloat(value);
    if (!Number.isFinite(size)) return value;
    return `${size}${path[0] === "labels" && path[1] === "groups" ? "%" : "px"}`;
  }

  /** Convert every color-typed attr and option in a store record to hex, in place */
  private normalizeColorValues(record: unknown): void {
    const visit = (node: unknown, bag: boolean): void => {
      if (typeof node !== "object" || node === null) return;
      for (const [key, value] of Object.entries(node)) {
        if (typeof value === "object") {
          visit(value, key === "attrs" || key === "options");
          continue;
        }
        if (bag && typeof value === "string" && COLOR_KEYS.has(key)) {
          (node as Record<string, unknown>)[key] = toColorHex(value);
        }
      }
    };
    visit(record, false);
  }

  harvestAttributes(): Record<string, string[]> {
    const table: Record<string, string[]> = {};
    for (const [selector, route] of Object.entries(PRESET_ROUTES)) {
      const attrs = route.ownAttrs === false ? [] : this.attrKeysAt(route.path);
      table[selector] = [
        ...new Set([
          ...attrs,
          ...Object.keys(route.options ?? {}),
          ...Object.keys(route.rename ?? {}),
          ...(route.drop ?? [])
        ])
      ];
    }
    return table;
  }

  private attrKeysAt(path: string[]): string[] {
    const node = getPath(Styles.defaults, path) as { attrs?: object } | undefined;
    return node?.attrs ? Object.keys(node.attrs) : [];
  }

  // the attrs at a store path that accept null, i.e. may be harvested as "attribute not set"
  private nullableAttrsAt(path: string[]): string[] {
    let node: unknown = stylesSchema;
    for (const key of [...path, "attrs"]) node = this.asZodObject(node)?.shape?.[key];
    const shape = this.asZodObject(node)?.shape;
    if (!shape) return [];
    return Object.keys(shape).filter(attr => shape[attr].safeParse(null).success);
  }

  private asZodObject(value: unknown): { shape?: Record<string, z.ZodType> } | undefined {
    return typeof value === "object" && value !== null ? (value as { shape?: Record<string, z.ZodType> }) : undefined;
  }

  // the group a child route hangs off: #sea_island's is #coastline, #landHeights' is #terrs
  private layerElementFor(route: PresetRoute, root: ParentNode): Element | null {
    if (route.path.length < 2) return null;
    const layer = Layers.all.find(({ id }) => id === route.path[0]);
    return layer ? root.querySelector(`#${this.legacyGroupId(layer)}`) : null;
  }

  // v1.145-1.147 saved maps with the layer styling stripped out; `preset` is the map's style preset record
  restoreStrippedLayerStyles(svg: LegacySvg, preset: Record<string, unknown>): void {
    const isBareGroup = (group: Element, declared: Record<string, string> = {}): boolean => {
      const ignored = new Set(["id", "style", "data-layer", "data-group", ...Object.keys(declared)]);
      return Array.from(group.attributes).every(attribute => ignored.has(attribute.name));
    };

    const restore = (
      id: string,
      style: Record<string, string | number | null> | undefined,
      declared?: Record<string, string>
    ): void => {
      const group = svg.getElementById(id);
      if (!style || group?.tagName !== "g" || !isBareGroup(group, declared)) return;

      for (const [name, value] of Object.entries(style)) {
        if (value === null || value === "null") continue;
        if (id === "terrain" && ["set", "size", "density"].includes(name)) continue;
        group.setAttribute(name, String(value));
      }
    };

    for (const layer of Layers.all) {
      restore(
        this.legacyGroupId(layer),
        this.presetBagFor(preset, `#${this.legacyGroupId(layer)}`),
        layer.params.attrs
      );
      for (const child of layer.children) {
        restore(
          child.id,
          this.presetBagFor(preset, `#${child.id}`, `#${this.legacyGroupId(layer)} > #${child.id}`),
          child.attrs
        );
      }
      for (const id of LEGACY_LAYER_CHILDREN[layer.id] ?? []) {
        restore(id, this.presetBagFor(preset, `#${id}`, `#${this.legacyGroupId(layer)} > #${id}`));
      }
    }
  }

  /** The svg group id a saved map gives a layer */
  legacyGroupId(layer: { id: LayerId }): string {
    return LEGACY_GROUP_IDS[layer.id] ?? layer.id;
  }

  /** A legacy '#'-keyed preset carries the attr bag directly; a store-format preset (every system
   * preset since v1.150) resolves through the same selector route table the preset upgrader uses */
  presetBagFor(
    preset: Record<string, unknown>,
    ...selectors: string[]
  ): Record<string, string | number | null> | undefined {
    for (const selector of selectors) {
      if (!this.isStoreStyles(preset)) {
        const bag = preset[selector];
        if (bag) return bag as Record<string, string | number | null>;
        continue;
      }
      const route = this.routeFor(selector);
      const node = route && (getPath(preset, route.path) as { attrs?: Record<string, string | number | null> });
      if (node?.attrs) return node.attrs;
    }
    return undefined;
  }

  isStoreStyles(json: unknown): boolean {
    return typeof json === "object" && json !== null && "map" in json;
  }

  private routeFor(selector: string): PresetRoute | undefined {
    if (selector in PRESET_ROUTES) return PRESET_ROUTES[selector];
    const label = selector.match(/^#labels > #(.+)$/);
    if (label) return { path: ["labels", "groups", label[1]], kind: "label" };
    const burg = selector.match(/^#burgIcons > g#(.+)$/);
    if (burg) return { path: ["burgIcons", "groups", burg[1], "groups", "icons"], kind: "burg" };
    const anchor = selector.match(/^#anchors > g#(.+)$/);
    if (anchor) return { path: ["burgIcons", "groups", anchor[1], "groups", "anchors"], kind: "anchor" };
    const routeGroup = selector.match(/^#routes > g#(.+)$/);
    if (routeGroup) return { path: ["routes", "groups", routeGroup[1]], kind: "route" };
    const lakeGroup = selector.match(/^#lakes > g#(.+)$/);
    if (lakeGroup)
      return PRESET_ROUTES[`#${lakeGroup[1]}`] ?? { path: ["lakes", "groups", lakeGroup[1]], kind: "lake" };
    const emblem = selector.match(/^#emblems > #(.+)$/);
    if (emblem) return { path: ["emblems", "groups", emblem[1]], options: { "data-size": "size" } };
    return undefined;
  }

  /** Older icon slots as references: each distinct inline image or URL becomes one custom icon */
  adoptLegacyIconSlots(
    slots: readonly { icon?: string }[],
    add = (picture: IconPicture) => CustomIcons.add(picture).id
  ): void {
    const images = new Map<string, string>();
    for (const slot of slots) {
      const value = slot.icon;
      if (!value) continue;
      if (!isImageIcon(value)) {
        slot.icon = this.legacyIconReference(value);
        continue;
      }
      let id = images.get(value);
      if (!id) {
        id = add({ kind: "image", content: value, viewBox: IMAGE_FRAME });
        images.set(value, id);
      }
      slot.icon = id;
    }
  }

  /** What an older icon slot value means as a reference: `#id` loses its `#`, other text becomes a glyph;
   * image URLs are the caller's, since they become custom icons */
  legacyIconReference(value: string): string {
    const trimmed = value.trim();
    const id = trimmed.startsWith("#") ? trimmed.slice(1) : trimmed;
    // text that only looks like an id stays text
    const isReference = Icons.glyphText(id) !== null || Icons.kind(id) === "custom" || this.isSetSymbol(id);
    return isReference ? id : Icons.glyph(trimmed);
  }

  /** whether a built-in set draws `id`, from a file or an alias; `setForId` only matches the prefix */
  private isSetSymbol(id: string): boolean {
    if (IconSets.fileOf(id)) return true;
    const set = IconSets.setForId(id);
    const aliases = set ? (IconSets.get(set).aliases?.(IconSets.files(set)) ?? []) : [];
    return aliases.some(({ name }) => IconSets.symbolId(set!, name) === id);
  }

  /** A custom lake group that lived only in the svg: its element attrs over the template (freshwater by default) */
  lakeGroupFromSvg(el: Element, template?: LakeGroupStyle): LakeGroupStyle {
    const attrs = Object.keys((template ?? Styles.defaults.lakes.groups.freshwater).attrs);
    return this.lakeGroupFromLegacy(this.harvestBag(el, attrs, []), template); // no nullables: an attr never carried keeps the template's
  }

  // a custom lake group: the template's attrs under whatever the legacy bag carries
  private lakeGroupFromLegacy(legacy: object, template: LakeGroupStyle = Styles.defaults.lakes.groups.freshwater) {
    const group = structuredClone(template) as LakeGroupStyle;
    const attrs = group.attrs as Record<string, unknown>;
    for (const [key, value] of Object.entries(legacy)) if (key in attrs) attrs[key] = this.coerceLegacyAttr(key, value);
    return group;
  }

  // a bare number for a string attr keeps its value as a string; a font size gets its unit in normalizeStyles
  private coerceLegacyAttr(key: string, value: unknown): unknown {
    return ["stroke-dasharray", "font-size"].includes(key) && typeof value === "number"
      ? String(value)
      : this.coerce(value);
  }

  private coerce(v: unknown): unknown {
    return v === "null" ? null : v;
  }

  // a nullable schema attr the element does not carry becomes an explicit null, so a preset-nulled
  // attr round-trips as null instead of the seeded default; a non-nullable one is omitted, keeping
  // the default the schema demands. Options keep omit-means-default either way
  private harvestBag(
    el: Element,
    attrs: string[],
    nullableAttrs: string[] = attrs
  ): Record<string, string | number | null> {
    const bag: Record<string, string | number | null> = {};
    for (const attr of attrs) {
      const inline = (el as HTMLElement).style?.[attr as unknown as keyof CSSStyleDeclaration];
      const raw = typeof inline === "string" && inline ? inline : el.getAttribute(attr);
      if (raw !== null && raw !== undefined) {
        // the browser serializes a computed color as rgb(), the store keeps hex
        const value = this.harvestValue(raw);
        bag[attr] = COLOR_KEYS.has(attr) && typeof value === "string" ? toColorHex(value) : value;
      } else if (nullableAttrs.includes(attr)) bag[attr] = null;
    }
    return bag;
  }

  private harvestValue(value: string): string | number {
    if (value === "") return "";
    const n = Number(value);
    return Number.isNaN(n) ? value : n;
  }
}

export const StylesUpdate = new StylesUpdateService();
