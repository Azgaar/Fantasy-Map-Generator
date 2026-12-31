// All app configuration options, options.map saved to `.map` file as settings; docs/architecture/configuration.md

import { z } from "zod";
import { BATTLE_SPEEDS, MAX_FORTUNE, PAUSE_EVENTS, type PauseEvent } from "@/data/battle-options";
import { BIOME_TYPES, BIOME_WATERS, type Biome } from "@/data/biomes";
import { CULTURE_SETS } from "@/data/culture-sets";
import { MAX_DENSITY, MIN_DENSITY } from "@/data/graph-density";
import { KOPPEN_CODES, type KoppenClass } from "@/data/koppen";
import { LANGUAGE_CODES } from "@/data/languages";
import { MAX_JITTER, SAMPLINGS } from "@/model/graph/lattice";
import { Icons } from "@/model/icons";
import { TECTONIC_LAYOUTS } from "@/model/physical/tectonics/plates";
import type { LayerId } from "@/renderers/layers/layers";
import type { Good } from "@/types/economy";
import type { HeraldicEmblem } from "@/types/emblems";
import type { NameBase } from "@/types/names";
import { DEBUG_MODES, log } from "@/utils/logger";
import { count, degrees, hexColor, ids, nonNegative, percent, positive, ratio } from "@/utils/schema-utils";

/** the burg request at its maximum stands for "as many burgs as the land supports" */
export const AUTO_BURG_LIMIT = 1000;

/** how the points of a coastline are joined */
export const COASTLINE_CURVES = ["default", "bundle", "catmullRom", "linear"] as const;

export const settlemakerTheme = z.enum([
  "medieval",
  "natural",
  "classic",
  "parchment",
  "blueprint",
  "bw",
  "ink",
  "night",
  "ancient",
  "colour",
  "simple"
]);

export const customIcon = z.strictObject({
  id: z.string().regex(/^custom-[\w-]+$/),
  kind: z.enum(["svg", "image"]),
  content: z.string(),
  viewBox: z.string().refine(viewBox => Icons.parseFrame(viewBox) !== null),
  coa: z.custom<HeraldicEmblem>(value => z.looseObject({ t1: z.string() }).safeParse(value).success).optional()
});

const good = z.custom<Good>(value => z.looseObject({ i: z.number().int(), name: z.string() }).safeParse(value).success);

const biome = z.custom<Biome>(
  value => z.looseObject({ i: z.number().int(), name: z.string(), color: z.string() }).safeParse(value).success
);

/** only what naming cannot do without: a base is the user's work, not to be lost for a detail */
const nameBase = z.custom<NameBase>(
  value =>
    z
      .looseObject({
        id: z.string().min(1),
        name: z.string(),
        length: z.tuple([z.number(), z.number()]),
        places: z.looseObject({ names: z.array(z.string()) })
      })
      .safeParse(value).success
);

/** a relief rule: which land cells it claims, and the relief it places there */
const reliefRule = z.strictObject({
  name: z.string(),
  height: z.strictObject({ min: percent.int(), max: percent.int() }),
  temperature: z.strictObject({ min: z.number().int().nullable(), max: z.number().int().nullable() }), // °C, null is open
  biomes: ids, // absent or empty claims every biome
  icons: z.record(z.string(), z.strictObject({ weight: positive, size: positive.optional() })),
  density: count.max(250),
  size: z.strictObject({ min: positive, max: positive }) // at the rule's lowest height, growing with height to max
});

/** where the map sits on the globe */
const geography = z.strictObject({
  mapSize: percent,
  latitude: percent,
  longitude: percent,
  coordinates: z.strictObject({
    latT: z.number().min(0).max(180),
    latN: z.number().min(-90).max(90),
    latS: z.number().min(-90).max(90),
    lonT: z.number().min(0).max(360),
    lonW: z.number().min(-180).max(180),
    lonE: z.number().min(-180).max(180)
  })
});

