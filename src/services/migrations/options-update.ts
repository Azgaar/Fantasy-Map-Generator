// Update the options an older version kept, in this browser or in a .map file, to the current shape

import { GOODS_DATA } from "@/data/goods";
import { compressKoppen, KOPPEN_CODES, type KoppenClass } from "@/data/koppen";
import { CustomIcons } from "@/model/icons";
import { OPTIONS_STORAGE_KEY, readStoredOptions } from "@/model/options/options-storage";
import { Coastline } from "@/model/physical/coastline-generator";
import { Relief } from "@/model/physical/relief-generator";
import { getDefaultMilitaryUnits, getUnitPower } from "@/model/political/military-units";
import type { LayerId } from "@/renderers/layers/layers";
import { compareVersions, VERSION } from "@/services/versioning";
import { log } from "@/utils/logger";
import { rn } from "@/utils/number-utils";
import { deepMerge } from "@/utils/object-utils";
import { safeParseJSON } from "@/utils/string-utils";
import { StylesUpdate } from "./styles-update";

type OldMapOptions = {
  climate?: { winds?: unknown; monsoons?: unknown; gyres?: unknown; anomalies?: unknown; [key: string]: unknown };
  lore?: { calendar?: { month?: number; day?: number; [key: string]: unknown }; [key: string]: unknown };
  labels?: { groups?: unknown; resizeOnZoom?: unknown };
  military?: { units?: unknown };
  burgs?: { groups?: unknown };
  graph?: { sampling?: unknown; jitter?: unknown; [key: string]: unknown };
  goods?: unknown;
  [key: string]: unknown;
};

type OldGood = {
  name?: unknown;
  biomeOutput?: Record<string, number>;
  koppenOutput?: Record<string, number>;
  multipliers?: { biome?: Record<string, number>; koppen?: Record<string, number> };
  distribution?: unknown;
};

/** the toggle a layer was named by before v1.144.0 */
export const LEGACY_LAYER_IDS: Record<string, LayerId> = {
  toggleTexture: "texture",
  toggleHeight: "heightmap",
  toggleLakes: "lakes",
  toggleBiomes: "biomes",
  toggleCells: "cells",
  toggleGrid: "grid",
  toggleCoordinates: "coordinates",
  toggleCompass: "compass",
  toggleRivers: "rivers",
  toggleRelief: "relief",
  toggleReligions: "religions",
  toggleCultures: "cultures",
  toggleStates: "states",
  toggleProvinces: "provinces",
  toggleZones: "zones",
  toggleBorders: "borders",
  toggleRoutes: "routes",
  toggleTemperature: "temperature",
  toggleIce: "ice",
  toggleGoods: "goods",
  toggleMarketsLayer: "markets",
  toggleTrade: "trade",
  togglePrecipitation: "precipitation",
  togglePopulation: "population",
  toggleEmblems: "emblems",
  toggleBurgIcons: "burgIcons",
  toggleLabels: "labels",
  toggleMilitary: "military",
  toggleMarkers: "markers",
  toggleRulers: "rulers",
  toggleScaleBar: "scaleBar",
  toggleVignette: "vignette"
};

/** the Köppen classes each default biome stood for; the marine and the wetland have none */
const BIOME_KOPPEN: Record<number, KoppenClass[]> = {
  1: ["BWh"],
  2: ["BWk"],
  3: ["Aw", "BSh"],
  4: ["BSk"],
  5: ["Am", "Aw", "Cwa"],
  6: ["Csa", "Csb", "Cwb", "Cfa", "Cfb", "Dsa", "Dsb", "Dwa", "Dwb", "Dfa", "Dfb"],
  7: ["Af", "Am"],
  8: ["Cfb", "Cfc"],
  9: ["Csc", "Cwc", "Cfc", "Dsc", "Dsd", "Dwc", "Dwd", "Dfc", "Dfd"],
  10: ["ET"],
  11: ["EF"]
};

// Before v1.152.0 every option had a localStorage key of its own
const ADOPTED_KEYS = [
  // preferences, one key per control
  "uiSize",
  "tooltipSize",
  "transparency",
  "themeColor",
  "speakerVoice",
  "azgaarAssistant",
  "viewportRedraw",
  "shapeRendering",
  "onloadBehavior",
  "emblemShape",
  "autosaveInterval",
  "pngResolution",
  "tileCols",
  "tileRows",
  "tileScale",
  "noReminder",
  "trade-animation",
  // the user's own definition sets, which seed every new map
  "military",
  "burg-groups",
  "options-labels",
  "options-transports",
  "coastline-settings"
] as const;

