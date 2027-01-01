// Interface names for ids the data stores in English: a select shows the label, keeps the id as its value

import type { Expense } from "@/data/expenses";
import type { LabelType } from "@/model/annotations/labels-generator";
import type { AtlasPart } from "@/model/atlas";
import type { ProsperityLevel } from "@/model/economy/prosperity";
import type { Sampling } from "@/model/graph/lattice";
import type { BattleType, Command } from "@/model/political/battle/battle-rules";
import type { Period } from "@/model/political/battle/time";
import type { Condition, Weather } from "@/model/political/battle/weather";
import type { TransportDomain } from "@/model/story/journeys/transports-generator";
import type { DemandCategory } from "@/types/economy";
import type { Pattern } from "@/types/names";
import { t } from "@/utils/i18n";

export const FEATURE_SUBTYPE_LABELS: Record<string, string> = {
  continent: t("Continent"),
  island: t("Island"),
  isle: t("Isle"),
  lake_island: t("Lake island"),
  freshwater: t("Freshwater lake"),
  salt: t("Salt lake"),
  dry: t("Dry lake"),
  sinkhole: t("Sinkhole lake"),
  frozen: t("Frozen lake"),
  lava: t("Lava lake"),
  ocean: t("Ocean"),
  sea: t("Sea"),
  gulf: t("Gulf"),
  lake: t("Lake")
};

export const LABEL_TYPE_LABELS: Record<LabelType, string> = {
  state: t("State"),
  province: t("Province"),
  burg: t("Burg"),
  river: t("River"),
  route: t("Route"),
  added: t("Added")
};

export const LABEL_MODE_LABELS: Record<string, string> = { auto: t("Auto"), short: t("Short"), full: t("Full") };

export const RELIGION_EXPANSION_LABELS: Record<string, string> = {
  global: t("global"),
  state: t("state"),
  culture: t("culture")
};

export const RELIGION_TYPE_LABELS: Record<string, string> = {
  Folk: t("Folk"),
  Organized: t("Organized"),
  Cult: t("Cult"),
  Heresy: t("Heresy")
};

export const CULTURE_TYPE_LABELS: Record<string, string> = {
  Generic: t("Generic"),
  Hunting: t("Hunting"),
  Highland: t("Highland"),
  River: t("River"),
  Lake: t("Lake"),
  Naval: t("Naval"),
  Nomadic: t("Nomadic")
};

export const TRANSPORT_DOMAIN_LABELS: Record<TransportDomain, string> = {
  land: t("land"),
  water: t("water"),
  air: t("air"),
  stay: t("stay")
};

export const SHIELD_LABELS: Record<string, string> = {
  heater: t("Heater"),
  spanish: t("Spanish"),
  french: t("French"),
  horsehead: t("Horsehead"),
  horsehead2: t("Horsehead Edgy"),
  polish: t("Polish"),
  hessen: t("Hessen"),
  swiss: t("Swiss"),
  boeotian: t("Boeotian"),
  roman: t("Roman"),
  kite: t("Kite"),
  oldFrench: t("Old French"),
  renaissance: t("Renaissance"),
  baroque: t("Baroque"),
  targe: t("Targe"),
  targe2: `${t("Targe")} 2`,
  pavise: t("Pavise"),
  wedged: t("Wedged"),
  embowed: t("Embowed"),
  flag: t("Flag"),
  pennon: t("Pennon"),
  guidon: t("Guidon"),
  banner: t("Banner"),
  dovetail: t("Dovetail"),
  gonfalon: t("Gonfalon"),
  pennant: t("Pennant"),
  round: t("Round"),
  oval: t("Oval"),
  vesicaPiscis: t("Vesica Piscis"),
  square: t("Square"),
  diamond: t("Diamond"),
  hexagon: t("Hexagon"),
  no: t("No shield"),
  fantasy1: `${t("Fantasy")} 1`,
  fantasy2: `${t("Fantasy")} 2`,
  fantasy3: `${t("Fantasy")} 3`,
  fantasy4: `${t("Fantasy")} 4`,
  fantasy5: `${t("Fantasy")} 5`,
  noldor: t("Noldor"),
  gondor: t("Gondor"),
  easterling: t("Easterling"),
  erebor: t("Erebor"),
  ironHills: t("Iron Hills"),
  urukHai: t("UrukHai"),
  moriaOrc: t("Moria Orc")
};