/** produced the per-cell temperature and precipitation, and re-derives them on change */
const prevailingWind = z.strictObject({ latitude: z.number().min(-90).max(90), direction: degrees });
const placedInput = z.strictObject({
  x: z.number(),
  y: z.number(),
  reach: positive,
  span: positive.optional(), // its reach east and west, where that is not the same
  strength: z.number().min(-100).max(100),
  off: z.boolean().optional(), // kept in its place, and left out of the climate
  replaces: z.tuple([z.number(), z.number()]).optional() // where the model placed the one it stands for
});
const anomaly = z.strictObject({
  x: z.number(),
  y: z.number(),
  reach: positive,
  temperature: z.number(), // °C
  precipitation: z.number(), // mm a year
  off: z.boolean().optional()
});
const climate = z.strictObject({
  temperature: z.strictObject({ equator: z.number(), northPole: z.number(), southPole: z.number() }),
  precipitation: nonNegative,
  winds: z.array(prevailingWind).min(1), // north to south
  // the user's monsoons and loops of current, changed or added: null while all are the model's own
  monsoons: z.array(placedInput.extend({ strength: percent })).nullable(),
  gyres: z.array(placedInput).nullable(),
  anomalies: z.array(anomaly)
});

/** names files, state history and battle reports; the description is the author's own note */
const lore = z.strictObject({
  name: z.string(),
  description: z.string(),
  calendar: z.strictObject({
    year: z.number().int(),
    month: z.number().int().min(1).max(12),
    day: z.number().int().min(1).max(31),
    era: z.string(),
    eraShort: z.string()
  })
});

/** the map's scale, and the author's presentation of it. Units may be named by the user */
const units = z.strictObject({
  distance: z.strictObject({ unit: z.string(), scale: positive }),
  area: z.strictObject({ unit: z.string() }),
  height: z.strictObject({ unit: z.string(), exponent: positive }),
  temperature: z.strictObject({ unit: z.string() }),
  money: z.strictObject({ unit: z.string() }),
  population: z.strictObject({
    scale: positive,
    urbanization: z.strictObject({ rate: nonNegative, density: positive })
  })
});

/**
 * The map's own configuration, and the whole of what a `.map` file stores in its settings block.
 * Saving writes this object and loading replaces it, so the two are the same shape by construction
 */
type PauseFlags = Record<PauseEvent, z.ZodBoolean>;
const between = (min: number, max: number) => z.number().int().min(min).max(max);
const battleSpeed = z.number().refine(speed => BATTLE_SPEEDS.includes(speed));
const battleCamera = z.enum(["follow", "field"]);

/** the numbers a battle is fought with, stored in its log too */
export const battleSettings = z
  .strictObject({
    maxBattalions: between(10, 200),
    minBattalions: between(2, 40),
    maxRounds: between(25, 1800),
    lullRounds: between(3, 60),
    orderRounds: between(1, 60),
    planTicks: between(30, 1200),
    fortune: z.number().min(0).max(MAX_FORTUNE)
  })
  .refine(({ maxBattalions, minBattalions }) => minBattalions <= maxBattalions, {
    message: "simulation.minBattalions must not exceed maxBattalions"
  });