const DISCARDED_KEYS = [
  "mapWidth",
  "mapHeight",
  "points",
  "template",
  "resolveDepressionsSteps",
  "lakeElevationLimit",
  "cultures",
  "culturesSet",
  "statesNumber",
  "provincesRatio",
  "religionsNumber",
  "manors",
  "sizeVariety",
  "growthRate",
  "mapName",
  "year",
  "era",
  "seed",
  "mapSize",
  "latitude",
  "longitude",
  "temperatureEquator",
  "temperatureNorthPole",
  "temperatureSouthPole",
  "prec",
  "distanceScale",
  "distanceUnit",
  "heightUnit",
  "heightExponent",
  "areaUnit",
  "temperatureScale",
  "populationRate",
  "urbanization",
  "urbanDensity",
  "winds",
  "presetStyle"
] as const;

const OWN_KEYS: readonly string[] = [...ADOPTED_KEYS, ...DISCARDED_KEYS];

class OptionsUpdateService {
  /** Boot, before the options are restored: what this browser kept from an older version, updated where it is stored */
  updateStored(version: string | null): void {
    const adopted = this.adoptOwnKeys();
    if (!adopted && !compareVersions(version, VERSION).isOlder) return;

    // keys of their own were last written before v1.152.0, whatever version the browser names
    const from = adopted && !compareVersions(version, "1.152.0").isOlder ? "1.151.0" : (version as string);
    const isOlderThan = (tag: string) => compareVersions(from, tag).isOlder;

    const stored = deepMerge(adopted ?? {}, readStoredOptions()); // what the browser stored since wins
    const { map } = stored;
    if (this.isRecord(map)) {
      this.updateMap(map, from);
      if (isOlderThan("1.154.0")) this.adoptUnitImages(map);
      if (isOlderThan("1.155.0")) delete map.viewOnly; // v1.155.0 keeps view-only with the loaded file, out of the browser
    }
    if (isOlderThan("1.165.0")) this.adoptLegendPositions(stored);
    localStorage.setItem(OPTIONS_STORAGE_KEY, JSON.stringify(stored));
  }

