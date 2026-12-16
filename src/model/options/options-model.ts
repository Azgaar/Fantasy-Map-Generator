// All app configuration options, options.map saved to `.map` file as settings; docs/architecture/configuration.md

import { DEFAULT_BATTLE_OPTIONS } from "@/data/battle-options";
import { getDefaultBiomeSet } from "@/data/biomes";
import { CULTURE_SETS } from "@/data/culture-sets";
import { clearEntityMultipliers } from "@/data/goods";
import { DEFAULT_DENSITY, getPointsNumber } from "@/data/graph-density";
import { heightmapTemplates } from "@/data/heightmap-templates";
import { DEFAULT_TRADE_ANIMATION } from "@/data/trade-animation-options";
import { DEFAULT_THREE_D } from "@/data/view-3d-options";
import { Labels } from "@/model/annotations/labels-generator";
import { DEFAULT_JITTER } from "@/model/graph/lattice";
import { adoptLegacyOptions } from "@/model/options/options-legacy";
import {
  AUTO_BURG_LIMIT,
  type MapData,
  mapSchema,
  type OptionsData,
  optionsSchema
} from "@/model/options/options-schema";
import { Pins } from "@/model/options/pins";
import { DEFAULT_WINDS } from "@/model/physical/climate/winds";
import { Coastline } from "@/model/physical/coastline-generator";
import { Coordinates } from "@/model/physical/coordinates";
import { Relief } from "@/model/physical/relief-generator";
import { Burgs } from "@/model/political/burgs-generator";
import { getDefaultMilitaryUnits } from "@/model/political/military-units";
import { Development } from "@/model/society/development-generator";
import { Transports } from "@/model/story/journeys/transports-generator";
import { LocalDB } from "@/services/local-db";
import { t } from "@/utils/i18n";
import { log } from "@/utils/logger";
import { notify } from "@/utils/notices";
import { rn } from "@/utils/number-utils";
import { deepMerge } from "@/utils/object-utils";
import { gauss, rand, rw } from "@/utils/probability-utils";
import { parseSections } from "@/utils/schema-utils";
import { OPTIONS_STORAGE_KEY, readStoredOptions } from "./options-storage";

declare global {
  /** what this browser wants, read bare across the app and replaced wholesale on restore */
  var options: OptionsData;
}

/** the sections that outgrow localStorage: this browser keeps them in IndexedDB */
export const ICONS_STORAGE_KEY = "fmg-custom-icons";
export const NAME_BASES_STORAGE_KEY = "fmg-namebases";
const DB_SECTIONS = { customIcons: ICONS_STORAGE_KEY, nameBases: NAME_BASES_STORAGE_KEY } as const;
type DbSection = keyof typeof DB_SECTIONS;
const DB_READ_TIMEOUT = 3000; // the IndexedDB helper never answers when the database cannot open
export const DEFAULT_THEME_COLOR = "#997787";
const SAVE_DELAY = 500;

const locale = () => (typeof navigator === "undefined" ? "" : navigator.language);
const isImperial = () => ["en-US", "en-GB"].includes(locale());

class OptionsModel {
  private saveTimer = 0;
  private dbRestored = new Set<DbSection>(); // none is written before its stored copy is read, or that copy would be lost
  private dbWritten: Partial<Record<DbSection, unknown[]>> = {};
  private iconsRevision = 0;
  private storageFullTold = false;