export const HEIGHTMAP_SCHEME_LABELS: Record<string, string> = {
  bright: t("Bright"),
  light: t("Light"),
  natural: t("Natural"),
  green: t("Green"),
  olive: t("Olive"),
  livid: t("Livid"),
  monochrome: t("Monochrome")
};

export const STYLE_PRESET_LABELS: Record<string, string> = {
  default: t("Default"),
  ink: t("Ink"),
  ancient: t("Ancient"),
  cinderwood: t("Cinderwood"),
  clean: t("Clean"),
  atlas: t("Atlas"),
  light: t("Light"),
  pale: t("Pale"),
  watercolor: t("Watercolor"),
  frostbite: t("Frostbite"),
  gloom: t("Gloom"),
  darkSeas: t("Dark Seas"),
  cyberpunk: t("Cyberpunk"),
  night: t("Night"),
  monochrome: t("Monochrome"),
  manuscript: t("Manuscript"),
  mosaic: t("Mosaic"),
  stainedGlass: t("Stained Glass"),
  terracotta: t("Terracotta"),
  comic: t("Comic"),
  blueprint: t("Blueprint"),
  chalkboard: t("Chalkboard"),
  notebook: t("Notebook"),
  granite: t("Granite"),
  deco: t("Deco"),
  blossom: t("Blossom"),
  porcelain: t("Porcelain"),
  paperCut: t("Paper Cut"),
  embroidery: t("Embroidery"),
  starlight: t("Starlight")
};

export const PREVIEW_STYLE_LABELS: Record<string, string> = {
  natural: t("Natural"),
  medieval: t("Medieval"),
  classic: t("Classic"),
  parchment: t("Parchment"),
  blueprint: t("Blueprint"),
  bw: t("Monochrome"),
  ink: t("Ink"),
  night: t("Night"),
  ancient: t("Ancient"),
  colour: t("Color"),
  simple: t("Simple"),
  vivid: t("Vivid"),
  modern: t("Modern"),
  sand: t("Sand"),
  cold: t("Cold", { context: "style" }),
  minimal: t("Minimal", { context: "style" })
};

export const ATLAS_LABELS: Record<AtlasPart, string> = {
  note: t("Note"),
  arms: t("Coats of arms"),
  preview: t("Burg preview"),
  mapProvinces: t("Provinces on map"),
  locator: t("Locator map"),
  scale: t("Scale bar"),
  veil: t("Dim other lands"),
  tint: t("Paper tint"),
  states: t("States"),
  provinces: t("Provinces"),
  cultures: t("Cultures"),
  religions: t("Religions"),
  population: t("Population"),
  elevation: t("Elevation"),
  biomes: t("Biomes"),
  koppen: t("Köppen"),
  development: t("Development"),
  prosperity: t("Prosperity"),
  goods: t("Goods"),
  markets: t("Markets"),
  temperature: t("Temperature"),
  precipitation: t("Precipitation"),
  people: t("People"),
  general: t("General"),
  diplomacy: t("Diplomacy"),
  military: t("Military"),
  land: t("Land"),
  burgs: t("Burgs"),
  economy: t("Economy"),
  output: t("Goods made"),
  bought: t("Goods bought"),
  trade: t("Trade"),
  climate: t("Climate"),
  rivers: t("Rivers"),
  markers: t("Markers"),
  events: t("Chronicle")
};

export const DEMAND_CATEGORY_LABELS: Record<DemandCategory, string> = {
  food: t("food"),
  utilities: t("utilities"),
  construction: t("construction"),
  military: t("military"),
  luxury: t("luxury")
};

export const EXPENSE_LABELS: Record<Expense, string> = {
  court: t("Court and clergy"),
  administration: t("Administration"),
  infrastructure: t("Infrastructure"),
  military: t("Military")
};

export const PROSPERITY_LEVEL_LABELS: Record<ProsperityLevel, string> = {
  Desolate: t("Desolate"),
  Destitute: t("Destitute"),
  Poor: t("Poor"),
  Modest: t("Modest"),
  Comfortable: t("Comfortable"),
  Thriving: t("Thriving"),
  Affluent: t("Affluent"),
  Opulent: t("Opulent"),
  Splendid: t("Splendid"),
  Peerless: t("Peerless")
};