/** the battle screen's choices; the simulation numbers are copied into each battle when it is set up */
const battle = z.strictObject({
  view: z.strictObject({ camera: battleCamera, speed: battleSpeed, log: z.boolean() }),
  rendering: z.strictObject({
    relief: z.enum(["hachures", "contours", "none"]),
    shade: z.boolean(),
    light: z.boolean(),
    heights: z.boolean(),
    woods: z.boolean(),
    props: z.boolean(),
    labels: z.boolean(),
    colors: z.enum(["sides", "states"]),
    icons: z.boolean(),
    flags: z.boolean(),
    health: z.boolean(),
    fallen: z.enum(["fade", "outline"]),
    arrows: z.boolean(),
    fire: z.boolean(),
    missiles: z.boolean(),
    clashes: z.boolean(),
    weather: z.boolean(),
    title: z.boolean(),
    scale: z.boolean(),
    north: z.boolean()
  }),
  playback: z.strictObject({
    step: z.enum(["tick", "round"]),
    pause: z.strictObject(Object.fromEntries(PAUSE_EVENTS.map(event => [event, z.boolean()])) as PauseFlags)
  }),
  simulation: battleSettings,
  export: z.strictObject({
    format: z.enum(["gif", "svg", "report"]),
    quality: z.enum(["low", "medium", "high"]),
    speed: battleSpeed,
    camera: battleCamera
  })
});

export const mapSchema = z.strictObject({
  seed: z.string(),
  graph: z.strictObject({
    width: positive,
    height: positive,
    points: positive,
    sampling: z.enum(SAMPLINGS), // the lattice the grid points sit on
    jitter: ratio.max(MAX_JITTER) // how far a grid point may move off its lattice slot
  }),
  geography,
  climate,
  cultures: z.strictObject({ set: z.enum(Object.keys(CULTURE_SETS) as [string, ...string[]]) }),
  names: z.strictObject({ mode: z.enum(["semantic", "chain", "pick"]) }),
  lore,
  units,
  style: z.strictObject({ preset: z.string().min(1) }),
  burgs: z.strictObject({
    settlemakerTheme: settlemakerTheme.optional().catch(undefined),
    groups: z.array(
      z.strictObject({
        name: z.string(),
        order: z.number(),
        active: z.boolean().optional(),
        isDefault: z.boolean().optional(),
        removed: z.boolean().optional(),
        min: nonNegative.optional(),
        max: nonNegative.optional(),
        percentile: percent.optional(),
        features: z.record(z.string(), z.boolean()).optional(),
        koppen: z.array(z.enum(KOPPEN_CODES)).optional(),
        states: ids,
        cultures: ids,
        religions: ids,
        preview: z.string().optional()
      })
    )
  }),
  labels: z.strictObject({
    groups: z.array(
      z.strictObject({
        name: z.string(),
        type: z.enum(["state", "province", "burg", "river", "route", "added"]),
        active: z.boolean().optional(),
        layerDependency: z
          .custom<LayerId>(value => typeof value === "string") // an id no layer has is no dependency
          .nullable()
          .optional(),
        zoom: z.strictObject({ min: nonNegative.nullable(), max: nonNegative.nullable() }),
        mode: z.enum(["auto", "short", "full"]).optional(),
        isDefault: z.boolean().optional()
      })
    )
  }),
  military: z.strictObject({
    units: z.array(
      z.strictObject({
        icon: z.string(),
        name: z.string(),
        rural: nonNegative,
        urban: nonNegative,
        crew: positive,
        attack: nonNegative,
        defense: nonNegative,
        speed: nonNegative,
        range: nonNegative,
        morale: nonNegative,
        type: z.string(),
        separate: z.number().int(),
        koppen: z.array(z.enum(KOPPEN_CODES)).optional(),
        states: ids,
        cultures: ids,
        religions: ids,
        goods: ids
      })
    )
  }),
  transports: z.array(
    z.strictObject({
      i: z.number().int(),
      name: z.string(),
      speed: nonNegative,
      domain: z.enum(["land", "water", "air", "stay"]),
      hoursPerDay: positive.max(24).optional(),
      icon: z.string().optional()
    })
  ),
  /** absent in older maps, which take the defaults */
  eras: z.preprocess(
    value => value ?? [],
    z.array(z.strictObject({ level: z.number().int().min(1).max(100), name: z.string().min(1) }))
  ),
  /** a broken icon is dropped on its own, so it never costs the map its other icons; absent in older maps */
  customIcons: z.preprocess(value => {
    if (!Array.isArray(value)) return [];
    const valid = value.filter(icon => customIcon.safeParse(icon).success);
    if (valid.length < value.length) log.warn(`Dropped ${value.length - valid.length} invalid custom icon(s)`);
    return valid;
  }, z.array(customIcon)),
  /** a broken good is dropped on its own; absent in older maps, which keep goods outside the settings */
  goods: z.preprocess(
    value => (Array.isArray(value) ? value.filter(item => good.safeParse(item).success) : []),
    z.array(good)
  ),
  /** a biome's id is its place: a broken one is marked removed, never dropped; broken rules and types are dropped and their biome kept.
   * The land and the water each need a biome. Absent in older maps, which keep biomes in a record */
  biomes: z.preprocess(
    value =>
      (Array.isArray(value) ? value : []).map((item, i): Biome => {
        if (!biome.safeParse(item).success)
          return {
            color: "#999999",
            habitability: 0,
            development: 0,
            iconsDensity: 0,
            icons: {},
            cost: 50,
            i,
            name: "Removed",
            removed: true
          };
        const { rules, types, ...rest } = item as Biome;
        return {
          ...rest,
          ...(z.array(z.enum(BIOME_TYPES)).min(1).safeParse(types).success && { types }),
          // the land the biome is given at generation: one rule or another; null is an open bound
          ...(z
            .array(
              z.strictObject({
                koppen: z
                  .array(z.enum(KOPPEN_CODES as [KoppenClass, ...KoppenClass[]]))
                  .min(1)
                  .optional(),
                height: z.tuple([z.number().nullable(), z.number().nullable()]).optional(),
                temp: z.tuple([z.number().nullable(), z.number().nullable()]).optional(), // °C of the year
                prec: z.tuple([z.number().nullable(), z.number().nullable()]).optional(), // mm a year
                water: z.array(z.enum(BIOME_WATERS)).min(1).optional()
              })
            )
            .min(1)
            .safeParse(rules).success && { rules })
        };
      }),
    z.array(biome).refine(set => {
      const living = set.filter(item => !item.removed);
      const water = living.filter(item => item.types?.includes("water")).length;
      return !set.length || (water > 0 && water < living.length);
    })
  ),
  /** a broken base is dropped on its own; absent in older maps, which keep bases outside the settings */
  nameBases: z.preprocess(
    value => (Array.isArray(value) ? value.filter(item => nameBase.safeParse(item).success) : []),
    z.array(nameBase)
  ),
  /** read at render time to build every feature outline */
  coastline: z.strictObject({
    enabled: z.boolean(),
    maxDepth: count,
    baseAmplitude: nonNegative,
    amplitudeDecay: nonNegative,
    minEdge: nonNegative,
    smoothThreshold: nonNegative,
    roughnessContrast: nonNegative,
    roughnessScale: nonNegative,
    lakeSmoothThreshMult: nonNegative,
    variant: count,
    curve: z.enum(["default", "bundle", "catmullRom", "linear"])
  }),
  relief: z.strictObject({ rules: z.array(reliefRule) }),
  viewOnly: z.boolean().optional()
});