  /** The settings of a map made by an older version, a file's or this browser's: every change to their shape is made here */
  updateMap(map: OldMapOptions, version: string): void {
    const isOlderThan = (tag: string) => compareVersions(version, tag).isOlder;
    const { climate, lore, labels, military, burgs, graph, goods, coastline } = map;

    if (isOlderThan("1.4.0")) {
      // v1.4.0 gave the units icons, and a power of their own
      const icons: Record<string, string> = {
        naval: "🌊",
        ranged: "🏹",
        mounted: "🐴",
        machinery: "💣",
        armored: "🐢",
        aviation: "🦅",
        magical: "🔮"
      };
      for (const unit of this.toRecords(military?.units)) {
        unit.icon ||= icons[unit.type as string] ?? "⚔️";
        if (unit.power === undefined && unit.attack === undefined) unit.power = unit.crew;
      }
    }

    if (isOlderThan("1.144.0")) {
      // v1.144.0 names a layer by its id, not by its toggle
      for (const group of this.toRecords(labels?.groups)) {
        const layer = group.layerDependency;
        if (typeof layer === "string" && Object.hasOwn(LEGACY_LAYER_IDS, layer))
          group.layerDependency = LEGACY_LAYER_IDS[layer];
      }
    }

    if (isOlderThan("1.152.0")) {
      // older editors kept the id filters of a burg group as comma-separated text
      for (const group of this.toRecords(burgs?.groups)) {
        for (const key of ["states", "cultures", "religions"]) {
          const filter = group[key];
          if (typeof filter !== "string") continue;
          group[key] = filter
            .split(",")
            .filter(id => id.trim())
            .map(Number);
        }
      }

      // the old font-size formula could save negative zoom bounds
      for (const { zoom } of this.toRecords(labels?.groups)) {
        if (!this.isRecord(zoom)) continue;
        for (const key of ["min", "max"]) if ((zoom[key] as number) < 0) zoom[key] = 0;
      }
    }

    if (isOlderThan("1.154.0")) {
      // v1.154.0 sizes the zoomed layers' fonts with the zoom always, and turned the fixed hills and mountains into rules
      if (labels) delete labels.resizeOnZoom;
      map.relief ??= { rules: Relief.getDefaultRules() };
    }

    if (isOlderThan("1.155.0") && graph) {
      // v1.155.0 added the grid samplings: older maps sit on the jittered square lattice
      graph.sampling ??= "square";
      graph.jitter ??= 0.9;
    }

    // v1.159.0 split the single power of a unit into traits
    if (isOlderThan("1.159.0") && military && Array.isArray(military.units))
      military.units = military.units.map(unit => this.splitUnitPower(unit));

    if (isOlderThan("1.163.0")) {
      // v1.163.0 reworks the climate: the six 30° wind tiers become prevailing winds, the calendar gets a day
      if (climate) {
        const winds = climate.winds;
        if (Array.isArray(winds) && winds.length === 6 && winds.every(wind => typeof wind === "number"))
          climate.winds = [75, 45, 15, -15, -45, -75].map((latitude, tier) => ({
            latitude,
            direction: ((winds[tier] % 360) + 360) % 360
          }));
        climate.monsoons ??= null;
        climate.gyres ??= null;
        climate.anomalies ??= [];
      }
      if (lore?.calendar) {
        lore.calendar.month ??= 7; // 15 July: the day the old climate stood for
        lore.calendar.day ??= 15;
      }

      // v1.163.0: military units, burg groups and goods name Köppen classes, not biome ids
      for (const limited of [...this.toRecords(military?.units), ...this.toRecords(burgs?.groups)]) {
        const koppen = this.toKoppen(limited.biomes);
        if (koppen.length) limited.koppen = koppen;
        delete limited.biomes;
      }
      for (const good of this.toRecords(goods) as OldGood[]) {
        const preset = GOODS_DATA.find(({ name }) => name === good.name); // a default good takes its new rules
        if (good.biomeOutput) good.koppenOutput = preset ? preset.koppenOutput : this.toKoppenRecord(good.biomeOutput);
        delete good.biomeOutput;
        if (good.multipliers?.biome) good.multipliers.koppen = this.toKoppenRecord(good.multipliers.biome);
        delete good.multipliers?.biome;
        if (typeof good.distribution === "string" && /\bbiome\(/.test(good.distribution))
          good.distribution =
            preset?.distribution ??
            good.distribution.replace(/\bbiome\(([^)]*)\)/g, (_, ids: string) => {
              const classes = compressKoppen(this.toKoppen(ids));
              return `koppen(${classes.map(name => `"${name}"`).join(", ")})`;
            });
      }
    }

    // v1.163.2 lets a coastline be drawn with other curves
    if (isOlderThan("1.163.2") && this.isRecord(coastline)) coastline.curve ??= "default";
  }

  /** v1.165.0 keeps where the legend boxes sit in the options, not with the dialogs */
  private adoptLegendPositions(stored: Record<string, unknown>): void {
    const positions = safeParseJSON(localStorage.getItem("fmg-dialog-state") ?? "")?.legend?.legend;
    if (!this.isRecord(positions)) return;
    stored.app ??= {};
    (stored.app as Record<string, unknown>).legends ??= positions;
  }