const ERA_LABELS: Record<string, string> = {
  Paleolithic: t("Paleolithic"),
  Mesolithic: t("Mesolithic"),
  Neolithic: t("Neolithic"),
  "Copper Age": t("Copper Age"),
  "Bronze Age": t("Bronze Age"),
  "Late Bronze Age": t("Late Bronze Age"),
  "Iron Age": t("Iron Age"),
  "Classical Age": t("Classical Age"),
  "Late Antiquity": t("Late Antiquity"),
  "Early Middle Ages": t("Early Middle Ages"),
  "High Middle Ages": t("High Middle Ages"),
  "Commercial Revolution": t("Commercial Revolution"),
  "Late Middle Ages": t("Late Middle Ages"),
  Renaissance: t("Renaissance"),
  "Age of Discovery": t("Age of Discovery"),
  "Scientific Revolution": t("Scientific Revolution"),
  Enlightenment: t("Enlightenment"),
  "Industrial Revolution": t("Industrial Revolution"),
  "Machine Age": t("Machine Age"),
  "Space Age": t("Space Age"),
  "Post-human": t("Post-human")
};

/** the map's SVG filters, by element id */
export const FILTER_LABELS: Record<string, string> = {
  blurFilter: `${t("Blur")} 0.2`,
  blur1: `${t("Blur")} 1`,
  blur3: `${t("Blur")} 3`,
  blur5: `${t("Blur")} 5`,
  blur7: `${t("Blur")} 7`,
  blur10: `${t("Blur")} 10`,
  splotch: t("Splotch"),
  bluredSplotch: t("Blurred Splotch"),
  dropShadow: `${t("Shadow")} 2`,
  dropShadow01: `${t("Shadow")} 0.1`,
  dropShadow05: `${t("Shadow")} 0.5`,
  outline: t("Outline"),
  pencil: t("Pencil"),
  sketch: t("Sketch"),
  chalk: t("Chalk"),
  crayon: t("Crayon"),
  glass: t("Glass"),
  embroidery: t("Embroidery"),
  turbulence: t("Turbulence"),
  "filter-grayscale": t("Grayscale"),
  "filter-sepia": t("Sepia"),
  "filter-dingy": t("Dingy"),
  "filter-tint": t("Tint"),
  paper: t("Paper"),
  crumpled: t("Crumpled")
};

export const VIGNETTE_PRESET_LABELS: Record<string, string> = {
  default: t("Default"),
  neon: t("Neon"),
  smoke: t("Smoke"),
  wound: t("Wound"),
  paper: t("Paper"),
  granite: t("Granite"),
  spotlight: t("Spotlight")
};

/** Icon picker category names: the emoji themes and the built-in set groups, keyed by their English name */
export const ICON_GROUP_LABELS: Record<string, string> = {
  "War & power": t("War & power"),
  "Magic & myth": t("Magic & myth"),
  "Faith & signs": t("Faith & signs"),
  "Shapes & colors": t("Shapes & colors"),
  "Places & travel": t("Places & travel"),
  "Crafts & tools": t("Crafts & tools"),
  "Trade & treasure": t("Trade & treasure"),
  "Arts & leisure": t("Arts & leisure"),
  "Sky & weather": t("Sky & weather"),
  "Reptiles & bugs": t("Reptiles & bugs"),
  "Sea life": t("Sea life"),
  "Food & drink": t("Food & drink"),
  Settlements: t("Settlements"),
  Relief: t("Relief"),
  Goods: t("Goods"),
  Heraldry: t("Heraldry")
};

export const SAMPLING_LABELS: Record<Sampling, string> = {
  square: t("Square grid"),
  hexPointy: t("Hex grid (pointy)"),
  hexFlat: t("Hex grid (flat)"),
  diamond: t("Square 45 degrees grid"),
  triangle: t("Triangle grid (horizontal)")
};

/** What a name of a pattern is made of. The words themselves stay in English, as a Meanings.gloss is */
export const PATTERN_LABELS: [group: string, patterns: [Pattern, string][]][] = [
  [
    t("Places"),
    [
      ["proper", t("Proper (no meaning)")],
      ["feature", t("Place")],
      ["modifier-generic", t("Description + place")],
      ["owner-generic", t("Owner + place")],
      ["generic-of", t("Place + name")],
      ["compound", t("Description + place + settlement")],
      ["relative", t("Description + name")],
      ["description", t("Description")]
    ]
  ],
  [
    t("Lands"),
    [
      ["root-land", t("Name + land")],
      ["modifier-land", t("Description + land")]
    ]
  ]
];