const plate = z.strictObject({
  id: z.number().int().nonnegative(),
  x: ratio,
  y: ratio,
  angle: z.number(),
  speed: ratio,
  weight: ratio,
  continental: z.boolean()
});

/** what the Tectonics heightmap is built from */
const tectonics = z.strictObject({
  plates: count.min(3).max(20),
  continental: ratio, // share of the plates that carry land
  land: ratio, // share of the map
  mountains: z.number().min(0).max(2),
  roughness: ratio, // of the plate borders
  age: ratio, // 0 is young and sharp, 1 is old and worn
  layout: z.enum(["auto", ...TECTONIC_LAYOUTS]),
  edges: z.enum(["auto", "closed", "open"]), // whether land may run off the map
  customPlates: z.array(plate).min(1).optional() // plates placed by hand, taken instead of the rolled ones
});

export const optionsSchema = z.strictObject({
  /** what is true about the map on screen, and what a `.map` file stores */
  map: mapSchema,

  /** what to ask the generators for */
  generation: z.strictObject({
    /** the graph the next map is built on: its extent, and how finely it is divided */
    graph: z.strictObject({
      width: positive,
      height: positive,
      density: count.min(MIN_DENSITY).max(MAX_DENSITY), // the Points slider step
      sampling: z.enum(SAMPLINGS),
      jitter: ratio.max(MAX_JITTER)
    }),
    geography: z.strictObject({
      mapSize: geography.shape.mapSize.nullable(),
      latitude: geography.shape.latitude.nullable(),
      longitude: geography.shape.longitude.nullable()
    }), // null asks the generator to choose from the terrain and template
    template: z.string(), // ids include the user's own precreated heightmaps, so no enum
    tectonics: tectonics.nullable(), // null lets the map seed roll them
    lakeElevationLimit: nonNegative,
    cultures: z.strictObject({
      limit: count,
      set: z.enum(Object.keys(CULTURE_SETS) as [string, ...string[]]),
      sizeVariety: nonNegative,
      growthRate: nonNegative
    }),
    states: z.strictObject({ limit: count, sizeVariety: nonNegative, growthRate: nonNegative }),
    provinces: z.strictObject({ ratio: percent }),
    religions: z.strictObject({ limit: count }),
    burgs: z.strictObject({ limit: count }) // AUTO_BURG_LIMIT means "as many as the land supports"
  }),

  /** how the app itself behaves: applied at once, generating nothing, describing no map */
  app: z.strictObject({
    /** the map edit modes: while one is on, other editors, saving and regeneration stay off */
    mode: z
      .enum([
        "heightmap",
        "paint",
        "addState",
        "addReligion",
        "addCulture",
        "addProvince",
        "battle",
        "assignGoods",
        "addMarket",
        "annex",
        "wrap"
      ])
      .nullable(), // this session only: never stored
    notesPinned: z.boolean(),
    emblems: z.strictObject({ showAll: z.boolean(), shape: z.string().min(1) }),
    labels: z.strictObject({ showAll: z.boolean() }),
    legends: z.record(z.string(), z.strictObject({ x: z.number(), y: z.number(), dragged: z.boolean().optional() })), // where each box sits, by its title
    climate: z.strictObject({ mode: z.union([z.enum(["annual", "date"]), z.number().int().min(1).max(12)]) }), // the year, the current date or a month
    heightmapEditor: z.strictObject({ renderOcean: z.boolean(), showDrainage: z.boolean(), allowErosion: z.boolean() }),
    performance: z.strictObject({
      shapeRendering: z.enum(["geometricPrecision", "auto", "optimizeSpeed", "crispEdges"]),
      viewportRedraw: z.enum(["continuous", "settled"])
    }),
    onLoad: z.enum(["random", "lastSaved"]), // what the app does with no map asked for
    debug: z.array(z.enum(DEBUG_MODES)), // diagnostics on: they may draw or record more, never change the map file
    language: z.union([z.literal(""), z.enum(LANGUAGE_CODES)]), // the interface language, "" follows the browser
    zoomExtent: z.strictObject({ min: positive, max: positive }).refine(({ min, max }) => min <= max, {
      message: "zoomExtent.min must not exceed max"
    }),
    // the map window on screen. null until the user sets one: it then follows the browser window
    viewport: z.strictObject({ width: positive, height: positive }).nullable(),
    autosave: z.strictObject({ interval: count, remind: z.boolean() }), // interval in minutes, 0 is off
    ui: z.strictObject({
      size: positive.nullable(), // null until the user picks one: the interface follows the extent
      tooltipSize: positive,
      themeColor: hexColor,
      transparency: percent,
      assistant: z.enum(["show", "hide"]),
      speakerVoice: z.string() // the index into the browser's voice list, "" until one is picked
    }),
    export: z.strictObject({
      pngResolution: positive,
      tiles: z.strictObject({ cols: count.positive(), rows: count.positive(), scale: positive }),
      atlas: z.strictObject({
        paper: z.enum(["A4", "Letter"]),
        state: z.array(z.string()).nullable(),
        province: z.array(z.string()).nullable(),
        burg: z.array(z.string()).nullable()
      })
    }),
    trade: z.strictObject({
      animation: z.strictObject({
        concurrent: count.positive(),
        duration: positive,
        landDurationModifier: nonNegative,
        segmentChangePause: nonNegative,
        markerSize: positive
      })
    }),
    threeD: z.strictObject({
      scale: positive,
      lightness: ratio,
      shadow: ratio,
      sun: z.strictObject({ x: z.number(), y: z.number(), z: z.number() }),
      rotateMesh: z.number(),
      rotateGlobe: z.number(),
      skyColor: hexColor,
      waterColor: hexColor,
      sunColor: hexColor,
      extendedWater: z.boolean(),
      labels3d: z.boolean(),
      satellite: z.boolean(),
      wireframe: z.boolean(),
      // the globe texture multiplier is derived from the scale where it is read, never stored
      resolutionScale: positive,
      subdivide: z.boolean(),
      erosion: z.boolean(),
      erosionDetail: nonNegative,
      erosionStrength: nonNegative,
      erosionRiverDepth: nonNegative,
      erosionOctaves: count
    }),
    battle
  })
});