  /** The options kept under keys of their own, as one options object in the shape of their day; the keys are removed */
  private adoptOwnKeys(): Record<string, unknown> | null {
    if (!OWN_KEYS.some(key => localStorage.getItem(key) !== null)) return null;
    log.warn("Adopting the options kept before v1.152.0");

    const adopted: Record<string, unknown> = {};

    /** the old key on the left, where it lands on the right - the whole of the mapping */
    const put = (path: string, value: unknown) => {
      const keys = path.split(".");
      let node = adopted;
      for (const key of keys.slice(0, -1)) {
        node[key] ??= {};
        node = node[key] as Record<string, unknown>;
      }
      node[keys.at(-1) as string] = value;
    };

    // an empty value carries no more information than a missing one: that world stored "" for any
    // control the user had left blank, and Number("") is 0, not "nothing"
    const read = (key: string) => localStorage.getItem(key) || null;
    const num = (key: string, path: string) => {
      const stored = read(key);
      if (stored === null) return;
      const value = Number(stored);
      if (Number.isFinite(value)) put(path, value);
    };
    const str = (key: string, path: string) => {
      const stored = read(key);
      if (stored !== null) put(path, stored);
    };
    const json = (key: string, take: (parsed: unknown) => void) => {
      const stored = read(key);
      if (stored === null) return;
      try {
        take(JSON.parse(stored));
      } catch {
        log.warn(`Old "${key}" is not valid JSON, dropped`);
      }
    };

    num("uiSize", "app.ui.size");
    num("tooltipSize", "app.ui.tooltipSize");
    num("transparency", "app.ui.transparency");
    str("themeColor", "app.ui.themeColor");
    str("speakerVoice", "app.ui.speakerVoice");
    str("azgaarAssistant", "app.ui.assistant");
    str("shapeRendering", "app.performance.shapeRendering");
    str("viewportRedraw", "app.performance.viewportRedraw");
    str("onloadBehavior", "app.onLoad");
    str("emblemShape", "app.emblems.shape");
    num("autosaveInterval", "app.autosave.interval");
    num("pngResolution", "app.export.pngResolution");
    num("tileCols", "app.export.tiles.cols");
    num("tileRows", "app.export.tiles.rows");
    num("tileScale", "app.export.tiles.scale");
    if (read("noReminder")) put("app.autosave.remind", false);
    json("trade-animation", parsed => put("app.trade.animation", parsed));
    json("military", parsed => put("map.military.units", parsed));
    json("burg-groups", parsed => put("map.burgs.groups", parsed));
    json("options-labels", parsed => put("map.labels.groups", (parsed as { groups?: unknown })?.groups));
    json("options-transports", parsed => put("map.transports", parsed));
    json("coastline-settings", parsed =>
      put("map.coastline", { ...Coastline.getDefaultSettings(), ...(parsed as object) })
    );

    for (const key of OWN_KEYS) localStorage.removeItem(key);
    return adopted;
  }

  /** A unit saved with a single power gets the traits of the default unit of its type, else of infantry, scaled to keep that power */
  private splitUnitPower(value: unknown): unknown {
    if (!value || typeof value !== "object" || !("power" in value)) return value;
    const { power, ...unit } = value as Record<string, unknown>;
    if ("attack" in unit) return unit;
    const defaults = getDefaultMilitaryUnits();
    const model = defaults.find(({ type }) => type === unit.type) ?? defaults.find(({ type }) => type === "melee")!;
    const { attack, defense, speed, range, morale } = model;
    const scale = Math.max(Number(power) || 0, 0) / getUnitPower(model);
    return { ...unit, attack: rn(attack * scale, 2), defense: rn(defense * scale, 2), speed, range, morale };
  }

  /** values by biome id as values by Köppen class; a class of two biomes takes the larger */
  private toKoppenRecord(byBiome: Record<string, number>): Record<string, number> {
    const byClass: Record<string, number> = {};
    for (const [id, value] of Object.entries(byBiome))
      for (const code of this.toKoppen(id)) byClass[code] = Math.max(byClass[code] ?? value, value);
    return byClass;
  }

  /** biome ids, a list or the comma string older editors kept, as Köppen classes */
  private toKoppen(biomeIds: unknown): KoppenClass[] {
    const classes = new Set(
      String(biomeIds ?? "")
        .split(",")
        .flatMap(id => BIOME_KOPPEN[+id] ?? [])
    );
    return KOPPEN_CODES.filter(code => classes.has(code));
  }

  /** v1.154.0 made a unit's icon a reference: text draws as a glyph, an image becomes a custom icon of this browser.
   * A file's units are adopted with its other icon slots, by the map update */
  private adoptUnitImages(map: OldMapOptions): void {
    const icons: unknown[] = Array.isArray(map.customIcons) ? map.customIcons : [];
    const units = this.toRecords(map.military?.units).filter(unit => typeof unit.icon === "string");
    StylesUpdate.adoptLegacyIconSlots(units as { icon: string }[], picture => {
      const id = CustomIcons.newId();
      icons.push({ ...picture, id });
      return id;
    });
    if (icons.length) map.customIcons = icons;
  }

  private toRecords(list: unknown) {
    return Array.isArray(list) ? list.filter(item => this.isRecord(item)) : [];
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }
}

export const OptionsUpdate = new OptionsUpdateService();