  /** A fresh browser's options: every value present, each from the module that owns it */
  getDefaultOptions(): OptionsData {
    return {
      map: {
        seed: "",
        graph: { width: 1280, height: 800, points: 10000, sampling: "square", jitter: DEFAULT_JITTER },
        geography: {
          mapSize: 100,
          latitude: 50,
          longitude: 50,
          coordinates: { latT: 180, latN: 90, latS: -90, lonT: 320, lonW: -160, lonE: 160 }
        },
        climate: {
          temperature: { equator: 27, northPole: -20, southPole: -25 },
          precipitation: 100,
          winds: DEFAULT_WINDS.map(wind => ({ ...wind })),
          monsoons: null,
          gyres: null,
          anomalies: []
        },
        cultures: { set: "world" },
        names: { mode: "semantic" },
        lore: { name: "", description: "", calendar: { year: 1000, month: 7, day: 15, era: "Era", eraShort: "E" } },
        units: {
          distance: { unit: isImperial() ? "mi" : "km", scale: 3 },
          area: { unit: "square" },
          height: { unit: isImperial() ? "ft" : "m", exponent: 2 },
          temperature: { unit: locale() === "en-US" ? "°F" : "°C" },
          money: { unit: "uncia" },
          population: { scale: 1000, urbanization: { rate: 1, density: 10 } }
        },
        style: { preset: "default" },
        burgs: { groups: Burgs.getDefaultGroups() },
        labels: { groups: Labels.getDefaultGroups() },
        military: { units: getDefaultMilitaryUnits() },
        transports: Transports.getDefaults(),
        eras: Development.getDefaultEras(),
        customIcons: [],
        goods: [],
        biomes: getDefaultBiomeSet(),
        nameBases: [],
        coastline: Coastline.getDefaultSettings(),
        relief: { rules: Relief.getDefaultRules() }
      },
      generation: {
        graph: { width: 1280, height: 800, density: DEFAULT_DENSITY, sampling: "square", jitter: DEFAULT_JITTER },
        geography: { mapSize: null, latitude: null, longitude: null },
        template: "",
        resolveDepressionsSteps: 250,
        lakeElevationLimit: 20,
        cultures: { limit: 12, set: "world", sizeVariety: 4, growthRate: 1 },
        states: { limit: 18, sizeVariety: 4, growthRate: 1 },
        provinces: { ratio: 20 },
        religions: { limit: 6 },
        burgs: { limit: 1000 }
      },
      app: {
        mode: null,
        notesPinned: false,
        emblems: { showAll: false, shape: "culture" },
        labels: { showAll: false },
        biomes: { mode: "whittaker" },
        climate: { mode: "annual" },
        heightmapEditor: { renderOcean: false, showDrainage: false, allowErosion: true },
        performance: { shapeRendering: "optimizeSpeed", stateHalos: false, viewportRedraw: "continuous" }, // "balance"
        onLoad: "random",
        debug: [],
        language: "",
        zoomExtent: { min: 1, max: 20 },
        viewport: null,
        autosave: { interval: 15, remind: true },
        ui: {
          size: null,
          tooltipSize: 14,
          themeColor: DEFAULT_THEME_COLOR,
          transparency: 5,
          assistant: "show",
          speakerVoice: ""
        },
        export: { pngResolution: 1, tiles: { cols: 8, rows: 8, scale: 1 } },
        trade: { animation: structuredClone(DEFAULT_TRADE_ANIMATION) },
        threeD: structuredClone(DEFAULT_THREE_D),
        battle: structuredClone(DEFAULT_BATTLE_OPTIONS)
      }
    };
  }

  /** Change the options and remember them */
  set(change: (config: OptionsData) => void): void {
    change(options);
    this.save();
  }