export type OptionsData = z.infer<typeof optionsSchema>;

/** What a `.map` file stores, and what every generator, renderer and editor reads */
export type MapData = z.infer<typeof mapSchema>;
export type ReliefRule = z.infer<typeof reliefRule>;
export type TectonicSettings = z.infer<typeof tectonics>;

// Stable lock ids use the same validators as the options they pin.
const generation = optionsSchema.shape.generation.shape;
export const pinSchemas: Record<string, z.ZodType> = {
  mapWidth: generation.graph.shape.width,
  mapHeight: generation.graph.shape.height,
  points: generation.graph.shape.density,
  template: generation.template,
  lakeElevationLimit: generation.lakeElevationLimit,
  statesNumber: generation.states.shape.limit,
  provincesRatio: generation.provinces.shape.ratio,
  manors: generation.burgs.shape.limit,
  religionsNumber: generation.religions.shape.limit,
  cultures: generation.cultures.shape.limit,
  culturesSet: generation.cultures.shape.set,
  sizeVariety: generation.states.shape.sizeVariety,
  growthRate: generation.states.shape.growthRate,
  mapName: lore.shape.name,
  year: lore.shape.calendar.shape.year,
  era: lore.shape.calendar.shape.era,
  eraShort: lore.shape.calendar.shape.eraShort,
  mapSize: geography.shape.mapSize,
  latitude: geography.shape.latitude,
  longitude: geography.shape.longitude,
  winds: climate.shape.winds,
  temperatureEquator: climate.shape.temperature.shape.equator,
  temperatureNorthPole: climate.shape.temperature.shape.northPole,
  temperatureSouthPole: climate.shape.temperature.shape.southPole,
  prec: climate.shape.precipitation,
  distanceUnit: units.shape.distance.shape.unit,
  distanceScale: units.shape.distance.shape.scale,
  areaUnit: units.shape.area.shape.unit,
  heightUnit: units.shape.height.shape.unit,
  heightExponent: units.shape.height.shape.exponent,
  temperatureScale: units.shape.temperature.shape.unit,
  moneyUnit: units.shape.money.shape.unit,
  populationRate: units.shape.population.shape.scale,
  urbanization: units.shape.population.shape.urbanization.shape.rate,
  urbanDensity: units.shape.population.shape.urbanization.shape.density
};