export const BATTLE_TYPE_LABELS: Record<BattleType, string> = {
  field: t("Field battle"),
  naval: t("Naval battle"),
  siege: t("Siege"),
  ambush: t("Ambush"),
  landing: t("Landing"),
  bombardment: t("Bombardment"),
  air: t("Air battle")
};

export const WEATHER_LABELS: Record<Weather, string> = {
  clear: t("Clear"),
  rain: t("Rain"),
  downpour: t("Heavy rain"),
  snow: t("Snow"),
  fog: t("Fog")
};

export const PERIOD_LABELS: Record<Period, string> = {
  night: t("Night"),
  dawn: t("Dawn"),
  morning: t("Morning"),
  midday: t("Midday"),
  afternoon: t("Afternoon"),
  evening: t("Evening"),
  dusk: t("Dusk")
};

export const CONDITION_LABELS: Record<Condition, string> = {
  mud: t("Mud"),
  ice: t("Ice"),
  heat: t("Heat")
};

export const BATTLE_ORDER_LABELS: Record<Command, string> = {
  hold: t("Hold"),
  fortify: t("Fortify"),
  skirmish: t("Skirmish"),
  attack: t("Attack"),
  defend: t("Defend"),
  pursue: t("Pursue"),
  retreat: t("Retreat"),
  surrender: t("Surrender")
};

export const BATTLE_TACTIC_LABELS: Record<string, string> = {
  assault: t("Frontal assault"),
  oblique: t("Oblique attack"),
  envelopment: t("Envelopment"),
  wedge: t("Wedge"),
  harass: t("Harassing fire"),
  flyingWedge: t("Flying wedge"),
  feignedRetreat: t("Feigned retreat"),
  defensiveLine: t("Defensive line"),
  refusedFlanks: t("Refused flanks"),
  crossing: t("Defence of a crossing"),
  wagenburg: t("Wagenburg"),
  strategicRetreat: t("Strategic retreat"),
  column: t("Column of march"),
  ambuscadeBothSides: t("Ambuscade on both sides"),
  ambuscadeOneSide: t("Ambuscade on one side"),
  lines: t("Siege lines"),
  ring: t("Ring round the walls"),
  garrison: t("Garrison on the walls"),
  waves: t("Landing in waves")
};

/** An era's name as shown: a default one translates, the user's own stays as typed */
export const eraName = (name: string): string => ERA_LABELS[name] ?? name;

/** An outcome as a side sees it, such as "attackers decisive victory", in the interface's language */
export function getOutcomeLabel(status: string): string {
  const outcome = status.replace(/^(attackers|defenders) | of (attackers|defenders)$/, "");
  return BATTLE_OUTCOME_LABELS[outcome] ?? outcome.charAt(0).toUpperCase() + outcome.slice(1);
}

/** Outcomes as a side sees them, the side's name left out (see `BattleRules.getStatus`) */
export const BATTLE_OUTCOME_LABELS: Record<string, string> = {
  standoff: t("Standoff"),
  "minor skirmishes": t("Minor skirmishes"),
  "flawless victory": t("Flawless victory"),
  "decisive victory": t("Decisive victory"),
  victory: t("Victory"),
  stalemate: t("Stalemate"),
  defeat: t("Defeat"),
  "disastrous defeat": t("Disastrous defeat"),
  "disorderly retreat": t("Disorderly retreat"),
  "raised the siege": t("Raised the siege"),
  withdrew: t("Withdrew"),
  surrendered: t("Surrendered"),
  "held the field": t("Held the field")
};

export const BATTLE_STATUS_LABELS: Record<string, string> = {
  surrendered: t("Surrendered"),
  fled: t("Fled"),
  destroyed: t("Destroyed")
};

export const BATTLE_ACTION_LABELS: Record<string, string> = {
  hold: t("Holding"),
  move: t("Moving"),
  shoot: t("Shooting"),
  fight: t("Fighting"),
  flee: t("Fleeing"),
  build: t("Building")
};