  /** Remember options changed in place, once the changes stop coming */
  save(): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.persist(), SAVE_DELAY);
  }

  /** The custom icons changed in place: remember them with the options */
  iconsChanged(): void {
    this.iconsRevision++;
    this.save();
  }

  /** Write the options to localStorage immediately, and the sections kept in IndexedDB when they changed */
  persist(): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = 0;
    const { customIcons, nameBases, viewOnly, ...map } = options.map; // view-only belongs to the loaded file, not this browser
    const { mode, ...app } = options.app; // an edit mode ends with the session
    for (const section of Object.keys(DB_SECTIONS) as DbSection[]) this.persistInDB(section);
    try {
      localStorage.setItem(OPTIONS_STORAGE_KEY, JSON.stringify({ ...options, map, app }));
    } catch (error) {
      this.failed(error, "options");
    }
  }

  private persistInDB(section: DbSection): void {
    const signature = this.signatureOf(section);
    const unchanged = signature.every((part, index) => part === this.dbWritten[section]?.[index]);
    if (!this.dbRestored.has(section) || unchanged || !LocalDB.isSupported()) return;
    this.dbWritten[section] = signature;
    LocalDB.set(DB_SECTIONS[section], options.map[section]).catch(error => {
      delete this.dbWritten[section]; // written again on the next save
      this.failed(error, section);
    });
  }

  // what tells a section's change: icons changed in place say so, bases are compared whole
  private signatureOf(section: DbSection): unknown[] {
    if (section === "customIcons") return [options.map.customIcons, this.iconsRevision];
    return [JSON.stringify(options.map.nameBases)];
  }

  /** A full storage keeps what it last held, and the .map file still holds the map's own: told once a session */
  private failed(error: unknown, what: string): void {
    const quota =
      error instanceof DOMException && ["QuotaExceededError", "NS_ERROR_DOM_QUOTA_REACHED"].includes(error.name);
    if (!quota) throw new Error(`Options: ${what} cannot be saved in this browser`, { cause: error });
    log.error(`Options: browser storage is full, ${what} are not saved`, error);
    if (this.storageFullTold) return;
    this.storageFullTold = true;
    const message = t(
      "Browser storage is full, so the latest settings are not kept in this browser. They are safe in the .map file: save the map to keep them"
    );
    notify(message, "error");
  }

  /** Boot, after `restore`: adopt the sections this browser keeps in IndexedDB, each item checked on its own */
  async fromIndexedDB(): Promise<void> {
    if (!LocalDB.isSupported()) return;
    await Promise.all((Object.keys(DB_SECTIONS) as DbSection[]).map(section => this.restoreSection(section)));
  }

  private async restoreSection(section: DbSection): Promise<void> {
    const unreadable = Symbol("unreadable");
    const timeout = new Promise<symbol>(resolve => setTimeout(() => resolve(unreadable), DB_READ_TIMEOUT));
    const stored = await Promise.race([LocalDB.get<unknown>(DB_SECTIONS[section]).catch(() => unreadable), timeout]);
    if (stored === unreadable) return; // then not written this session, so none that may be there are lost

    this.dbRestored.add(section);
    if (Array.isArray(stored)) {
      Object.assign(options.map, { [section]: mapSchema.shape[section].parse(stored) });
      this.dbWritten[section] = this.signatureOf(section);
    } else if (options.map[section].length) {
      this.persist(); // kept in localStorage by earlier versions: moved to IndexedDB
    }
  }

  /** Throw this browser's options away and start from the defaults: a reset, never a repair */
  reset(): void {
    options = this.getDefaultOptions();
    log.setDebug(options.app.debug);
    this.persist();
  }

  /** Boot: adopt what this browser kept from the last session, validated and repaired */
  restore(): void {
    this.dbRestored.clear(); // until `fromIndexedDB` reads them again
    const stored = readStoredOptions();

    const source = deepMerge(this.getDefaultOptions(), adoptLegacyOptions() ?? {});
    deepMerge(source, stored);

    options = parseSections<OptionsData>(optionsSchema, this.getDefaultOptions(), source, "Options.restore");
    delete options.map.viewOnly; // kept by earlier versions
    this.repairSets();
    this.setGraphSize(Pins.valueOr("mapWidth", window.innerWidth), Pins.valueOr("mapHeight", window.innerHeight));
    log.setDebug(options.app.debug);
    this.persist();
  }

  /** Resolve the next extent; an omitted size keeps the current request, including a loaded map's */
  setGraphSize(width?: number, height?: number): void {
    const { graph } = options.generation;

    graph.width = width ?? Pins.valueOr("mapWidth", graph.width);
    graph.height = height ?? Pins.valueOr("mapHeight", graph.height);

    // a hidden or headless tab reports no size, which would make a degenerate grid
    if (!(graph.width > 0)) graph.width = 1280;
    if (!(graph.height > 0)) graph.height = 800;
  }

  /** Establish new map settings */
  randomize(): void {
    const { generation } = options;
    const { graph, cultures, states, provinces, religions, burgs } = generation;

    // the slider holds a density step; the cell count it stands for is derived where it is used
    graph.density = Pins.rolls("points") ? DEFAULT_DENSITY : Pins.valueOr("points", graph.density);
    generation.resolveDepressionsSteps = Pins.valueOr("resolveDepressionsSteps", generation.resolveDepressionsSteps);
    generation.lakeElevationLimit = Pins.valueOr("lakeElevationLimit", generation.lakeElevationLimit);
    generation.geography = {
      mapSize: Pins.valueOr<number | null>("mapSize", null),
      latitude: Pins.valueOr<number | null>("latitude", null),
      longitude: Pins.valueOr<number | null>("longitude", null)
    };

    generation.template = Pins.rolls("template")
      ? this.randomTemplate()
      : Pins.valueOr("template", generation.template);
    states.limit = Pins.rolls("statesNumber") ? gauss(18, 5, 2, 30) : Pins.valueOr("statesNumber", states.limit);
    provinces.ratio = Pins.rolls("provincesRatio")
      ? gauss(20, 10, 20, 100)
      : Pins.valueOr("provincesRatio", provinces.ratio);
    burgs.limit = Pins.rolls("manors") ? AUTO_BURG_LIMIT : Pins.valueOr("manors", burgs.limit);
    religions.limit = Pins.rolls("religionsNumber")
      ? gauss(6, 3, 2, 10)
      : Pins.valueOr("religionsNumber", religions.limit);

    // one panel slider drives states and cultures alike, until the UI offers them separately
    const variety = Pins.rolls("sizeVariety") ? gauss(4, 2, 0, 10, 1) : Pins.valueOr("sizeVariety", states.sizeVariety);
    const growth = Pins.rolls("growthRate") ? rn(1 + Math.random(), 1) : Pins.valueOr("growthRate", states.growthRate);
    states.sizeVariety = cultures.sizeVariety = variety;
    states.growthRate = cultures.growthRate = growth;

    cultures.limit = Pins.rolls("cultures") ? gauss(12, 3, 5, 30) : Pins.valueOr("cultures", cultures.limit);
    cultures.set = Pins.rolls("culturesSet") ? this.randomCultureSet() : Pins.valueOr("culturesSet", cultures.set);
    this.capCultures();

    // keep the resolved seed, the active style preset and the user's definition sets
    const previous = options.map;
    const map = this.getDefaultOptions().map;
    map.seed = previous.seed;
    map.style = previous.style;
    map.burgs.groups = previous.burgs.groups;
    map.labels.groups = previous.labels.groups;
    map.military.units = previous.military.units;
    map.transports = previous.transports;
    map.eras = previous.eras;
    map.customIcons = previous.customIcons;
    map.coastline = previous.coastline;
    map.relief = previous.relief;
    map.goods = previous.goods;
    map.biomes = previous.biomes;
    map.nameBases = previous.nameBases;
    map.names = previous.names;
    clearEntityMultipliers(map.goods);

    // and the requests it consumes
    const { width, height, density, sampling, jitter } = graph;
    map.graph = { width, height, points: getPointsNumber(density), sampling, jitter };
    map.cultures.set = cultures.set;
    options.map = map;
    this.repairSets();

    const { climate, units, lore } = map;
    const { temperature } = climate;

    temperature.equator = Pins.rolls("temperatureEquator")
      ? gauss(27, 4, 20, 35, 0)
      : Pins.valueOr("temperatureEquator", temperature.equator);
    temperature.northPole = Pins.rolls("temperatureNorthPole")
      ? gauss(-20, 5, -40, 10, 0)
      : Pins.valueOr("temperatureNorthPole", temperature.northPole);
    temperature.southPole = Pins.rolls("temperatureSouthPole")
      ? gauss(-25, 5, -40, 10, 0)
      : Pins.valueOr("temperatureSouthPole", temperature.southPole);
    climate.precipitation = Pins.rolls("prec") ? gauss(170, 25, 5, 500) : Pins.valueOr("prec", climate.precipitation);
    units.distance.scale = Pins.rolls("distanceScale")
      ? gauss(3, 1, 1, 5)
      : Pins.valueOr("distanceScale", units.distance.scale);
    lore.calendar.year = Pins.rolls("year") ? rand(100, 2000) : Pins.valueOr("year", lore.calendar.year);

    // the pinned ones: `Lore.generate` names the rest, after the cultures
    lore.calendar.era = Pins.valueOr("era", lore.calendar.era);
    lore.calendar.eraShort = Pins.valueOr("eraShort", lore.calendar.eraShort);
    lore.name = Pins.valueOr("mapName", lore.name);
    units.distance.unit = Pins.valueOr("distanceUnit", units.distance.unit);
    units.area.unit = Pins.valueOr("areaUnit", units.area.unit);
    units.height.unit = Pins.valueOr("heightUnit", units.height.unit);
    units.height.exponent = Pins.valueOr("heightExponent", units.height.exponent);
    units.temperature.unit = Pins.valueOr("temperatureScale", units.temperature.unit);
    units.money.unit = Pins.valueOr("moneyUnit", units.money.unit);
    units.population.scale = Pins.valueOr("populationRate", units.population.scale);
    units.population.urbanization.rate = Pins.valueOr("urbanization", units.population.urbanization.rate);
    units.population.urbanization.density = Pins.valueOr("urbanDensity", units.population.urbanization.density);
  }

  /** A culture set holds a fixed number of cultures: the map cannot ask for more than it has */
  capCultures(): void {
    const { cultures } = options.generation;
    const max = CULTURE_SETS[cultures.set]?.max;
    if (max && cultures.limit > max) cultures.limit = max;
  }

  /** weighted by how good each template looks, so the common ones come up more often */
  private randomTemplate(): string {
    const probabilities: Record<string, number> = {};
    for (const [id, template] of Object.entries(heightmapTemplates)) probabilities[id] = template.probability || 0;
    return rw(probabilities);
  }

  private randomCultureSet(): string {
    return rw(Object.fromEntries(Object.entries(CULTURE_SETS).map(([id, set]) => [id, set.probability])));
  }

  /** Take the settings of a `.map` being opened */
  applyLoaded(json: unknown): void {
    const coordinates = (json as Partial<MapData> | null)?.geography?.coordinates;
    options.map = parseSections<MapData>(mapSchema, this.getDefaultOptions().map, json, "Options.applyLoaded");
    if (!mapSchema.shape.geography.shape.coordinates.safeParse(coordinates).success) Coordinates.calculate();
    this.repairSets();

    if (Pins.rolls("mapWidth")) options.generation.graph.width = options.map.graph.width;
    if (Pins.rolls("mapHeight")) options.generation.graph.height = options.map.graph.height;
  }

  /** A set the map's entities name by must never be empty: the module that owns it answers for it */
  private repairSets(): void {
    const { map } = options;
    const defaults = this.getDefaultOptions().map;
    if (!map.burgs.groups.length) map.burgs.groups = defaults.burgs.groups;
    if (!map.labels.groups.length) map.labels.groups = defaults.labels.groups;
    if (!map.military.units.length) map.military.units = defaults.military.units;
    if (!map.transports.length) map.transports = defaults.transports;
    if (!map.eras.length) map.eras = defaults.eras;
    if (!map.biomes.list.length) map.biomes = defaults.biomes;

    Burgs.ensureDefaultGroup(map.burgs.groups);
    Labels.restoreMissingTypes(map.labels.groups);
  }
}

export const Options = new OptionsModel();
