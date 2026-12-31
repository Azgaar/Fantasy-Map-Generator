// Update an old map file to the current version

import Alea from "alea";
import { extent, min, select } from "d3";
import { IconPictures } from "@/controllers/icon-picker/pictures";
import { isDrawable } from "@/controllers/political/emblems/drawability";
import { type Biome, getDefaultBiomes } from "@/data/biomes";
import { CULTURE_SETS } from "@/data/culture-sets";
import { DEFAULT_DEVELOPMENT } from "@/data/development";
import { NAME_BASES } from "@/data/name-bases";
import { AddedLabels } from "@/model/annotations/added-labels";
import { type Label, type LabelNameMode, Labels } from "@/model/annotations/labels-generator";
import { type Measurer, Measurers, type MeasurerType } from "@/model/annotations/measurers-generator";
import { DEAL_KINDS } from "@/model/economy/deals";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { PROVISION_NEED } from "@/model/economy/state-orders";
import type { GraphOverrides } from "@/model/graph/graph-override";
import { Pack } from "@/model/graph/pack-generator";
import type { Point } from "@/model/graph/voronoi";
import { CustomIcons, Icons, IMAGE_FRAME } from "@/model/icons";
import { type EntityRef, MapEntities } from "@/model/map-entities";
import type { MapData } from "@/model/options/options-schema";
import { Biomes } from "@/model/physical/biomes-generator";
import { type Feature, Features, LAKE_SUBTYPES, OCEAN_SUBTYPES } from "@/model/physical/features-generator";
import { Lakes } from "@/model/physical/lakes";
import { Relief, type ReliefIcon, type ReliefIconType, type ReliefSet } from "@/model/physical/relief-generator";
import { Rivers } from "@/model/physical/river-generator";
import { Armoria } from "@/model/political/armoria";
import { WatabouCity } from "@/model/political/burg-preview/watabou";
import { Burgs } from "@/model/political/burgs-generator";
import { Emblems } from "@/model/political/emblems-generator";
import type { Regiment } from "@/model/political/military-generator";
import { Military } from "@/model/political/military-generator";
import { Provinces } from "@/model/political/provinces-generator";
import { noFinance, type State, type StateFinance, States } from "@/model/political/states-generator";
import { Zones } from "@/model/political/zones-generator";
import { Cultures } from "@/model/society/cultures-generator";
import { Development } from "@/model/society/development-generator";
import { NameBases } from "@/model/society/names/name-bases";
import { Names } from "@/model/society/names/names-generator";
import { Toponyms } from "@/model/society/names/toponyms-generator";
import { Religions } from "@/model/society/religions-generator";
import { Dates } from "@/model/story/dates";
import { Events } from "@/model/story/events";
import { History } from "@/model/story/history-generator";
import { getDefaultMarkerName, type Marker, Markers } from "@/model/story/markers-generator";
import { Notes } from "@/model/story/notes";
import { Styles } from "@/model/styles/styles";
import { getHeightUnitRatio, heightToMeters } from "@/model/units";
import { Hatches } from "@/renderers/hatches";
import { getContourInterval } from "@/renderers/layers/heightmap/heightmap-contours";
import { getGroupStyle } from "@/renderers/layers/labels/label-groups";
import { Layers, type LayersState } from "@/renderers/layers/layers";
import { Csv } from "@/services/io/csv";
import { StylePresetsService } from "@/services/style-presets";
import { compareVersions } from "@/services/versioning";
import type { Deal, Good } from "@/types/economy";
import type { LegendItem } from "@/types/legend";
import type { StylesData } from "@/types/styles";
import { Dialog } from "@/ui/dialog/dialog";
import { unique } from "@/utils/array-utils";
import { sanitizeSvgIcon, scopeSvgIcon } from "@/utils/file-utils";
import { SEA_LEVEL } from "@/utils/height-utils";
import { t } from "@/utils/i18n";
import { log } from "@/utils/logger";
import { minmax, rn } from "@/utils/number-utils";
import { parsePathPoints } from "@/utils/path-utils";
import { rw } from "@/utils/probability-utils";
import { parseTransform, safeParseJSON } from "@/utils/string-utils";
import { LEGACY_LAYER_IDS, OptionsUpdate } from "./options-update";
import { LEGACY_LAYER_CHILDREN, type LegacySvg, StylesUpdate } from "./styles-update";

type LegacyReliefIcon = { icon: string; x: number; y: number; s: number };

const LEGACY_BASES = 43; // how many bases shipped before v1.160.0

const LIST_RECORDS = [32, 35, 37, 38, 39, 42, 43, 46, 47, 49, 52, 53, 56]; // rivers to events
const CELL_RECORDS = [26, 27, 40, 44]; // the religion, province, good and market of each cell

interface LegacyCampaign {
  name: string;
  start: number;
  end?: number;
  attacker: number;
  defender: number;
}

class MapUpdateService {
  // the file under update: its version, its records and the svg older versions kept data in
  private mapVersion = "";
  private data: string[] = [];
  private svg!: LegacySvg;
  private noteRenames = new Map<string, string>(); // legacy element id -> the id the element has now
  private extractedRelief: LegacyReliefIcon[] | null = null; // read by the 1.154 relief step

  private isOlderThan = (tagVersion: string) => compareVersions(this.mapVersion, tagVersion).isOlder;
  private selectInSvg = (selector: string) => select(this.svg as unknown as Element).select(selector);
  private findInSvg = <T extends Element = HTMLElement>(id: string) => this.svg.getElementById(id) as T | null;
  private attrInSvg = (id: string, name: string) => this.findInSvg(id)?.getAttribute(name) ?? null; // an absent element has none

  private cultureDevelopments: Map<string, number> | undefined; // predefined cultures by name

  /** A file's records, brought to the current layout before they are read */
  updateRecords(mapVersion: string, data: string[]): void {
    this.updateSettings(mapVersion, data);
    this.addMissingRecords(data);
  }

  /** The settings record of a file, brought to the current shape */
  updateSettings(mapVersion: string, data: string[]): void {
    const isObject = data[1]?.trimStart().startsWith("{");
    if (!isObject && !compareVersions(mapVersion, "1.152.0").isOlder) return;
    const settings = isObject ? safeParseJSON(data[1]) : this.readPipeSettings(data);
    if (!settings) return;

    // before v1.157.0 the goods had a record of their own
    const goods = safeParseJSON(data[41] ?? "");
    if (goods) {
      settings.goods = goods;
      data[41] = "";
    }

    OptionsUpdate.updateMap(settings, mapVersion);
    data[1] = JSON.stringify(settings);
  }

  /** The map of a file, brought to the current version once its records are read */
  async resolveVersionConflicts(version: string, records: string[]): Promise<void> {
    const isLegacy = compareVersions(version, "1.156.0").isOlder;
    if (isLegacy && !records[5]) log.warn("[Map update] The svg record is missing: data kept only there is lost");
    const legacySvg = isLegacy && records[5] ? this.parseSvg(records[5]) : null;

    this.mapVersion = version;
    this.data = records;
    this.svg = legacySvg ?? new DocumentFragment();
    this.noteRenames.clear();
    this.extractedRelief = null;
    try {
      await this.runSteps();
    } finally {
      legacySvg?.host.remove();
      this.data = [];
      this.svg = new DocumentFragment();
    }
  }

  /** Every step of the update, in the order they run */
  private async runSteps(): Promise<void> {
    const { isOlderThan, data } = this;

    // steps that run ahead of their version: the older ones name things and read the biomes
    if (isOlderThan("1.160.0")) await this.updateNameBases(data);
    if (isOlderThan("1.163.0")) this.v1_163_0_biomes();
    if (isOlderThan("1.139.0")) this.v1_139_0_biomes();
    if (isOlderThan("1.142.0")) this.v1_142_0_shorelines();

    if (isOlderThan("1.0.0")) this.v1_0_0();
    if (isOlderThan("1.1.0")) this.v1_1_0();
    if (isOlderThan("1.11.0")) this.v1_11_0();
    if (isOlderThan("1.21.0")) this.v1_21_0();
    if (isOlderThan("1.22.0")) this.v1_22_0();
    if (isOlderThan("1.3.0")) this.v1_3_0();
    if (isOlderThan("1.4.0")) this.v1_4_0();
    if (isOlderThan("1.5.0")) this.v1_5_0();
    if (isOlderThan("1.6.0")) this.v1_6_0();
    if (isOlderThan("1.61.0")) this.v1_61_0();
    if (isOlderThan("1.62.0")) this.v1_62_0();
    if (isOlderThan("1.63.0")) this.v1_63_0();
    if (isOlderThan("1.64.0")) this.v1_64_0();
    if (isOlderThan("1.65.0")) this.v1_65_0();
    if (isOlderThan("1.65.2")) this.v1_65_2();
    if (isOlderThan("1.7.0")) this.v1_7_0();
    if (isOlderThan("1.73.0")) this.v1_73_0();
    if (isOlderThan("1.86.0")) this.v1_86_0();
    if (isOlderThan("1.88.0")) this.v1_88_0();
    if (isOlderThan("1.91.0")) this.v1_91_0();
    if (isOlderThan("1.94.0")) this.v1_94_0();
    if (isOlderThan("1.95.0")) this.v1_95_0();
    if (isOlderThan("1.96.0")) this.v1_96_0();
    if (isOlderThan("1.98.0")) this.v1_98_0();
    if (isOlderThan("1.99.0")) this.v1_99_0();
    if (isOlderThan("1.100.0")) this.v1_100_0();
    if (isOlderThan("1.104.0")) this.v1_104_0();
    if (isOlderThan("1.105.0")) this.v1_105_0();
    if (isOlderThan("1.106.0")) this.v1_106_0();
    if (isOlderThan("1.108.0")) this.v1_108_0();
    if (isOlderThan("1.109.0")) this.v1_109_0();
    if (isOlderThan("1.111.0")) this.v1_111_0();
    if (isOlderThan("1.113.0")) this.v1_113_0();
    if (isOlderThan("1.124.0")) this.v1_124_0();
    if (isOlderThan("1.138.0")) this.v1_138_0();
    if (isOlderThan("1.139.0")) this.v1_139_0();
    if (isOlderThan("1.140.0")) this.v1_140_0();
    if (isOlderThan("1.142.0")) this.v1_142_0();
    if (isOlderThan("1.144.0")) this.v1_144_0();
    if (isOlderThan("1.145.0")) this.v1_145_0();
    if (isOlderThan("1.146.0")) this.v1_146_0();
    if (isOlderThan("1.150.0")) await this.v1_150_0();
    if (isOlderThan("1.151.2")) this.v1_151_2();
    if (isOlderThan("1.152.0")) this.v1_152_0();
    if (isOlderThan("1.153.0")) this.v1_153_0();
    if (isOlderThan("1.153.2")) this.v1_153_2();
    if (isOlderThan("1.154.0")) await this.v1_154_0();
    if (isOlderThan("1.154.1")) this.v1_154_1();
    if (isOlderThan("1.155.0")) this.v1_155_0();
    if (isOlderThan("1.156.0")) this.v1_156_0();
    if (isOlderThan("1.157.0")) this.v1_157_0();
    if (isOlderThan("1.159.0")) this.v1_159_0();
    if (isOlderThan("1.162.1")) this.v1_162_1();
    if (isOlderThan("1.163.0")) this.v1_163_0();
    if (isOlderThan("1.163.1")) this.v1_163_1();
    if (isOlderThan("1.163.2")) this.v1_163_2();
    if (isOlderThan("1.164.0")) this.v1_164_0();
    if (isOlderThan("1.165.0")) this.v1_165_0();
  }

  // v1.163.0 moved the biomes from their record into the settings
  private v1_163_0_biomes(): void {
    const { data } = this;
    function readBiomesRecord(record: string | undefined): Biome[] {
      if (!record?.startsWith("[")) return [];
      const biomes: (Biome & { cells?: number; area?: number; rural?: number; urban?: number })[] = JSON.parse(record);
      for (const biome of biomes) {
        delete biome.cells;
        delete biome.area;
        delete biome.rural;
        delete biome.urban;
      }
      return biomes;
    }
    // the generated biomes get the rules of their climates and their types; cells keep their biomes until re-defined
    const defaults = getDefaultBiomes();
    options.map.biomes = readBiomesRecord(data[3]).map(biome => {
      const { rules, types } = defaults[biome.i] ?? {};
      return { ...biome, ...(types && { types }), ...(rules && { rules }) };
    });
  }

  private v1_139_0_biomes(): void {
    const { data } = this;
    // v1.139.0 moved biomes data from the legacy pipe-delimited format to a list.
    // This must run before older migrations that consume biome data.
    const [colorData = "", habitabilityData = "", nameData = ""] = data[3].split("|");
    const colors = colorData.split(",");
    const habitability = habitabilityData.split(",").map(Number);
    const names = nameData.split(",");
    const defaults = Biomes.getDefault();
    const biomesCount = Math.max(defaults.length, colors.length, habitability.length, names.length);

    options.map.biomes = Array.from({ length: biomesCount }, (_, i) => {
      const defaultBiome = defaults[i];
      const name = names[i] || defaultBiome?.name || "Custom";
      return {
        i,
        name,
        color: colors[i] || defaultBiome?.color || "#999999",
        habitability: habitability[i] ?? defaultBiome?.habitability ?? 50,
        development: defaultBiome?.development ?? 0,
        iconsDensity: defaultBiome?.iconsDensity ?? 0,
        icons: defaultBiome?.icons ?? [],
        cost: defaultBiome?.cost ?? 50,
        ...(defaultBiome?.types && { types: defaultBiome.types }),
        ...(defaultBiome?.rules && { rules: defaultBiome.rules }),
        ...(name === "removed" && { removed: true })
      };
    });
  }

  private v1_142_0_shorelines(): void {
    // v1.142 still has issue with missing shoreline
    for (const f of pack.features) {
      if (f?.type === "lake" && !f.shoreline) f.shoreline = Lakes.defineShoreline(f);
    }
  }

  private v1_0_0(): void {
    const { selectInSvg, attrInSvg } = this;
    // v1.0 added a new religions layer
    selectInSvg("#viewbox").insert("g", "#terrain").attr("id", "relig");
    Religions.generate();

    // v1.0 added a legend box
    selectInSvg("#map").append("g").attr("id", "legend");
    selectInSvg("#legend")
      .attr("font-family", "Almendra SC")
      .attr("font-size", 13)
      .attr("data-size", 13)
      .attr("data-x", 99)
      .attr("data-y", 93)
      .attr("stroke-width", 2.5)
      .attr("stroke", "#812929")
      .attr("stroke-dasharray", "0 4 10 4")
      .attr("stroke-linecap", "round");

    // v1.0 separated drawBorders fron drawStates()
    selectInSvg("#borders").append("g").attr("id", "stateBorders");
    selectInSvg("#borders").append("g").attr("id", "provinceBorders");
    selectInSvg("#borders")
      .attr("opacity", null)
      .attr("stroke", null)
      .attr("stroke-width", null)
      .attr("stroke-dasharray", null)
      .attr("stroke-linecap", null)
      .attr("filter", null);
    selectInSvg("#stateBorders")
      .attr("opacity", 0.8)
      .attr("stroke", "#56566d")
      .attr("stroke-width", 1)
      .attr("stroke-dasharray", "2")
      .attr("stroke-linecap", "butt");
    selectInSvg("#provinceBorders")
      .attr("opacity", 0.8)
      .attr("stroke", "#56566d")
      .attr("stroke-width", 0.5)
      .attr("stroke-dasharray", "1")
      .attr("stroke-linecap", "butt");

    // v1.0 added state relations, provinces, forms and full names
    selectInSvg("#viewbox").insert("g", "#borders").attr("id", "provs").attr("opacity", 0.6);
    // these generators read state finances and development, which the v1.124.0 and v1.157.0 steps make
    for (const state of pack.states) state.economy ??= noFinance();
    pack.cells.development = new Uint8Array(0);
    States.collectStatistics();
    States.generatePastWars();
    States.generateDiplomacy();
    States.defineStateForms();
    Provinces.generate();
    Provinces.getPoles();

    // v1.0 added zones layer
    selectInSvg("#viewbox").insert("g", "#borders").attr("id", "zones").attr("display", "none");
    selectInSvg("#zones")
      .attr("opacity", 0.6)
      .attr("stroke", null)
      .attr("stroke-width", 0)
      .attr("stroke-dasharray", null)
      .attr("stroke-linecap", "butt");
    Zones.generate();
    if (!selectInSvg("#markers").selectAll("*").size()) Markers.generate();

    // v1.0 changes states opacity bask to regions level
    if (attrInSvg("statesBody", "opacity")) {
      selectInSvg("#regions").attr("opacity", attrInSvg("statesBody", "opacity"));
      selectInSvg("#statesBody").attr("opacity", null);
    }

    // v1.0 changed labels to multi-lined
    selectInSvg("#labels")
      .selectAll<SVGTextPathElement, unknown>("textPath")
      .each(function () {
        const text = this.textContent;
        const shift = this.getComputedTextLength() / -1.5;
        this.innerHTML = /* html */ `<tspan x="${shift}">${text}</tspan>`;
      });
  }

  private v1_1_0(): void {
    const { selectInSvg, findInSvg } = this;
    // v1.0 code had a bug with religion layer id
    if (!selectInSvg("#relig").size()) selectInSvg("#viewbox").insert("g", "#terrain").attr("id", "relig");

    // v1.0 had Sympathy status then relaced with Friendly
    for (const s of pack.states) {
      if (!s.diplomacy) continue;
      s.diplomacy = s.diplomacy.map(r => (r === "Sympathy" ? "Friendly" : r));
    }

    // labels should be toggled via style attribute, so remove display attribute
    selectInSvg("#labels").attr("display", null);

    // v1.0 added religions heirarchy tree
    if (pack.religions[1] && !pack.religions[1].code) {
      pack.religions
        .filter(r => r.i)
        .forEach(r => {
          (r as typeof r & { origin?: number }).origin = 0;
          r.code = r.name.slice(0, 2);
        });
    }

    if (!findInSvg("freshwater")) {
      selectInSvg("#lakes").append("g").attr("id", "freshwater");
      selectInSvg("#lakes")
        .select("#freshwater")
        .attr("opacity", 0.5)
        .attr("fill", "#a6c1fd")
        .attr("stroke", "#5f799d")
        .attr("stroke-width", 0.7)
        .attr("filter", null);
    }

    if (!findInSvg("salt")) {
      selectInSvg("#lakes").append("g").attr("id", "salt");
      selectInSvg("#lakes")
        .select("#salt")
        .attr("opacity", 0.5)
        .attr("fill", "#409b8a")
        .attr("stroke", "#388985")
        .attr("stroke-width", 0.7)
        .attr("filter", null);
    }

    // v1.1 added new lake and coast groups
    if (!findInSvg("sinkhole")) {
      selectInSvg("#lakes").append("g").attr("id", "sinkhole");
      selectInSvg("#lakes").append("g").attr("id", "frozen");
      selectInSvg("#lakes").append("g").attr("id", "lava");
      selectInSvg("#lakes")
        .select("#sinkhole")
        .attr("opacity", 1)
        .attr("fill", "#5bc9fd")
        .attr("stroke", "#53a3b0")
        .attr("stroke-width", 0.7)
        .attr("filter", null);
      selectInSvg("#lakes")
        .select("#frozen")
        .attr("opacity", 0.95)
        .attr("fill", "#cdd4e7")
        .attr("stroke", "#cfe0eb")
        .attr("stroke-width", 0)
        .attr("filter", null);
      selectInSvg("#lakes")
        .select("#lava")
        .attr("opacity", 0.7)
        .attr("fill", "#90270d")
        .attr("stroke", "#f93e0c")
        .attr("stroke-width", 2)
        .attr("filter", "url(#crumpled)");

      selectInSvg("#coastline").append("g").attr("id", "sea_island");
      selectInSvg("#coastline").append("g").attr("id", "lake_island");
      selectInSvg("#coastline")
        .select("#sea_island")
        .attr("opacity", 0.5)
        .attr("stroke", "#1f3846")
        .attr("stroke-width", 0.7)
        .attr("filter", null);
      selectInSvg("#coastline")
        .select("#lake_island")
        .attr("opacity", 1)
        .attr("stroke", "#7c8eaf")
        .attr("stroke-width", 0.35)
        .attr("filter", null);
    }

    // v1.1 features stores more data
    Features.markupPack();
    Measurers.createDefaultRuler();
  }

  private v1_11_0(): void {
    const { selectInSvg, attrInSvg } = this;
    // v1.11 added new attributes
    selectInSvg("#terrs")
      .attr("scheme", "bright")
      .attr("terracing", 0)
      .attr("skip", 5)
      .attr("relax", 0)
      .attr("curve", 0);
    selectInSvg("#map").select("#oceanic > *").attr("id", "oceanicPattern");
    selectInSvg("#oceanLayers").attr("layers", "-6,-3,-1");
    selectInSvg("#gridOverlay").attr("type", "pointyHex").attr("size", 10);

    // v1.11 added cultures heirarchy tree
    if (pack.cultures[1] && !pack.cultures[1].code) {
      pack.cultures
        .filter(c => c.i)
        .forEach(c => {
          (c as typeof c & { origin?: number }).origin = 0;
          c.code = c.name.slice(0, 2);
        });
    }

    // v1.2 added new terrain attributes
    const terrain = selectInSvg("#terrain");
    if (!attrInSvg("terrain", "set")) terrain.attr("set", "simple");
    if (!attrInSvg("terrain", "size")) terrain.attr("size", 1);
    if (!attrInSvg("terrain", "density")) terrain.attr("density", 0.4);
  }

  private v1_21_0(): void {
    const { selectInSvg } = this;
    // v1.11 replaced "display" attribute by "display" style. Only "none" hid the element: layers
    // that were on carry "block" (compass, prec, fogging), so those just lose the attribute
    selectInSvg("#viewbox")
      .selectAll<SVGGraphicsElement, unknown>("[display]")
      .each(function () {
        if (this.getAttribute("display") === "none") this.style.display = "none";
        this.removeAttribute("display");
      });

    // v1.21 added rivers data to pack
    pack.rivers = []; // rivers data
    selectInSvg("#rivers")
      .selectAll<SVGPathElement, unknown>("path")
      .each(function () {
        const i = +this.id.slice(5);
        const length = this.getTotalLength() / 2;
        if (!length) return;

        const s = this.getPointAtLength(length);
        const e = this.getPointAtLength(0);
        const source = Pack.findCell(s.x, s.y)!;
        const mouth = Pack.findCell(e.x, e.y)!;
        const name = Names.getCulture(pack.cells.culture[mouth]);
        const type = length < 25 ? rw({ Creek: 9, River: 3, Brook: 3, Stream: 1 }) : "River";
        pack.rivers.push({
          i,
          parent: 0,
          length,
          source,
          mouth,
          basin: i,
          name,
          type,
          tags: [] as string[]
        } as (typeof pack.rivers)[number]);
      });
  }

  private v1_22_0(): void {
    // v1.22 changed state neighbors from Set object to array
    States.collectStatistics();
  }

  private v1_3_0(): void {
    const { selectInSvg } = this;
    // v1.3 added campaings data for all states
    States.generatePastWars();

    // v1.3 added militry layer
    selectInSvg("#viewbox")
      .insert("g", "#icons") // the pre-1.154 layer group; #burgIcons is nested inside it
      .attr("id", "armies")
      .attr("opacity", 1)
      .attr("fill-opacity", 1)
      .attr("font-size", 6)
      .attr("box-size", 3)
      .attr("stroke", "#000")
      .attr("stroke-width", 0.3);
    pack.deals = []; // no economy before v1.124.0, so nothing to equip from
    Military.generate();
  }

  private v1_4_0(): void {
    const { selectInSvg } = this;
    // v1.35 added dry lakes
    if (!selectInSvg("#lakes").select("#dry").size()) {
      selectInSvg("#lakes").append("g").attr("id", "dry");
      selectInSvg("#lakes")
        .select("#dry")
        .attr("opacity", 1)
        .attr("fill", "#c9bfa7")
        .attr("stroke", "#8e816f")
        .attr("stroke-width", 0.7)
        .attr("filter", null);
    }

    // v1.4 added ice layer
    selectInSvg("#viewbox").insert("g", "#coastline").attr("id", "ice").style("display", "none");
    selectInSvg("#ice")
      .attr("opacity", null)
      .attr("fill", "#e8f0f6")
      .attr("stroke", "#e8f0f6")
      .attr("stroke-width", 1)
      .attr("filter", "url(#dropShadow05)");

    // v1.4 added state reference for regiments
    pack.states
      .filter(s => s.military)
      .forEach(s => {
        s.military!.forEach(r => {
          r.state = s.i;
        });
      });
  }

  private v1_5_0(): void {
    const { selectInSvg, findInSvg } = this;
    // not need to store default styles from v 1.5
    localStorage.removeItem("styleClean");
    localStorage.removeItem("styleGloom");
    localStorage.removeItem("styleAncient");
    localStorage.removeItem("styleMonochrome");

    // v1.5 cultures has shield attribute
    pack.cultures.forEach(culture => {
      if (culture.removed) return;
      culture.shield = Cultures.getRandomShield();
    });

    // v1.5 added burg type value
    pack.burgs.forEach(burg => {
      if (!burg.i || burg.removed) return;
      burg.type = Burgs.getType(burg.cell, burg.port);
    });

    // v1.5 added emblems
    selectInSvg("#viewbox").insert("g", "#population").attr("id", "emblems").style("display", "none");
    selectInSvg("#emblems").append("g").attr("id", "burgEmblems");
    selectInSvg("#emblems").append("g").attr("id", "provinceEmblems");
    selectInSvg("#emblems").append("g").attr("id", "stateEmblems");
    Emblems.regenerate();
    findInSvg("emblems")?.style.setProperty("display", "");

    // v1.5 changed releif icons data
    selectInSvg("#terrain")
      .selectAll<SVGUseElement, unknown>("use")
      .each(function () {
        const type = this.getAttribute("data-type") || this.getAttribute("xlink:href");
        this.removeAttribute("xlink:href");
        this.removeAttribute("data-type");
        this.removeAttribute("data-size");
        if (type) this.setAttribute("href", type);
      });
  }

  private v1_6_0(): void {
    const { findInSvg } = this;
    // v1.6 changed rivers data
    for (const river of pack.rivers) {
      const el = findInSvg(`river${river.i}`);
      if (el) {
        river.widthFactor = +el.getAttribute("data-width")!;
        river.discharge = pack.cells.fl[river.mouth] || 1;
        river.width = rn(river.length / 100, 2);
        river.sourceWidth = 0.1;
      } else if (pack.rivers.some(r => r.i === river.i)) {
        Rivers.remove(river.i); // a tributary may already be gone with its parent
      }
    }

    // v1.6 changed lakes data
    for (const f of pack.features) {
      if (f?.type !== "lake") continue;
      if (f.evaporation) continue;

      f.flux = f.flux || f.cells * 3;
      f.temp = grid.cells.temp[pack.cells.g[f.firstCell]];
      const heights = pack.cells.c[f.firstCell].map(c => pack.cells.h[c]).filter(h => h >= 20);
      f.height = f.height || min(heights) || 0;
      const height = (f.height - 18) ** options.map.units.height.exponent;
      const evaporation = ((700 * (f.temp + 0.006 * height)) / 50 + 75) / (80 - f.temp);
      f.evaporation = rn(evaporation * f.cells);
      if (!f.shoreline) f.shoreline = Lakes.defineShoreline(f);
      delete f.river;
    }
  }

  private v1_61_0(): void {
    const { selectInSvg, findInSvg } = this;
    // v1.61 changed rulers data
    selectInSvg("#ruler").style("display", null);
    pack.measurers = [];

    selectInSvg("#ruler")
      .selectAll<SVGLineElement, unknown>(".ruler > .white")
      .each(function () {
        const x1 = +this.getAttribute("x1")!;
        const y1 = +this.getAttribute("y1")!;
        const x2 = +this.getAttribute("x2")!;
        const y2 = +this.getAttribute("y2")!;
        if (Number.isNaN(x1) || Number.isNaN(y1) || Number.isNaN(x2) || Number.isNaN(y2)) return;
        const points: Point[] = [
          [x1, y1],
          [x2, y2]
        ];
        pack.measurers.push({ type: "Ruler", points });
      });

    selectInSvg("#ruler")
      .selectAll<SVGGElement, unknown>("g.opisometer")
      .each(function () {
        const pointsString = this.dataset.points;
        if (!pointsString) return;
        const points = JSON.parse(pointsString);
        pack.measurers.push({ type: "Opisometer", points });
      });

    selectInSvg("#ruler")
      .selectAll<SVGPathElement, unknown>("path.planimeter")
      .each(function () {
        const length = this.getTotalLength();
        if (length < 30) return;

        const step = length > 1000 ? 40 : length > 400 ? 20 : 10;
        const increment = length / Math.ceil(length / step);
        const points: Point[] = [];
        for (let i = 0; i <= length; i += increment) {
          const point = this.getPointAtLength(i);
          points.push([point.x | 0, point.y | 0]);
        }

        pack.measurers.push({ type: "Planimeter", points });
      });

    // the measurers are redrawn by the load routine once the layer state is restored
    const ruler = findInSvg("ruler");
    if (ruler) ruler.style.display = pack.measurers.length ? "" : "none";

    // 1.61 changed oceanicPattern from rect to image
    const pattern = findInSvg("oceanic");
    if (pattern) {
      const filter = pattern.firstElementChild?.getAttribute("filter");
      const href = filter ? `./images/${filter.replace("url(#", "").replace(")", "")}.png` : "";
      pattern.innerHTML = /* html */ `<image id="oceanicPattern" href="${href}" width="100" height="100" opacity="0.2"></image>`;
    }
  }

  private v1_62_0(): void {
    const { selectInSvg } = this;
    // v1.62 changed grid data
    selectInSvg("#gridOverlay").attr("size", null);
  }

  private v1_63_0(): void {
    const { findInSvg } = this;
    // v1.63 changed ocean pattern opacity element
    const oceanPattern = findInSvg("oceanPattern");
    if (oceanPattern) oceanPattern.removeAttribute("opacity");
    const oceanicPattern = findInSvg("oceanicPattern");
    if (oceanicPattern && !oceanicPattern.getAttribute("opacity")) oceanicPattern.setAttribute("opacity", "0.2");
  }

  private v1_64_0(): void {
    const { attrInSvg, selectInSvg } = this;
    // v1.64 change states style
    const opacity = attrInSvg("regions", "opacity");
    const filter = attrInSvg("regions", "filter");
    selectInSvg("#statesBody").attr("opacity", opacity).attr("filter", filter);
    selectInSvg("#statesHalo").attr("opacity", opacity).attr("filter", "blur(5px)");
    selectInSvg("#regions").attr("opacity", null).attr("filter", null);
  }

  private v1_65_0(): void {
    const { selectInSvg, findInSvg } = this;
    // v1.65 changed rivers data
    selectInSvg("#rivers").attr("style", null); // remove style to unhide layer
    const { cells, rivers } = pack;
    const defaultWidthFactor = rn(1 / (options.map.graph.points / 10000) ** 0.25, 2);

    for (const river of rivers) {
      const node = findInSvg<SVGPathElement>(`river${river.i}`);
      if (node && !river.cells) {
        const riverCells = [];
        const riverPoints: [number, number][] = [];

        const length = node.getTotalLength() / 2;
        if (!length) continue;
        const segments = Math.ceil(length / 6);
        const increment = length / segments;

        for (let i = 0; i <= segments; i++) {
          const shift = increment * i;
          const { x: x1, y: y1 } = node.getPointAtLength(length + shift);
          const { x: x2, y: y2 } = node.getPointAtLength(length - shift);
          const x = rn((x1 + x2) / 2, 1);
          const y = rn((y1 + y2) / 2, 1);

          const cell = Pack.findCell(x, y);
          riverPoints.push([x, y]);
          riverCells.push(cell);
        }

        river.cells = riverCells as number[];
        river.points = riverPoints;
      }

      river.widthFactor = defaultWidthFactor;

      cells.i.forEach(i => {
        const riverInWater = cells.r[i] && cells.h[i] < 20;
        if (riverInWater) cells.r[i] = 0;
      });
    }
  }

  private v1_65_2(): void {
    const { selectInSvg } = this;
    // remove style to unhide layers
    selectInSvg("#rivers").attr("style", null);
    selectInSvg("#borders").attr("style", null);
  }

  private v1_7_0(): void {
    const { findInSvg, noteRenames } = this;
    // v1.7 changed markers data
    const defs = findInSvg("defs-markers");
    const markersGroup = findInSvg("markers");

    if (defs && markersGroup) {
      const markerElements = markersGroup.querySelectorAll<SVGUseElement>("use");
      const rescale = +markersGroup.getAttribute("rescale")!;

      pack.markers = Array.from(markerElements).map((el, i) => {
        const id = el.getAttribute("id");
        if (id) noteRenames.set(id, `marker${i}`);

        let x = +el.dataset.x!;
        let y = +el.dataset.y!;

        const transform = el.getAttribute("transform");
        if (transform) {
          const [dx, dy] = parseTransform(transform);
          if (dx) x += +dx;
          if (dy) y += +dy;
        }
        const cell = Pack.findCell(x, y);
        const size = rn(rescale ? +el.dataset.size! * 30 : +el.getAttribute("width")!, 1);

        const href = el.href.baseVal;
        const type = href.replace("#marker_", "");
        const symbol = defs?.querySelector(`symbol${href}`);
        const text = symbol?.querySelector("text");
        const circle = symbol?.querySelector("circle");

        const icon = text?.innerHTML;
        const px = text ? Number(text.getAttribute("font-size")?.replace("px", "")) : NaN;
        const dx = text ? Number(text.getAttribute("x")?.replace("%", "")) : NaN;
        const dy = text ? Number(text.getAttribute("y")?.replace("%", "")) : NaN;
        const fill = circle?.getAttribute("fill");
        const stroke = circle?.getAttribute("stroke");

        const marker: Record<string, unknown> = { i, icon, type, x, y, size, cell };
        if (size && size !== 30) marker.size = size;
        if (!Number.isNaN(px) && px !== 12) marker.px = px;
        if (!Number.isNaN(dx) && dx !== 50) marker.dx = dx;
        if (!Number.isNaN(dy) && dy !== 50) marker.dy = dy;
        if (fill && fill !== "#ffffff") marker.fill = fill;
        if (stroke && stroke !== "#000000") marker.stroke = stroke;
        if (circle?.getAttribute("opacity") === "0") marker.pin = "no";

        return marker;
      }) as unknown as typeof pack.markers;
    }
  }

  private v1_73_0(): void {
    const { svg } = this;
    // v1.73 added zone type to UI, ensure type is populated
    const zones = Array.from(svg.querySelectorAll<SVGGElement>("#zones > g"));
    zones.forEach(zone => {
      if (!zone.dataset.type) zone.dataset.type = "Unknown";
    });
  }

  private v1_86_0(): void {
    // v1.86.0 added multi-origin culture and religion hierarchy trees
    for (const culture of pack.cultures) {
      const c = culture as typeof culture & { origin?: number };
      culture.origins = [c.origin as number];
      delete c.origin;
    }

    for (const religion of pack.religions) {
      const r = religion as typeof religion & { origin?: number };
      religion.origins = [r.origin as number];
      delete r.origin;
    }
  }

  private v1_88_0(): void {
    // v1.87 may have incorrect shield for some reason
    pack.states.forEach(({ coa }) => {
      if (coa && typeof coa === "object" && coa.shield === "state") delete coa.shield;
    });
  }

  private v1_91_0(): void {
    // from 1.91.00 custom coa is moved to coa object
    pack.states.forEach(state => {
      if ((state.coa as unknown) === "custom") state.coa = { custom: true } as unknown as typeof state.coa;
    });
    pack.provinces.forEach(province => {
      if ((province.coa as unknown) === "custom") province.coa = { custom: true } as unknown as typeof province.coa;
    });
    pack.burgs.forEach(burg => {
      if ((burg.coa as unknown) === "custom") burg.coa = { custom: true } as unknown as typeof burg.coa;
    });

    // from 1.91.00 coaSize is moved to coa object
    pack.states.forEach(state => {
      const s = state as typeof state & { coaSize?: number };
      if (s.coaSize && s.coa) {
        s.coa.size = s.coaSize;
        delete s.coaSize;
      }
    });

    pack.provinces.forEach(province => {
      const p = province as typeof province & { coaSize?: number };
      if (p.coaSize && p.coa) {
        p.coa.size = p.coaSize;
        delete p.coaSize;
      }
    });

    pack.burgs.forEach(burg => {
      const b = burg as typeof burg & { coaSize?: number };
      if (b.coaSize && b.coa) {
        b.coa.size = b.coaSize;
        delete b.coaSize;
      }
    });
  }

  private v1_94_0(): void {
    const { selectInSvg } = this;
    // from v1.94.00 texture image is removed when layer is off
    const textureImage = selectInSvg("#texture").select<SVGImageElement>("image");
    if (textureImage.size()) {
      // restore parameters
      const x = Number(textureImage.attr("x") || 0);
      const y = Number(textureImage.attr("y") || 0);
      const href = textureImage.attr("xlink:href") || textureImage.attr("href") || textureImage.attr("src");
      // save parameters to parent element
      selectInSvg("#texture").attr("data-href", href).attr("data-x", x).attr("data-y", y);
    }
  }

  private v1_95_0(): void {
    const { selectInSvg } = this;
    // v1.95.00 added vignette visual layer
    const vignette = selectInSvg("#map")
      .append("g")
      .attr("id", "vignette")
      .attr("mask", "url(#vignette-mask)")
      .attr("opacity", 0.3)
      .attr("fill", "#000000")
      .style("display", "none");
    vignette.append("rect").attr("x", 0).attr("y", 0).attr("width", "100%").attr("height", "100%");
  }

  private v1_96_0(): void {
    const { selectInSvg, attrInSvg } = this;
    // v1.96 added ocean rendering for heightmap
    selectInSvg("#terrs").selectAll("*").remove();

    const opacity = attrInSvg("terrs", "opacity");
    const filter = attrInSvg("terrs", "filter");
    const scheme = attrInSvg("terrs", "scheme") || "bright";
    const terracing = attrInSvg("terrs", "terracing");
    const skip = attrInSvg("terrs", "skip");
    const relax = attrInSvg("terrs", "relax");

    const curveTypes: Record<number, string> = { 0: "curveBasisClosed", 1: "curveLinear", 2: "curveStep" };
    const curve = curveTypes[Number(attrInSvg("terrs", "curve"))] || "curveBasisClosed";

    selectInSvg("#terrs")
      .attr("opacity", null)
      .attr("filter", null)
      .attr("mask", null)
      .attr("scheme", null)
      .attr("terracing", null)
      .attr("skip", null)
      .attr("relax", null)
      .attr("curve", null);

    selectInSvg("#terrs")
      .append("g")
      .attr("id", "oceanHeights")
      .attr("data-render", 0)
      .attr("opacity", opacity)
      .attr("filter", filter)
      .attr("scheme", scheme)
      .attr("terracing", 0)
      .attr("skip", 0)
      .attr("relax", 1)
      .attr("curve", curve);

    selectInSvg("#terrs")
      .append("g")
      .attr("id", "landHeights")
      .attr("opacity", opacity)
      .attr("scheme", scheme)
      .attr("filter", filter)
      .attr("terracing", terracing)
      .attr("skip", skip)
      .attr("relax", relax)
      .attr("curve", curve)
      .attr("mask", "url(#land)");

    // v1.96.00 moved scaleBar options from units editor to style
    selectInSvg("#scaleBar").remove();
    selectInSvg("#map")
      .insert("g", "#viewbox + *")
      .attr("id", "scaleBar")
      .attr("opacity", 1)
      .attr("fill", "#353540")
      .attr("data-bar-size", 2)
      .attr("font-size", 10)
      .attr("data-x", 99)
      .attr("data-y", 99)
      .attr("data-label", "");
    selectInSvg("#scaleBar")
      .append("rect")
      .attr("id", "scaleBarBack")
      .attr("data-group", "back")
      .attr("opacity", 0.2)
      .attr("fill", "#ffffff")
      .attr("stroke", "#000000")
      .attr("stroke-width", 1)
      .attr("filter", "url(#blur5)")
      .attr("data-top", 20)
      .attr("data-right", 15)
      .attr("data-bottom", 15)
      .attr("data-left", 10);
  }

  private v1_98_0(): void {
    const { selectInSvg } = this;
    // v1.98.00 changed compass layer
    if (!selectInSvg("#compass").selectAll("*").size()) {
      selectInSvg("#compass").style("display", "none");
      selectInSvg("#compass")
        .append("use")
        .attr("xlink:href", "#defs-compass-rose")
        .attr("transform", "translate(80 80) scale(0.25)");
    }
  }

  private v1_99_0(): void {
    const { selectInSvg, svg, noteRenames } = this;
    // v1.99.00 changed routes generation algorithm and data format
    selectInSvg("#routes").attr("display", null).attr("style", null);

    pack.routes = [];
    const POINT_DISTANCE = grid.spacing * 0.75;

    for (const g of svg.querySelectorAll("#viewbox > #routes > g")) {
      const group = g.id;
      if (!group) continue;

      for (const node of g.querySelectorAll<SVGPathElement>("path")) {
        if (node.id) noteRenames.set(node.id, ""); // a skipped road must not match a reused route id
        const totalLength = node.getTotalLength();
        if (!totalLength) {
          log.error("Route path has zero length", node);
          continue;
        }

        const increment = totalLength / Math.ceil(totalLength / POINT_DISTANCE);
        const points: [number, number, number | undefined][] = [];

        for (let i = 0; i <= totalLength + 0.1; i += increment) {
          const point = node.getPointAtLength(i);
          const x = rn(point.x, 2);
          const y = rn(point.y, 2);
          const cellId = Pack.findCell(x, y);
          points.push([x, y, cellId]);
        }

        if (points.length < 2) {
          log.error("Route path has less than 2 points", node);
          continue;
        }

        const secondCellId = points[1][2];
        const feature = secondCellId === undefined ? undefined : pack.cells.f[secondCellId];

        if (node.id) noteRenames.set(node.id, `route${pack.routes.length}`);
        pack.routes.push({
          i: pack.routes.length,
          group,
          feature,
          points,
          tags: []
        } as unknown as (typeof pack.routes)[number]);
      }
    }
    selectInSvg("#routes").selectAll("path").remove();

    pack.cells.routes = {};
    const links = pack.cells.routes;
    for (const route of pack.routes) {
      for (let i = 0; i < route.points.length - 1; i++) {
        const cellId = route.points[i][2];
        const nextCellId = route.points[i + 1][2];

        if (cellId !== nextCellId) {
          if (!links[cellId]) links[cellId] = {};
          links[cellId][nextCellId] = route.i;

          if (!links[nextCellId]) links[nextCellId] = {};
          links[nextCellId][cellId] = route.i;
        }
      }
    }
  }

  private v1_100_0(): void {
    const { selectInSvg } = this;
    // v1.100.00 added zones to pack data
    pack.zones = [];
    selectInSvg("#zones")
      .selectAll<SVGGElement, unknown>("g")
      .each(function () {
        const i = pack.zones.length;
        const name = this.dataset.description;
        const type = this.dataset.type;
        const color = this.getAttribute("fill");
        const cells = this.dataset.cells!.split(",").map(Number);
        pack.zones.push({ i, name, type, cells, color, tags: [] } as unknown as (typeof pack.zones)[number]);
      });
    selectInSvg("#zones").style("display", null).selectAll("*").remove();
  }

  private v1_104_0(): void {
    // v1.104.00 separated pole of inaccessibility detection from layer rendering
    States.getPoles();
    Provinces.getPoles();
  }

  private v1_105_0(): void {
    const { selectInSvg } = this;
    // v1.104.0 introduced some bugs with layers visibility
    selectInSvg("#viewbox").select("#icons").style("display", null);
    selectInSvg("#viewbox").select("#ice").style("display", null);
    selectInSvg("#viewbox").select("#regions").style("display", null);
    selectInSvg("#viewbox").select("#armies").style("display", null);
  }

  private v1_106_0(): void {
    const { selectInSvg } = this;
    // v1.104.0 introduced bugs with coastlines: the feature placement is read again from the data
    selectInSvg("#viewbox").select("#coastline").selectAll("path, use").remove();

    // v1.104.0 introduced bugs with state borders
    selectInSvg("#regions")
      .attr("opacity", null)
      .attr("stroke-width", null)
      .attr("letter-spacing", null)
      .attr("fill", null)
      .attr("stroke", null);

    // pole can be missing for some states/provinces
    States.getPoles();
    Provinces.getPoles();
  }

  private v1_108_0(): void {
    const { selectInSvg } = this;
    // v1.108.0 changed features rendering method
    pack.features.forEach(f => {
      // fix lakes with missing group
      if (f?.type === "lake" && !f.group) f.group = "freshwater"; // becomes the subtype in v1.146.0
    });

    // some old maps has incorrect "heights" groups
    selectInSvg("#viewbox").selectAll("#heights").remove();
  }

  private v1_109_0(): void {
    const { selectInSvg } = this;
    // v1.109.0 added customizable burg groups and icons
    options.map.burgs.groups = [];

    selectInSvg("#burgIcons")
      .selectAll<SVGElement, unknown>("circle, use")
      .each(function () {
        const group = (this.parentNode as Element).id;
        const id = this.id.replace(/^burg/, "");
        const burg = pack.burgs[+id];
        if (group && burg) burg.group = group;
      });

    selectInSvg("#burgIcons")
      .selectAll<SVGGElement, unknown>("g")
      .each(function (_el, index) {
        const name = this.id;
        const isDefault = name === "towns";
        // "cities" held the capitals: unconditional, as the first group it would claim every burg
        const features = name === "cities" ? { capital: true } : undefined;
        options.map.burgs.groups.push({
          name,
          active: true,
          order: index + 1,
          isDefault,
          features,
          preview: "watabou-city"
        });
        if (!this.dataset.icon) this.dataset.icon = "#icon-circle";

        const size = Number(this.getAttribute("size") || 2) * 2;
        this.removeAttribute("size");
        this.setAttribute("font-size", String(size));

        this.setAttribute("stroke-width", "1");
      });

    if (options.map.burgs.groups.filter(g => g.isDefault).length === 0) {
      options.map.burgs.groups[0].isDefault = true;
    }

    selectInSvg("#anchors")
      .selectAll<SVGGElement, unknown>("g")
      .each(function () {
        const size = Number(this.getAttribute("size") || 1);
        this.removeAttribute("size");
        this.setAttribute("font-size", String(size));
      });

    selectInSvg("#burgLabels")
      .selectAll<SVGGElement, unknown>("g")
      .each(function () {
        if (!this.dataset.dy) this.dataset.dy = "-0.4";
      });

    const validBurgs = pack.burgs.filter(b => b.i && !b.removed);
    const populations = validBurgs.map(b => b.population ?? 0).sort((a, b) => a - b);
    validBurgs.forEach(burg => {
      if (!burg.group) Burgs.defineGroup(burg, populations);

      if (burg.MFCG) {
        burg.link = WatabouCity.getLink(burg);
        delete burg.MFCG;
      }
    });

    const opts = options as unknown as Record<string, unknown>;
    delete opts.showBurgPreview;
    delete opts.showMFCGMap;
    delete opts.villageMaxPopulation;
  }

  private v1_111_0(): void {
    const { findInSvg, selectInSvg } = this;
    // v1.111.0 moved ice data from SVG to data model
    // Migrate old ice SVG elements to new pack.ice structure
    if (!pack.ice.length) {
      pack.ice = [];
      let iceId = 0;

      const iceGroup = findInSvg("ice");
      if (iceGroup) {
        // Migrate glaciers (type="iceShield")
        iceGroup.querySelectorAll<SVGPolygonElement>("polygon[type='iceShield']").forEach(polygon => {
          // Parse points string "x1,y1 x2,y2 x3,y3 ..." into array [[x1,y1], [x2,y2], ...]
          const points = [...polygon.points].map(svgPoint => [svgPoint.x, svgPoint.y]);

          const transform = polygon.getAttribute("transform");
          const iceElement: Record<string, unknown> = {
            i: iceId++,
            points,
            type: "glacier"
          };
          if (transform) {
            iceElement.offset = parseTransform(transform);
          }
          pack.ice.push(iceElement as unknown as (typeof pack.ice)[number]);
        });

        // Migrate icebergs
        iceGroup.querySelectorAll<SVGPolygonElement>("polygon:not([type])").forEach(polygon => {
          const cellId = +polygon.getAttribute("cell")!;
          const size = +polygon.getAttribute("size")!;

          // points string must exist, cell attribute must be present, and size must be non-zero
          if (polygon.getAttribute("cell") === null || !size) return;

          // Parse points string "x1,y1 x2,y2 x3,y3 ..." into array [[x1,y1], [x2,y2], ...]
          const points = [...polygon.points].map(svgPoint => [svgPoint.x, svgPoint.y]);

          const transform = polygon.getAttribute("transform");
          const iceElement: Record<string, unknown> = {
            i: iceId++,
            points,
            type: "iceberg",
            cellId,
            size
          };
          if (transform) {
            iceElement.offset = parseTransform(transform);
          }
          pack.ice.push(iceElement as unknown as (typeof pack.ice)[number]);
        });
      } else {
        // If ice layer element doesn't exist, create it
        selectInSvg("#viewbox").insert("g", "#coastline").attr("id", "ice");
        selectInSvg("#ice")
          .attr("opacity", null)
          .attr("fill", "#e8f0f6")
          .attr("stroke", "#e8f0f6")
          .attr("stroke-width", 1)
          .attr("filter", "url(#dropShadow05)");
      }
    }
  }

  private v1_113_0(): void {
    // v1.113.0 fixed issue with zone.cells getting rediculously long
    pack.zones.forEach(zone => {
      zone.cells = unique(zone.cells);
    });
  }

  private v1_124_0(): void {
    const { selectInSvg } = this;
    // v1.124.0 added goods, markets, deals and trade animation data
    selectInSvg("#viewbox")
      .insert("g", "#emblems")
      .attr("id", "goods")
      .style("display", "none")
      .attr("stroke-width", "0.32")
      .attr("filter", "url(#dropShadow01)");
    selectInSvg("#goods").append("g").attr("id", "goodsCells");
    selectInSvg("#goods").append("g").attr("id", "goodsIcons").attr("data-circle", "1");
    selectInSvg("#goods").append("g").attr("id", "goodsBurgs");
    selectInSvg("#viewbox")
      .insert("g", "#emblems")
      .attr("id", "markets")
      .attr("fill-opacity", "0")
      .style("display", "none");
    selectInSvg("#viewbox").insert("g", "#goods").attr("id", "tradeAnimation").style("display", "none");

    for (const state of pack.states) {
      if (!state) continue;
      const rates = state.i && !state.removed ? States.defineTaxRates(state) : {};
      state.economy = { ...noFinance(), ...rates };
    }

    Goods.generate();
    Markets.generate();
  }

  private v1_138_0(): void {
    const { data } = this;
    // v1.138.0 migrated measurers from the global rulers string (data[33]) to pack.measurers
    const MEASURER_TYPES = ["Ruler", "Opisometer", "RouteOpisometer", "Planimeter"];
    const isMeasurerType = (type: string): type is MeasurerType => MEASURER_TYPES.includes(type);

    const parse = (serialized: string): Measurer[] => {
      const measurers: Measurer[] = [];
      for (const measurerString of serialized.split("; ")) {
        const [type, pointsString] = measurerString.split(": ");
        if (!type || !pointsString || !isMeasurerType(type)) continue;

        const points = pointsString.split(" ").map(pair => {
          const [x, y] = pair.split(",");
          return [+x, +y] as Point;
        });
        measurers.push({ type, points });
      }
      return measurers;
    };

    if (data[33]) pack.measurers = parse(data[33]);
  }

  private v1_139_0(): void {
    const { selectInSvg, attrInSvg } = this;
    // fix for old issue with heightmap getting styles on top level
    const terrs = selectInSvg("#terrs");
    if (
      attrInSvg("terrs", "opacity") !== null ||
      attrInSvg("terrs", "filter") !== null ||
      attrInSvg("terrs", "scheme") !== null
    ) {
      terrs
        .attr("opacity", null)
        .attr("filter", null)
        .attr("scheme", null)
        .attr("terracing", null)
        .attr("skip", null)
        .attr("relax", null)
        .attr("curve", null)
        .attr("mask", null);
    }
  }

  private v1_140_0(): void {
    const { svg, findInSvg, noteRenames, selectInSvg } = this;
    // v1.140.0 migrated label data and styles to the unified flat Label Group model
    let labels = svg.querySelector<SVGGElement>("#labels");
    if (!labels) {
      labels = document.createElementNS("http://www.w3.org/2000/svg", "g");
      labels.setAttribute("id", "labels");
      svg.querySelector("#viewbox")?.appendChild(labels);
    }
    labels.setAttribute("font-size", "100px");

    const hadVisibleLabels = getComputedStyle(labels).display !== "none";
    labels.style.removeProperty("display");

    // the labels options are already migrated, only the groups are rebuilt from the map
    const stateMode: LabelNameMode = options.map.labels.groups.find(group => group.type === "state")?.mode ?? "auto";
    options.map.labels.groups = [];
    styles.labels.groups = {};

    for (const type of ["river", "route"] as const) {
      options.map.labels.groups.push(Labels.getFallbackGroup(type));
      styles.labels.groups[type] = getGroupStyle({ name: type, type });
    }

    function legacyBurgLabelZoom(fontSize: number): { min: number; max: number } {
      if (!Number.isFinite(fontSize) || fontSize <= 0) return { min: 2, max: 30 };
      return { min: minmax(rn(12 / fontSize - 1, 1), 1, 5), max: minmax(rn(120 / fontSize - 1, 1), 25, 60) };
    }

    // old-era tier names map onto the modern tiers' visibility, so a migrated map's cities appear
    // at the same zooms a modern city does instead of inheriting formula noise from size dialects
    const LEGACY_BURG_GROUP_EQUIVALENTS: Record<string, string> = {
      cities: "city",
      towns: "town",
      town_small: "village",
      town_large: "town"
    };

    function legacyBurgGroupZoom(name: string, fontSize: number): { min: number | null; max: number | null } {
      const modernName = LEGACY_BURG_GROUP_EQUIVALENTS[name];
      const modern =
        modernName && Labels.getDefaultGroups().find(group => group.type === "burg" && group.name === modernName);
      return modern ? structuredClone(modern.zoom) : legacyBurgLabelZoom(fontSize);
    }

    const burgGroups = Array.from(svg.querySelectorAll<SVGGElement>("#burgLabels > g"));
    for (const burgGroup of burgGroups) {
      const name = burgGroup.id;
      const oldStyle = deriveLabelsStyle(burgGroup);
      const zoom = legacyBurgGroupZoom(name, Number.parseFloat(oldStyle["font-size"] as string));

      options.map.labels.groups.push({ name, type: "burg", isDefault: name === "towns", zoom });
      styles.labels.groups[name] = StylesUpdate.labelGroupFromLegacy(oldStyle);
    }

    const migratedBurgStyle = burgGroups.length ? styles.labels.groups[burgGroups[0].id] : undefined;
    for (const { name } of options.map.burgs.groups) {
      if (options.map.labels.groups.some(group => group.name === name)) continue;

      const defaultGroup = Labels.getDefaultGroups().find(group => group.type === "burg" && group.name === name);
      const { zoom } = defaultGroup ?? Labels.getFallbackGroup("burg");
      options.map.labels.groups.push({ name, type: "burg", zoom });
      styles.labels.groups[name] = migratedBurgStyle
        ? structuredClone(migratedBurgStyle)
        : getGroupStyle({ name, type: "burg" });
    }

    if (options.map.labels.groups.every(group => !group.isDefault) && options.map.labels.groups[0])
      options.map.labels.groups[0].isDefault = true;

    // migrate manually shifted burg labels to pack.burgs[burgId].label
    for (const textEl of svg.querySelectorAll<SVGTextElement>("#burgLabels > g > text")) {
      const burgId = +textEl.id.slice(9);
      const burg = pack.burgs[burgId];
      if (!burg) continue;

      const transform = textEl.getAttribute("transform");
      if (!transform) continue;
      const tr = parseTransform(transform);
      const dx = rn(tr[0], 1);
      const dy = rn(tr[1], 1);
      if (dx || dy) burg.label = { dx, dy };
    }

    const provs = svg.querySelector<SVGGElement>("#provs");
    const provinceGroup = svg.querySelector<SVGGElement>("#provs #provinceLabels");
    if (provs && provinceGroup) {
      const oldStyle = deriveLabelsStyle(provs);
      const fontSize = Number.parseFloat(oldStyle["font-size"] as string);

      options.map.labels.groups.push({
        name: "province",
        type: "province",
        isDefault: true,
        zoom: deriveZoomExtent(fontSize),
        layerDependency: "provinces",
        active: false
      });
      styles.labels.groups.province = StylesUpdate.labelGroupFromLegacy(oldStyle);
    } else {
      options.map.labels.groups.push(Labels.getFallbackGroup("province"));
      styles.labels.groups.province = getGroupStyle({ name: "province", type: "province" });
    }

    pack.addedLabels = [];
    const labelGroups = Array.from(labels.children) as SVGGElement[];
    const addedGroups = labelGroups.filter(el => el.tagName === "g" && el.id !== "states" && el.id !== "burgLabels");
    for (const addedGroup of addedGroups) {
      let name = addedGroup.id === "addedLabels" ? "added" : addedGroup.id;
      const isExisting = options.map.labels.groups.find(group => group.name === name);
      if (isExisting) name += options.map.labels.groups.length;

      const oldStyle = deriveLabelsStyle(addedGroup);
      const fontSize = Number.parseFloat(oldStyle["font-size"] as string);

      options.map.labels.groups.push({
        name,
        type: "added",
        isDefault: name === "added",
        zoom: deriveZoomExtent(fontSize)
      });
      styles.labels.groups[name] = StylesUpdate.labelGroupFromLegacy(oldStyle);

      for (const textEl of Array.from(addedGroup.children).filter(el => el.tagName === "text") as SVGTextElement[]) {
        const pathEl = findInSvg<SVGPathElement>(`textPath_${textEl.id}`);
        if (!pathEl) continue;

        const label = getPathLabel({ textEl, pathEl });
        if (label?.text && label.pathPoints?.length) {
          const [x, y] = label.pathPoints[Math.floor(label.pathPoints.length / 2)];
          const addedLabel = AddedLabels.add({ x, y, label: { ...label, group: name } });
          noteRenames.set(textEl.id, `addedLabel${addedLabel.i}`);
        }
      }
    }

    const stateGroup = labelGroups.find(el => el.id === "states");
    if (stateGroup) {
      const oldStyle = deriveLabelsStyle(stateGroup);
      const fontSize = Number.parseFloat(oldStyle["font-size"] as string);

      options.map.labels.groups.push({
        name: "state",
        type: "state",
        isDefault: true,
        zoom: deriveZoomExtent(fontSize),
        mode: stateMode
      });
      styles.labels.groups.state = StylesUpdate.labelGroupFromLegacy(oldStyle);
    } else {
      options.map.labels.groups.push({ ...Labels.getFallbackGroup("state"), mode: stateMode });
      styles.labels.groups.state = getGroupStyle({ name: "state", type: "state" });
    }

    for (const textEl of svg.querySelectorAll<SVGTextElement>("#labels #states > text")) {
      const stateId = +textEl.id.slice(10);
      const state = pack.states[stateId];
      if (!state) continue;

      const pathEl = findInSvg<SVGPathElement>(`textPath_${textEl.id}`);
      // the renderer reproduces only one of the two names; a label showing the other must be pinned
      const renderedName = stateMode === "short" ? state.name : state.fullName || state.name;
      if (pathEl) state.label = getPathLabel({ textEl, pathEl, names: [renderedName] });
    }

    Reflect.deleteProperty(options, "stateLabelsMode"); // migrated to group settings

    function deriveLabelsStyle(groupEl: SVGGElement): Record<string, string | number | null> {
      // strokes inherit and default to none: a width with no stroke above it was never stroked
      const stroke = groupEl.closest("[stroke]")?.getAttribute("stroke") || null;
      const isStroked = stroke !== null && stroke !== "none";
      return {
        opacity: groupEl.hasAttribute("opacity") ? Number(groupEl.getAttribute("opacity")) : 1,
        fill: groupEl.getAttribute("fill") || "#000000",
        stroke: isStroked ? stroke : "#000000",
        "stroke-width": isStroked ? Number(groupEl.getAttribute("stroke-width")) || 0 : 0,
        style: groupEl.getAttribute("style") || null,
        "letter-spacing": Number(groupEl.getAttribute("letter-spacing")) || 0,
        "font-size": `${Number(groupEl.dataset.size) || Number(groupEl.getAttribute("font-size")) || 18}%`,
        "font-family": groupEl.getAttribute("font-family") || "Almendra SC",
        filter: groupEl.getAttribute("filter") || null,
        "data-dx": Number(groupEl.dataset.dx) || 0,
        "data-dy": Number(groupEl.dataset.dy) || 0
      };
    }

    function deriveZoomExtent(fontSize: number) {
      return { min: Math.max(0, rn(12 / fontSize - 1, 1)), max: Math.max(0, rn(120 / fontSize - 1, 1)) };
    }

    function getPathLabel({
      textEl,
      pathEl,
      names
    }: {
      textEl: SVGTextElement;
      pathEl?: SVGPathElement;
      names?: (string | undefined)[];
    }) {
      const label: Label = {};
      const textPath = textEl.querySelector("textPath");
      const text = getMultilineText(textEl);
      if (text && !names?.includes(text)) label.text = text;

      const pathPoints = pathEl ? parsePathPoints(pathEl.getAttribute("d") || "") : null;
      if (pathPoints?.length) label.pathPoints = pathPoints;

      if (textPath) {
        const startOffset = Number.parseFloat(textPath.getAttribute("startOffset") || "");
        if (Number.isFinite(startOffset) && startOffset !== 50) label.startOffset = startOffset;
        const fontSize = Number.parseFloat(textPath.getAttribute("font-size") || "");
        if (Number.isFinite(fontSize) && fontSize !== 100) label.fontSize = fontSize;
        const letterSpacing = Number.parseFloat(textPath.getAttribute("letter-spacing") || "");
        if (letterSpacing && Number.isFinite(letterSpacing)) label.letterSpacing = letterSpacing;
      }

      const [dx, dy] = parseTransform(textEl.getAttribute("transform") || "");
      if (dx) label.dx = rn(dx, 1);
      if (dy) label.dy = rn(dy, 1);

      return Object.keys(label).length > 0 ? label : undefined;
    }

    function getMultilineText(textEl: SVGTextElement) {
      return (
        Array.from(textEl.querySelectorAll("tspan"))
          .map(tspan => tspan.textContent || "")
          .join("|") || textEl.textContent
      );
    }

    // record the state for the 1.144 migration to read: the display was reset above
    labels.dataset.layerActive = String(hadVisibleLabels);

    // other changes
    selectInSvg("#coastline > #sea_island").attr("filter", null);
  }

  private v1_142_0(): void {
    const { findInSvg } = this;
    // v1.142.0 moved relief icons from the svg to pack.relief, rendered within the viewport only
    const terrainEl = findInSvg("terrain");
    if (terrainEl) {
      // v1.142.0 moved the relief style from the #terrain attributes to the style store
      const set = terrainEl.getAttribute("set");
      styles.relief.options = {
        ...styles.relief.options,
        set: set && Relief.sets.includes(set as ReliefSet) ? (set as ReliefSet) : "simple",
        size: Number(terrainEl.getAttribute("size")) || 1,
        density: Number(terrainEl.getAttribute("density")) || 0.4
      };

      const iconElements = Array.from(terrainEl.querySelectorAll("use"));
      if (iconElements.length) {
        this.extractedRelief = iconElements.map(useEl => ({
          icon: (useEl.getAttribute("href") || useEl.getAttribute("xlink:href") || "").replace("#", ""),
          x: rn(Number(useEl.getAttribute("x")), 2),
          y: rn(Number(useEl.getAttribute("y")), 2),
          s: rn(Number(useEl.getAttribute("width")), 2)
        }));
      } else {
        terrainEl.style.display = "none";
      }
    }
  }

  private v1_144_0(): void {
    const { svg, findInSvg, data } = this;
    // v1.144.0 replaced the toggleLayer ids with layer ids
    const storedPresets: Record<string, string[]> | null = safeParseJSON(localStorage.getItem("presets") ?? "");
    if (storedPresets) {
      const remapped = Object.entries(storedPresets).map(([name, ids]) => [
        name,
        Array.isArray(ids) ? ids.map(id => LEGACY_LAYER_IDS[id] ?? id) : ids
      ]);
      localStorage.setItem("presets", JSON.stringify(Object.fromEntries(remapped)));
    }

    // legacy fog wrappers and duplicates hide the fogging layer from the order recovered below
    for (const container of svg.querySelectorAll("#map g#fogging-cont")) {
      container.replaceWith(...container.querySelectorAll("g#fogging"));
    }
    const [, ...duplicateFogging] = svg.querySelectorAll("#map g#fogging");
    for (const group of duplicateFogging) group.remove();

    // v1.144.0 moved the layers state into data[50]; without the svg there is none to recover
    if (findInSvg("map")) data[50] = JSON.stringify(recoverLayersState());

    function recoverLayersState(): LayersState {
      // legacy maps can hide layers with the `display` presentation attribute
      for (const layer of Layers.all) {
        const el = findInSvg<SVGGElement>(StylesUpdate.legacyGroupId(layer));
        if (el?.getAttribute("display") !== "none") continue;
        el.removeAttribute("display");
        el.style.display = "none";
      }

      const filled = (id: string) => Boolean(findInSvg(id)?.hasChildNodes());
      const has = (id: string, selector: string) => Boolean(findInSvg(id)?.querySelector(selector));
      const shown = (id: string) => findInSvg(id) && findInSvg(id)?.style.display !== "none";
      const labelsGroup = findInSvg("labels");
      const labelsState = labelsGroup?.dataset.layerActive;
      delete labelsGroup?.dataset.layerActive; // read once: data[50] owns the state from here on

      const active = [
        has("texture", "image") && "texture",
        filled("landHeights") && "heightmap",
        shown("lakes") && "lakes",
        filled("biomes") && "biomes",
        filled("cells") && "cells",
        filled("gridOverlay") && "grid",
        filled("coordinates") && "coordinates",
        shown("compass") && has("compass", "use") && "compass",
        filled("rivers") && "rivers",
        shown("terrain") && "relief",
        filled("relig") && "religions",
        filled("cults") && "cultures",
        filled("statesBody") && "states",
        filled("provs") && "provinces",
        shown("zones") && filled("zones") && "zones",
        shown("borders") && has("borders", "path") && "borders",
        shown("routes") && has("routes", "path") && "routes",
        filled("temperature") && "temperature",
        shown("ice") && "ice",
        shown("goods") && filled("goods") && "goods",
        shown("markets") && filled("markets") && "markets",
        shown("tradeAnimation") && "trade",
        has("prec", "circle") && "precipitation",
        has("population", "line") && "population",
        shown("emblems") && has("emblems", "use") && "emblems",
        shown("icons") && "burgIcons",
        (labelsState ? labelsState === "true" : filled("labels")) && "labels",
        shown("armies") && filled("armies") && "military",
        has("markers", "svg") && "markers",
        shown("ruler") && "rulers",
        shown("scaleBar") && "scaleBar",
        shown("vignette") && "vignette"
      ].filter(Boolean) as string[];

      const positions = new Map(
        Array.from(svg.querySelectorAll("#viewbox > *, #map > g"), (node, index) => [node.id, index])
      );
      const order = Layers.all
        .filter(layer => positions.has(StylesUpdate.legacyGroupId(layer)))
        .sort((a, b) => positions.get(StylesUpdate.legacyGroupId(a))! - positions.get(StylesUpdate.legacyGroupId(b))!)
        .map(layer => layer.id);

      return { order, active };
    }
  }

  private v1_145_0(): void {
    const { svg } = this;
    // Old maps can have duplicate groups
    const groups = new Set<SVGGElement>();
    for (const layer of Layers.all) {
      for (const group of svg.querySelectorAll<SVGGElement>(`#map g#${StylesUpdate.legacyGroupId(layer)}`)) {
        groups.add(group);
        for (const child of group.querySelectorAll<SVGGElement>("g[id]")) groups.add(child);
      }
    }

    // scoped to the parent: same-named groups under different parents are by design
    // (#burgIcons > g#city beside #anchors > g#city), only same-parent copies are duplicates
    const groupsById = new Map<string, SVGGElement[]>();
    for (const group of groups) {
      const key = `${(group.parentNode as Element | null)?.id ?? ""}>${group.id}`;
      const sameId = groupsById.get(key) ?? [];
      sameId.push(group);
      groupsById.set(key, sameId);
    }

    const declared = new Set<string>();
    for (const layer of Layers.all) {
      declared.add(StylesUpdate.legacyGroupId(layer));
      for (const child of layer.children) declared.add(child.id);
      for (const id of LEGACY_LAYER_CHILDREN[layer.id] ?? []) declared.add(id);
    }

    const isEmpty = (group: SVGGElement) => group.childElementCount === 0;
    for (const sameId of groupsById.values()) {
      const keep = sameId.find(group => !isEmpty(group)) ?? (declared.has(sameId[0].id) ? sameId[0] : undefined);
      for (const group of sameId) {
        if (group !== keep) group.remove();
      }
    }
  }

  private v1_146_0(): void {
    const { svg, data, findInSvg } = this;
    // v1.146.0 renamed the feature group to subtype and reused group for the svg rendering
    for (const feature of pack.features) {
      if (!feature) continue;
      feature.subtype = feature.group;
      feature.group = Features.getDefaultGroup(feature);
    }

    // the placement stored in the svg wins over the derived group
    for (const use of Array.from(svg.querySelectorAll("#coastline > g > use[data-f], #lakes > g > use[data-f]"))) {
      const feature = pack.features[Number(use.getAttribute("data-f"))];
      const group = (use.parentNode as SVGGElement).id;
      if (feature && group) feature.group = group;
    }

    // v1.146.0 preserves vertices dragged in the coastline and lake editors
    if (!data[51]) {
      const recovered = recoverMovedVertices();
      if (recovered) data[51] = JSON.stringify(recovered);
    }

    function recoverMovedVertices(): GraphOverrides | null {
      const FILL_LAYERS = ["statesBody", "provincesBody", "biomes", "cults", "relig"];
      const POINT = /-?[\d.]+(?:e-?\d+)?,-?[\d.]+(?:e-?\d+)?/g;

      const chains: string[][] = [];
      for (const layerId of FILL_LAYERS) {
        const paths = Array.from(findInSvg(layerId)?.querySelectorAll("path") || []);

        for (const path of paths) {
          if (path.getAttribute("fill") === "none") continue; // stroked gap paths are not full vertex chains

          for (const ring of (path.getAttribute("d") || "").split("Z")) {
            const chain = ring.match(POINT) || [];
            if (chain[chain.length - 1] === chain[0]) chain.pop(); // the ring is closed
            if (chain.length > 2) chains.push(chain);
          }
        }
      }
      if (!chains.length) return null; // no area layer was drawn, there is nothing to recover from

      const vertexByPoint = new Map<string, number>();
      pack.vertices.p.forEach((point, vertexId) => {
        vertexByPoint.set(String(point), vertexId);
      });

      const moved: Record<number, [Point, Point]> = {};
      let points = 0;
      let unresolved = 0;

      for (const chain of chains) {
        points += chain.length;
        unresolved += recoverChain(chain, vertexByPoint, moved);
      }

      if (!Object.keys(moved).length) return null;
      if (unresolved > points * 0.05) return null; // the svg does not match the graph, the result is not trustworthy

      log.info(`Recovered ${Object.keys(moved).length} moved vertices from the map svg`);
      return { pack: { vertices: { p: moved } } };
    }

    function distance([x1, y1]: Point, [x2, y2]: Point): number {
      return (x2 - x1) ** 2 + (y2 - y1) ** 2;
    }

    function recoverChain(
      chain: string[],
      vertexByPoint: Map<string, number>,
      moved: Record<number, [Point, Point]>
    ): number {
      const { vertices } = pack;
      const ids = chain.map(point => vertexByPoint.get(point) ?? null);
      const inChain = new Set(chain.filter((_, index) => ids[index] !== null));

      for (let resolved = true; resolved; ) {
        resolved = false;

        for (let index = 0; index < ids.length; index++) {
          if (ids[index] !== null) continue;

          const prev = ids[(index - 1 + ids.length) % ids.length];
          const next = ids[(index + 1) % ids.length];
          if (prev === null || next === null) continue;

          // the moved point is the vertex connecting its neighbors in the chain, and it's not there itself
          const candidates = vertices.v[prev].filter(
            vertexId => vertices.v[next].includes(vertexId) && !inChain.has(String(vertices.p[vertexId]))
          );
          if (!candidates.length) continue;

          const point = chain[index].split(",").map(Number) as Point;
          const vertexId = candidates.sort(
            (a, b) => distance(vertices.p[a], point) - distance(vertices.p[b], point)
          )[0];

          ids[index] = vertexId;
          inChain.add(chain[index]);
          moved[vertexId] = [vertices.p[vertexId], point];
          resolved = true;
        }
      }

      return ids.filter(vertexId => vertexId === null).length;
    }
  }

  private async v1_150_0(): Promise<void> {
    const { isOlderThan, svg, data } = this;
    // v1.145-1.147 stripped the layer style from saved maps; the migration harvest reads what this re-seeds
    if (!isOlderThan("1.145.0") && isOlderThan("1.148.0")) {
      const { styles: preset } = await StylePresetsService.load(options.map.style.preset || "default");
      StylesUpdate.restoreStrippedLayerStyles(svg, preset as Record<string, unknown>);
    }
    // v1.150.0 made the styles store the source of truth
    data[48] = await StylesUpdate.migrateStyles(svg, data[48]);
  }

  private v1_151_2(): void {
    const { data } = this;
    // v1.140-1.151 harvested the zoom auto-visibility display: none into the persisted label group
    // styles, and the store is applied over the saved svg, so the hidden tiers never came back
    const record = data[48] ? safeParseJSON(data[48]) : undefined;
    const groups: { attrs?: { style?: string | null } }[] = Object.values(record?.labels?.groups || {});
    for (const group of groups)
      if (group?.attrs) group.attrs.style = StylesUpdate.stripDisplay(group.attrs.style ?? null);
    if (record) data[48] = JSON.stringify(record);
  }

  private v1_152_0(): void {
    const { data, noteRenames } = this;
    // v1.152.0 moved notes off the flat array in data[4] and onto the entity each one describes
    type LegacyNote = { id: string; name: string; legend: string };
    const unattachedNotes: LegacyNote[] = [];

    const parsed: unknown = safeParseJSON(data[4]);
    const legacyNotes: LegacyNote[] = Array.isArray(parsed)
      ? parsed.filter(note => Boolean(note) && typeof note.id === "string" && typeof note.legend === "string")
      : [];

    // an element note (river12) comes before its label note (riverLabel12), so the two collide in that order
    legacyNotes.sort((a, b) => Number(a.id.includes("Label")) - Number(b.id.includes("Label")));

    // an empty legacy note holds no text to keep, so it is never carried over and never reported
    const orphan = (note: LegacyNote) => void (note.legend && unattachedNotes.push(note));

    // the labels editor titled a state or province note with the short name, the entity name is the full one
    const shortName = (ref: EntityRef): string | undefined =>
      ref.type === "state"
        ? pack.states?.find(({ i }) => i === ref.id)?.name
        : ref.type === "province"
          ? pack.provinces?.find(({ i }) => i === ref.id)?.name
          : undefined;

    const notedMarkers = new Set<Marker>();

    for (const note of legacyNotes) {
      const ref = MapEntities.resolveElement(noteRenames.get(note.id) ?? note.id);
      if (!ref) {
        orphan(note);
        continue;
      }

      if (ref.type === "marker") {
        // duplicate marker ids are repaired after this, so the second note for an id goes to the second
        // marker: the note is on the object the repair renumbers, and no longer addressed by the id
        const markers = (pack.markers || []).filter(({ i }) => i === ref.id);
        const marker = markers.find(candidate => !notedMarkers.has(candidate)) ?? markers[0];
        if (!marker) orphan(note);
        else {
          notedMarkers.add(marker);
          // the note title was the only name a marker had, unless it is the element id, which is no name
          if (note.name && note.name !== note.id) marker.name = note.name;
          if (note.legend) marker.note = marker.note ? `${marker.note}${note.legend}` : note.legend;
        }
        continue;
      }

      // a note titled differently from its entity keeps that title as a heading, so nothing is lost.
      // an untitled note was titled with its own element id, which is no title at all
      const named = note.name === note.id || note.name === MapEntities.getName(ref) || note.name === shortName(ref);
      const heading = note.name && !named ? `<h3>${note.name}</h3>` : "";
      if (!this.appendNote(ref, note.legend && `${heading}${note.legend}`) && ref.type !== "regiment") orphan(note);
    }

    for (const marker of pack.markers || []) marker.name ||= getDefaultMarkerName(marker.type);

    data[4] = ""; // the slot is positional, so it stays, empty

    // a note with nothing left to describe cannot be kept, so the text is offered back to the user
    if (unattachedNotes.length) {
      log.warn(`[Map update] ${unattachedNotes.length} note(s) belong to no map element`);

      const rows = unattachedNotes.map(note => [note.id, note.name, note.legend]);

      Dialog.confirm({
        title: t("Notes without an element"),
        message: `${t("Notes describing an element that no longer exists cannot be kept: {{notes}}", { notes: unattachedNotes.length })}<br>${t("Download them to keep the text outside the generator.")}`,
        confirm: t("Download"),
        cancel: t("Discard"),
        onConfirm: () => Csv.download("Unattached notes", ["id", "name", "note"], rows)
      });
    }
  }

  private v1_153_0(): void {
    const { data, svg } = this;
    // v1.153.0 made the feature group a pure rendering choice, separate from the subtype generators read
    const lakeSubtypes = new Set<string>(LAKE_SUBTYPES);
    const oceanSubtypes = new Set<string>(OCEAN_SUBTYPES);
    const oceanAreas = new Map<number, number>(); // the polygon area of an ocean collapsed to 0
    if (pack.features.some(feature => feature?.type === "ocean")) {
      for (const cellId of pack.cells.i) {
        const featureId = pack.cells.f[cellId];
        if (pack.features[featureId]?.type === "ocean") {
          oceanAreas.set(featureId, (oceanAreas.get(featureId) ?? 0) + pack.cells.area[cellId]);
        }
      }
    }
    for (const feature of pack.features) {
      if (!feature) continue;
      if (feature.type === "ocean") {
        // oceans carried a landmass group and whatever the old group field held; they are not drawn
        delete (feature as Partial<Feature>).group;
        if (!oceanSubtypes.has(feature.subtype)) feature.subtype = Features.getOceanSubtype(feature);
        feature.area = oceanAreas.get(feature.i) ?? 0;
      } else if (feature.type === "lake" && !lakeSubtypes.has(feature.subtype)) {
        feature.subtype = "freshwater"; // the old lake editor wrote custom group names into the subtype
      }
      if (feature.name) continue; // islands and oceans were nameless before
      const culture = pack.cultures[pack.cells.culture[feature.shoreline?.[0] || feature.firstCell]];
      feature.name = feature.type === "ocean" || !culture ? Toponyms.sea(feature).name : Names.getStem(culture.base);
    }

    // custom lake groups lived only in the svg; the styles record now keeps them under lakes.groups
    const record = data[48] ? safeParseJSON(data[48]) : undefined;
    if (record?.lakes) {
      if (!record.lakes.groups) record.lakes = { groups: record.lakes };
      const groups: StylesData["lakes"]["groups"] = record.lakes.groups;
      const template = groups.freshwater || Object.values(groups)[0];
      for (const el of Array.from(svg.querySelectorAll<SVGGElement>("#lakes > g"))) {
        if (!el.id) continue;
        if (!groups[el.id] && template) groups[el.id] = StylesUpdate.lakeGroupFromSvg(el, template);
      }
    }
    const empty = (["burgIcons", "anchors"] as const).filter(type => {
      const groups = record?.burgIcons?.[type]?.groups;
      return groups && !Object.keys(groups).length;
    });
    if (empty.length) {
      // the harvest is already the merged shape; split it back into the two records this version keeps
      const harvested = StylesUpdate.stylesFromMap(svg);
      for (const type of empty) {
        record.burgIcons[type].groups = Object.fromEntries(
          Object.entries(harvested.burgIcons.groups).map(([name, entry]) => [
            name,
            type === "burgIcons" ? entry.groups.icons : entry.groups.anchors
          ])
        );
      }
    }
    if (record) data[48] = JSON.stringify(record);
  }

  private v1_153_2(): void {
    const { data } = this;
    // the 1.61 step wrote the "no pattern" href unquoted, leaving the text width="100" as the pattern
    const isBroken = (href: unknown) => typeof href === "string" && href !== "" && !/^(\.\/images\/|data:)/.test(href);
    const record = data[48] ? safeParseJSON(data[48]) : undefined;
    if (isBroken(record?.ocean?.options?.pattern)) {
      record.ocean.options.pattern = "";
      data[48] = JSON.stringify(record);
    }
  }

  private async v1_154_0(): Promise<void> {
    const { data, extractedRelief, findInSvg } = this;
    // v1.154.0 pinned the string attr formats and folded the fields that mirrored an attr into the attr
    const record = data[48] ? safeParseJSON(data[48]) : undefined;
    if (record) {
      // anchors ignored their icon before ports became stylable (a pre-1.150 record is already renamed)
      for (const group of Object.values(record.burgIcons?.anchors?.groups ?? {}) as { options?: { icon?: string } }[]) {
        if (group?.options?.icon === "#icon-circle" || group?.options?.icon === "#burgs-atlas-circle") {
          group.options.icon = "#ports-anchor";
        }
      }
      StylesUpdate.normalizeStyles(record);
      // these icons were drawn at half scale, outline included; their files are now at the set's scale
      const halfScale = [
        "burgs-atlas-circle-dotted",
        "burgs-atlas-circle-rayed",
        "burgs-atlas-diamond-dotted",
        "ports-harbor"
      ];
      type Part = { attrs?: Record<string, unknown>; options?: { icon?: string } };
      for (const entry of Object.values(record.burgIcons?.groups ?? {}) as { groups?: Record<string, Part> }[]) {
        for (const part of Object.values(entry?.groups ?? {})) {
          if (!part?.attrs || !halfScale.includes(part.options?.icon ?? "")) continue;
          part.attrs["stroke-width"] = ((part.attrs["stroke-width"] as number | null) ?? 1) / 2;
        }
      }
      data[48] = JSON.stringify(record);
    }

    // v1.154.0 changed the relief icons data format
    const { set: incomingSet, size: incomingSize } = Styles.parse(data[48] ? safeParseJSON(data[48]) : undefined).relief
      .options;
    function migrateReliefIcon(icon: LegacyReliefIcon, styleSet: ReliefSet, styleSize: number): ReliefIcon {
      const match = icon.icon.match(/^relief-(\w+)-(\d+)(-bw|-illustrated)?$/);
      if (!match) throw new Error(`Invalid legacy relief icon: ${icon.icon}`);
      const [, type, number, suffix] = match;
      if (!Relief.isType(type)) throw new Error(`Unknown legacy relief type: ${type}`);
      const shared = ["mount", "hill", "dune", "deciduous", "conifer", "acacia", "palm", "grass", "swamp"].includes(
        type
      );
      const n = Number(number);
      const set =
        suffix === "-bw"
          ? "gray"
          : suffix === "-illustrated"
            ? "illustrated"
            : shared && n === 1
              ? "simple"
              : "colored";
      const variant = suffix !== "-illustrated" && shared && n > 1 ? n - 1 : n;
      let { x, y, s } = icon;
      if (icon.icon === "relief-grass-1") {
        // the extracted art carries the old 1.2 scale in its viewBox: shrink the drawn box around its center
        const drawn = s / 1.2;
        x += (s - drawn) / 2;
        y += (s - drawn) / 2;
        s = drawn;
      }
      // size is a render multiplier now and the renderer anchors it at the icon's centre, so the stored
      // base is drawn / size and x/y move to keep that centre — the array's z-order key — in place
      const base = s / styleSize;
      x += (s - base) / 2;
      y += (s - base) / 2;
      return { ...Relief.ref(type as ReliefIconType, variant, set !== styleSet ? set : undefined), x, y, s: base };
    }

    const storedRelief: (ReliefIcon | LegacyReliefIcon)[] = extractedRelief ?? pack.relief ?? [];
    const isLegacyReliefIcon = (icon: ReliefIcon | LegacyReliefIcon): icon is LegacyReliefIcon => "icon" in icon;
    pack.relief = storedRelief.flatMap(icon => {
      if (!isLegacyReliefIcon(icon)) return [icon];
      try {
        return [migrateReliefIcon(icon, incomingSet, incomingSize || 1)];
      } catch {
        log.warn(`Skipping unknown legacy relief icon: ${icon.icon}`);
        return [];
      }
    });
    // the migration resizes boxes about their centre, which moves their bottoms
    pack.relief.sort(Relief.byBottom);

    // v1.154.0 stores a biome's relief pool as weighted entries, not as a list of repeated entries
    for (const biome of options.map.biomes) {
      const pool: unknown = biome.icons;
      if (!Array.isArray(pool)) continue;
      biome.icons = {};
      for (const entry of pool) biome.icons[entry] = { weight: (biome.icons[entry]?.weight ?? 0) + 1 };
    }

    // v1.154.0 derives symbol ids from the icon set directories: good-<name> is goods-<name>, uploads are custom-goods-<id>
    const goodIconId = (icon: string): string =>
      icon.replace(/^good-custom-/, "custom-goods-").replace(/^good-/, `${Goods.iconSet.id}-`);
    for (const good of options.map.goods) if (good.icon) good.icon = goodIconId(good.icon);

    // merging states kept the merged regiments' old state and could repeat an id; regiments are addressed by
    // their state and id since v1.154.0
    for (const state of pack.states ?? []) {
      const military = state?.military ?? [];
      const ids = new Set<number>();
      let next = Math.max(-1, ...military.map(({ i }) => i)) + 1;
      for (const regiment of military) {
        regiment.state = state.i;
        if (ids.has(regiment.i)) regiment.i = next++;
        ids.add(regiment.i);
      }
    }

    // v1.154.0 made every icon slot a bare symbol id: goods uploads (data[45], written empty since) and inline
    // images become custom icons, text becomes glyphs. The style record is converted by normalizeStyles above
    const kept = new Set(CustomIcons.all.map(icon => icon.id));
    if (data[45]) adoptGoodsUploads(data[45]);
    StylesUpdate.adoptLegacyIconSlots([
      ...options.map.goods,
      ...(pack.markers ?? []),
      ...(pack.states ?? []).flatMap(state => state?.military ?? []),
      ...options.map.military.units
    ]);

    const emblemIcons = migrateLegacyCustomEmblems();
    /** custom emblems as picture emblems; the icons they use */
    function migrateLegacyCustomEmblems(): Set<string> {
      const used = new Set<string>();
      const pictures = new Map(
        CustomIcons.all.filter(icon => icon.kind === "image").map(icon => [icon.content, icon.id])
      );
      for (const [type, entities] of [
        ["state", pack.states ?? []],
        ["province", pack.provinces ?? []],
        ["burg", pack.burgs ?? []]
      ] as const) {
        for (const entity of entities) {
          const coa = entity.coa as typeof entity.coa & { custom?: boolean };
          if (!coa?.custom) continue;
          const definition = findInSvg(`${type}COA${entity.i}`);
          // a removed entity is never drawn again, so its picture would only clutter the Custom icons
          const icon = entity.removed ? "" : legacyEmblemIcon(definition, pictures);
          entity.coa = { icon, ...Emblems.placement(coa) };
          if (icon) used.add(icon);
        }
      }
      return used;

      /** A custom emblem's picture as a custom icon, one per distinct image; none when its definition is gone.
       * Uploads are an svg holding one image since v1.89.21; earlier SVG uploads were kept as their own markup */
      function legacyEmblemIcon(definition: Element | null, pictures: Map<string, string>): string {
        if (!definition) return "";
        const image =
          definition.children.length === 1 && definition.firstElementChild?.tagName === "image"
            ? definition.firstElementChild
            : null;
        const content = image?.getAttribute("href") ?? image?.getAttribute("xlink:href") ?? "";
        if (/^(data:image\/|https?:\/\/)/.test(content)) {
          let icon = pictures.get(content);
          if (!icon) {
            icon = CustomIcons.add({ kind: "image", content, viewBox: IMAGE_FRAME }).id;
            pictures.set(content, icon);
          }
          return icon;
        }
        const svg = sanitizeSvgIcon(definition.outerHTML);
        if (!svg) return "";
        const id = CustomIcons.newId();
        scopeSvgIcon(svg, id);
        return CustomIcons.add({ id, ...IconPictures.fromSvg(svg) }).id;
      }
    }

    // old uploads were stored at full size: adopted rasters shrink to today's upload limits, emblems' to theirs
    for (const icon of CustomIcons.all) {
      if (kept.has(icon.id) || icon.kind !== "image") continue;
      const content = await IconPictures.shrink(icon.content, emblemIcons.has(icon.id) ? "emblem" : "icon");
      if (content !== icon.content) CustomIcons.update(icon.id, { content });
    }

    function adoptGoodsUploads(markup: string): void {
      const roots = new DOMParser().parseFromString(markup, "text/html").querySelectorAll("body > svg[id]");
      for (const root of roots) {
        const id = root.id.replace(/^good-custom-/, "custom-goods-");
        if (CustomIcons.get(id)) continue;

        const images = root.querySelectorAll("image");
        const href = images[0]?.getAttribute("href") ?? images[0]?.getAttribute("xlink:href") ?? "";
        if (images.length === 1 && root.children.length === 1 && href.startsWith("data:image/")) {
          CustomIcons.add({ id, kind: "image", content: href, viewBox: IMAGE_FRAME });
          continue;
        }

        const svg = sanitizeSvgIcon(root.outerHTML);
        if (!svg) continue;
        scopeSvgIcon(svg, id);
        CustomIcons.add({ id, ...IconPictures.fromSvg(svg) });
      }
    }
  }

  private v1_154_1(): void {
    const { data } = this;
    // a biome's relief spacing held within each cell only, so a sparse pool placed one icon per cell, or in
    // density/10 of the cells below 10. Now it holds across cells: raise the density to place as many (fit on generated maps)
    const biomes = options.map.biomes.filter(biome => biome.iconsDensity);
    const { cells } = pack;
    const land = biomes.length ? Array.from(cells.i).filter(i => cells.h[i] >= 20) : [];
    const cellArea = land.reduce((sum, i) => sum + cells.area[i], 0) / land.length;
    const styleDensity = Styles.parse(data[48] ? safeParseJSON(data[48]) : undefined).relief.options.density || 1;
    for (const biome of land.length ? biomes : []) {
      const density = biome.iconsDensity;
      const perCell = 11.5 * Math.min(density, 10) ** 0.78 * (124 / cellArea) ** 0.55 * (0.4 / styleDensity);
      biome.iconsDensity = Math.max(density, Math.min(Math.round(perCell), 250));
    }
  }

  private v1_155_0(): void {
    // v1.155.0 added tags to every taggable entity
    const { states, provinces, cultures, religions, burgs, markers, rivers, routes, zones, features } = pack;
    const regiments = (states ?? []).flatMap(state => state?.military ?? []);
    const tagged = [
      states,
      provinces,
      cultures,
      religions,
      burgs,
      markers,
      rivers,
      routes,
      zones,
      features,
      options.map.goods
    ];
    for (const entity of [...tagged, regiments].flat() as { tags?: unknown }[]) {
      if (entity && typeof entity === "object" && !Array.isArray(entity.tags)) entity.tags = [];
    }

    // v1.155.0 added state.tariffs
    for (const state of pack.states ?? []) {
      if (state) ((state.economy ?? state) as Partial<StateFinance>).tariffs = States.defineTariffs(state); // flat unless the 1.124 step ran
    }

    // journeys take plain colors only since v1.155.0: a hatching keeps its color
    for (const journey of pack.journeys ?? []) {
      for (const item of [journey, ...(journey.segments ?? [])]) {
        const hatched = item.color && Hatches.parse(item.color);
        if (hatched) item.color = hatched.color;
      }
    }
  }

  private v1_156_0(): void {
    const { findInSvg } = this;
    // v1.156.0 moved the legend boxes from the svg to pack.legends
    const layer = findInSvg("legend");
    const boxes: { name: string; data: string | null }[] = [];
    if (layer?.hasAttribute("data")) {
      // a map saved before the legend could hold several boxes kept its one box on the layer
      boxes.push({
        name: layer.querySelector("#legendLabel")?.textContent || "Legend",
        data: layer.getAttribute("data")
      });
    } else {
      for (const box of Array.from(layer?.children ?? [])) {
        const name = box.getAttribute("data-legend");
        // the 1.155 Altitude rows hold rgb() colours with commas; the box is shown again from its toggle
        if (name !== null && name !== "Altitude") boxes.push({ name, data: box.getAttribute("data") });
      }
    }

    // a row is "id,color,label", and the label is the rest of it: it can hold commas
    const toItem = (row: string): LegendItem => {
      const [id = "", color = "", ...label] = row.split(",");
      return [id, color, label.join(",")];
    };
    pack.legends = boxes.map(({ name, data }) => ({
      name,
      items: (data || "").split("|").filter(Boolean).map(toItem)
    }));
  }

  private v1_157_0(): void {
    const { data, isOlderThan } = this;
    // v1.157.0 spaces contours in height units, not generator heights: keep about as many lines
    const record = data[48] ? safeParseJSON(data[48]) : undefined;
    const land = record?.heightmap?.groups?.landHeights?.options?.contours;
    const ocean = record?.heightmap?.groups?.oceanHeights?.options?.contours;
    const isLegacy = (contours?: { interval?: number }) => Number(contours?.interval) >= 1 && contours!.interval! <= 20;
    if (isLegacy(land) || isLegacy(ocean)) {
      const [low = SEA_LEVEL, high = SEA_LEVEL] = extent(grid.cells.h);
      const ratio = getHeightUnitRatio();
      // the old levels ran from sea level in steps of the interval, up to 100 or down to 0
      if (isLegacy(land)) {
        const count = Math.ceil((Math.min(high, 100) - SEA_LEVEL) / land.interval) - 1;
        land.interval = getContourInterval(count, heightToMeters(high) * ratio);
      }
      if (isLegacy(ocean)) {
        const count = Math.ceil((SEA_LEVEL - Math.max(low, 0)) / ocean.interval) - 1;
        ocean.interval = getContourInterval(count, -heightToMeters(low) * ratio);
      }
    }

    // v1.157.0 keeps regiments in population points, not people
    const { scale } = options.map.units.population;
    const toPoints = (regiment: Regiment) => {
      regiment.a = (regiment.a || 0) / scale;
      for (const unit of Object.keys(regiment.u ?? {})) regiment.u[unit] /= scale;
      regiment.children?.forEach(toPoints);
    };
    // pre-1.3 maps got their regiments from the 1.3 step, already in points
    if (!isOlderThan("1.3.0")) for (const state of pack.states ?? []) state.military?.forEach(toPoints);

    // v1.157.0 draws rivers in style groups, as routes are: they all start in the default one
    for (const river of pack.rivers ?? []) river.group ??= "regular";
    if (record) {
      StylesUpdate.groupRiverStyles(record);
      data[48] = JSON.stringify(record);
    }

    // v1.157.0 draws Armoria API pictures as blazons where it can; the rest follow the API
    const pictures = new Set<string>();
    for (const entity of [...(pack.states ?? []), ...(pack.provinces ?? []), ...(pack.burgs ?? [])]) {
      if (!entity?.coa || !("icon" in entity.coa)) continue;
      const { icon } = entity.coa;
      const blazon = Armoria.pictureCoa(CustomIcons.get(icon));
      if (!blazon || !isDrawable(blazon)) continue;
      entity.coa = { ...blazon, ...Emblems.placement(entity.coa) };
      pictures.add(icon);
    }
    for (const icon of CustomIcons.all) {
      if (icon.kind !== "image") continue;
      const content = Armoria.migrateLink(icon.content);
      if (pictures.has(icon.id) && !Object.keys(Icons.uses(icon.id)).length) CustomIcons.remove(icon.id);
      else if (content !== icon.content) CustomIcons.update(icon.id, { content });
    }

    // v1.157.0 moves state finances to state.economy, with market fees, corruption and the budget
    const FINANCE_KEYS = ["salesTax", "pollTax", "marketFee", "treasury", "tariffs"] as const;
    for (const state of pack.states ?? []) {
      if (!state) continue;
      const legacy = state as State & Partial<StateFinance>;
      const { salesTax = 0, pollTax = 0, tariffs = [], treasury = 0 } = legacy;
      for (const key of FINANCE_KEYS) delete legacy[key];
      // the v1.124.0 step sets it for older maps; the old treasury held one run's taxes
      state.economy ??= { ...noFinance(), salesTax, pollTax, tariffs, collected: treasury, treasury };
      state.economy.marketFee = States.defineMarketFee(state);
      state.economy.budget = States.defineBudget(state, States.defineCorruption(state));
      state.economy.adjustments ??= [];
    }

    // v1.157.0 charges carriage per good, adds development tiers and places deposits by count per good
    for (const good of options.map.goods) {
      good.carriage ??= Goods.getDefaultCarriage(good);
      good.development ??= Goods.getDefaultDevelopment(good.name);
    }
    function migrateDeposits() {
      const counts: number[] = [];
      for (const goodId of pack.cells.good) counts[goodId] = (counts[goodId] || 0) + 1;
      for (const good of options.map.goods as (Good & { chance?: number })[]) {
        const count = counts[good.i] || 0;
        if (good.chance && good.distribution)
          good.deposits = count
            ? [Math.max(1, Math.round(count * 0.75)), Math.max(1, Math.round(count * 1.25))]
            : (Goods.getDefaultDeposits(good.name) ?? [1, 2]);
        delete good.chance;
      }
    }
    if (options.map.goods.some(good => "chance" in good)) migrateDeposits();

    for (const burg of pack.burgs ?? []) delete (burg as { market?: number } | undefined)?.market;

    /** v1.157.0 keeps each cell's technological development */
    const addDevelopment = () => {
      if (!pack.cells?.h || !pack.cultures || pack.cells.development?.length) return;
      const biomes = Biomes.getDefault();
      for (const biome of options.map.biomes) if (biome) biome.development ??= biomes[biome.i]?.development ?? 0;
      for (const culture of pack.cultures ?? [])
        if (culture?.i && !culture.removed)
          culture.development ??= this.getCultureDevelopment(culture.name) ?? DEFAULT_DEVELOPMENT;
      Development.generate();
    };
    addDevelopment();

    /** v1.157.0 sums a burg's trades by market, good and kind. Trade between markets has no burg */
    function migrateEconomyRun() {
      type LegacyDeal = {
        seller: number;
        sellerType: "burg" | "market";
        buyer: number;
        buyerType: "burg" | "market";
        good: number;
        units: number;
        price: number;
        tax?: number;
        tariff?: number;
      };
      const goods = new Set(options.map.goods.map(good => good.i));
      const markets = new Set(pack.markets?.map(market => market.i));
      const isBurg = (id: number) => Boolean(pack.burgs?.[id]?.i && !pack.burgs[id].removed);

      const legacy = (pack.deals ?? []) as unknown as LegacyDeal[];
      const lastSale = legacy.findLastIndex(deal => deal.sellerType === "burg"); // burgs bought their needs after all had sold
      const deals = new Map<string, Deal>();
      legacy.forEach((deal, id) => {
        if (deal.sellerType === deal.buyerType) return;
        const selling = deal.sellerType === "burg";
        const [burgId, marketId] = selling ? [deal.seller, deal.buyer] : [deal.buyer, deal.seller];
        if (!isBurg(burgId) || !markets.has(marketId) || !goods.has(deal.good)) return;
        const kind = selling ? DEAL_KINDS.sale : id < lastSale ? DEAL_KINDS.input : DEAL_KINDS.demand;
        const key = `${burgId}-${marketId}-${deal.good}-${kind}`;
        const summed = deals.get(key) ?? ([burgId, marketId, deal.good, kind, 0, 0, 0, 0, 0] as Deal);
        const units = summed[4] + deal.units;
        summed[5] = units ? (summed[4] * summed[5] + deal.units * deal.price) / units : 0;
        summed[4] = units;
        summed[6] += deal.tax || 0;
        summed[7] += deal.tariff || 0;
        deals.set(key, summed);
      });
      pack.deals = [...deals.values()];
      for (const deal of pack.deals) {
        deal[4] = rn(deal[4], 2);
        deal[5] = rn(deal[5], 4);
        deal[6] = rn(deal[6], 2);
        deal[7] = rn(deal[7], 2);
      }

      for (const burg of pack.burgs ?? []) {
        if (!burg?.i) continue;
        const made: number[] = [];
        for (const { goodId, units } of (burg.production ?? []) as unknown as { goodId?: number; units: number }[])
          if (goodId !== undefined && goods.has(goodId)) made[goodId] = (made[goodId] || 0) + units;
        burg.production = made.flatMap((units, goodId) => (units ? [[goodId, rn(units, 2)]] : []));
      }

      if (pack.cells?.i) pack.cells.prosperity ??= new Uint8Array(pack.cells.i.length); // rural days were not kept

      // the old run kept no state spending: the army, court and infrastructure count as fully kept until the next run
      for (const state of pack.states ?? []) {
        if (!state?.i || state.removed) continue;
        const people = (state.urban || 0) + (state.rural || 0);
        const { spent } = state.economy;
        spent.military = Military.getUpkeepNeed(state.i);
        spent.court = rn(PROVISION_NEED.court * people, 2);
        spent.infrastructure = rn(PROVISION_NEED.infrastructure * people, 2);
      }
    }
    migrateEconomyRun();
  }

  private v1_159_0(): void {
    // v1.159.0 keeps wars, alliances and vassalages as events and retires the Relations history
    migrateHistory();
    function migrateHistory(): void {
      const { year } = options.map.lore.calendar;
      const random = Alea(`${options.map.seed}:history:update`);
      const states = (pack.states ?? []) as (State & { campaigns?: LegacyCampaign[] })[];
      const living = states.filter(state => state.i && !state.removed);
      const age = () => Math.max(1, Math.round(5 + random() * 60));

      const campaigns = new Map<string, LegacyCampaign>();
      for (const state of states) {
        for (const campaign of state.campaigns ?? []) {
          const key = [campaign.name, campaign.start, campaign.attacker, campaign.defender].join("|");
          if (!campaigns.has(key)) campaigns.set(key, campaign);
        }
        delete state.campaigns;
      }
      const isLiving = (id: number) => Boolean(id && states[id] && !states[id].removed);
      const relation = (a: number, b: number) => (isLiving(a) && isLiving(b) ? states[a].diplomacy?.[b] : undefined);

      const past = [...campaigns.values()]
        .filter(campaign => campaign.end !== undefined)
        .sort((a, b) => a.start - b.start || a.name.localeCompare(b.name) || a.attacker - b.attacker);
      const kept = History.pick(past, History.sampleSize(living.length), random).sort((a, b) => a.start - b.start);
      const ongoing = [...campaigns.values()].filter(campaign => campaign.end === undefined);

      for (const campaign of [...kept, ...ongoing]) {
        const { name, start, attacker, defender } = campaign;
        // old versions left a war going on after peace: one whose leaders are no longer at war is over by now
        const over = campaign.end === undefined && relation(attacker, defender) !== "Enemy";
        const end = over ? year : campaign.end;
        const attackers = [attacker];
        const defenders = defender ? [defender] : [];
        if (end === undefined && defender)
          for (const state of living) {
            if (state.i === attacker || state.i === defender) continue;
            const [againstAttacker, againstDefender] = [relation(state.i, attacker), relation(state.i, defender)];
            if (againstAttacker === "Enemy" && againstDefender !== "Enemy") defenders.push(state.i);
            if (againstDefender === "Enemy" && againstAttacker !== "Enemy") attackers.push(state.i);
          }
        Events.add({
          type: "war",
          name,
          start: Dates.ofYear(start),
          ...(end !== undefined && { end: Dates.ofYear(Math.max(end, start)) }),
          attackers,
          defenders,
          tags: ["war"],
          auto: true
        });
      }

      for (const state of living) {
        state.diplomacy?.forEach((value, other) => {
          if (other <= state.i && value !== "Vassal") return;
          const atWar = Events.list({ type: "war", ongoing: true, state: state.i, against: other }).length > 0;
          if (value === "Enemy" && !atWar && isLiving(other)) {
            Events.add({
              type: "war",
              name: Events.pairName(state.i, other, "War"),
              start: Dates.ofYear(year - age()),
              attackers: [state.i],
              defenders: [other],
              tags: ["war"],
              auto: true
            });
          }
          const held = Events.list({ type: "vassalage", ongoing: true }).some(
            event => event.vassal === state.i && event.suzerain === other
          );
          if (value === "Vassal" && isLiving(other) && !held)
            Events.add({
              type: "vassalage",
              name: `${state.name} under ${states[other].name}`,
              start: Dates.ofYear(year - age()),
              suzerain: other,
              vassal: state.i,
              tags: ["vassalage"],
              auto: true
            });
        });
      }

      const chronicle = (states[0]?.diplomacy ?? []) as unknown[];
      const entries = chronicle.filter((entry): entry is string[] => Array.isArray(entry) && entry.length > 0);
      if (entries.length) {
        const escapeText = (text: string) =>
          String(text)
            .replace(/&(?!#?\w+;)/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;");
        const note = entries
          .map(
            ([title, ...lines]) =>
              `<p><b>${escapeText(title)}</b>${lines.map(line => `<br>${escapeText(line)}`).join("")}</p>`
          )
          .join("");
        const present = Dates.ofYear(year);
        Events.add({
          type: "custom",
          name: "Relations history",
          start: present,
          end: present,
          tags: ["relations"],
          note
        });
      }
      if (states[0]) delete states[0].diplomacy;
    }

    // v1.160.0 moves Armoria API off the retired armoria.vercel.app host
    for (const icon of CustomIcons.all) {
      if (icon.kind !== "image") continue;
      const content = Armoria.migrateLink(icon.content);
      if (content !== icon.content) CustomIcons.update(icon.id, { content });
    }
  }

  private v1_162_1(): void {
    const { data } = this;
    // a map older than v1.150.0 loaded in v1.154.0-1.162.0 lost the colour of its relief and goods icon lines
    const record = data[48] ? safeParseJSON(data[48]) : undefined;
    const relief = record?.relief?.attrs;
    const goodsIcons = record?.goods?.groups?.goodsIcons?.attrs;
    if (relief?.stroke === null) {
      relief.stroke = Styles.defaults.relief.attrs.stroke;
    }
    if (goodsIcons?.stroke === null) {
      goodsIcons.stroke = Styles.defaults.goods.groups.goodsIcons.attrs.stroke;
    }
    if (record) {
      data[48] = JSON.stringify(record);
    }
  }

  private v1_163_0(): void {
    const { data } = this;
    // v1.163.0 reworks the climate model

    // the bands of the Temperature layer no longer lie over one another: the same look takes twice the opacity
    const record = data[48] ? safeParseJSON(data[48]) : undefined;
    const temperature = record?.temperature?.attrs;
    const opacity = Number(temperature?.["fill-opacity"]);
    if (opacity > 0) {
      temperature["fill-opacity"] = Math.min(1, opacity * 2);
      data[48] = JSON.stringify(record);
    }
  }

  private v1_163_1(): void {
    const { data } = this;
    // old maps keep lakes under the landmass: v1.163.0 slotted the new Köppen layer after lakes, hidden by the land
    const layers: LayersState | undefined = data[50] ? safeParseJSON(data[50]) : undefined;
    if (!layers?.order.includes("biomes")) return;
    if (layers.order.indexOf("koppen") > layers.order.indexOf("landmass")) return;

    layers.order = layers.order.filter(id => id !== "koppen");
    layers.order.splice(layers.order.indexOf("biomes"), 0, "koppen");
    data[50] = JSON.stringify(layers);
  }

  private v1_163_2(): void {
    // v1.163.2 lets a coastline be drawn with other curves: the settings a feature has of its own name one too
    for (const feature of pack.features) if (feature?.coastline) feature.coastline.curve ??= "default";
  }

  private v1_164_0(): void {
    const { data } = this;
    // v1.164.0 renames the debug layer to controls
    const layers: LayersState | undefined = data[50] ? safeParseJSON(data[50]) : undefined;
    if (!layers) return;
    layers.order = layers.order.map(id => (id === "debug" ? "controls" : id));
    data[50] = JSON.stringify(layers);
  }

  private v1_165_0(): void {
    const { data } = this;

    retraceFeatures();
    /** Before v1.165.0 a lake could be outlined by an island within it, and an island by a lake within it */
    function retraceFeatures() {
      const { features } = pack;
      const outlines = features.flatMap(feature => feature?.vertices ?? []);
      if (unique(outlines).length === outlines.length) return; // a wrong outline repeats the inner feature's one

      Features.markupPack();
      const traced = pack.features;
      pack.features = features;

      for (const { i, type, vertices, area, shoreline, height } of traced.slice(1)) {
        const feature = features[i];
        if (type === "ocean" || feature?.type !== type || feature.vertices.includes(vertices[0])) continue;
        Object.assign(feature, { vertices, area, shoreline, height });
      }
    }

    const record = data[48] ? safeParseJSON(data[48]) : undefined;
    if (!record) return;
    // v1.165.0 draws labels on a canvas: their groups have no filter
    for (const { attrs } of Object.values<{ attrs?: Record<string, unknown> }>(record.labels?.groups ?? {})) {
      delete attrs?.filter;
    }
    StylesUpdate.placeCompassRose(record);
    data[48] = JSON.stringify(record);
  }

  /** v1.152.0 replaced the pipe-delimited settings string, the options in it and the coordinates record with one object */
  private readPipeSettings(data: string[]) {
    const settings = {
      seed: "",
      graph: { width: 1280, height: 800, points: 10000 },
      geography: {
        mapSize: 100,
        latitude: 50,
        longitude: 50,
        coordinates: { latT: 180, latN: 90, latS: -90, lonT: 320, lonW: -160, lonE: 160 }
      },
      climate: {
        temperature: { equator: 27, northPole: -30, southPole: -15 },
        precipitation: 100,
        winds: [225, 45, 225, 315, 135, 315]
      },
      cultures: { set: "world" },
      lore: { name: "", description: "", calendar: { year: 1000, era: "Era", eraShort: "E" } },
      units: {
        distance: { unit: "km", scale: 3 },
        area: { unit: "square" },
        height: { unit: "m", exponent: 2 },
        temperature: { unit: "\u00B0C" },
        population: { scale: 1000, urbanization: { rate: 1, density: 10 } }
      },
      labels: { groups: [] as MapData["labels"]["groups"] },
      style: { preset: "default" },
      military: { units: [] as MapData["military"]["units"] },
      transports: [] as MapData["transports"],
      burgs: { groups: [] as unknown[] },
      coastline: {
        enabled: true,
        maxDepth: 4,
        baseAmplitude: 1.5,
        amplitudeDecay: 0.9,
        minEdge: 1,
        smoothThreshold: 0.25,
        roughnessContrast: 1.5,
        roughnessScale: 60,
        lakeSmoothThreshMult: 2.0,
        variant: 0
      }
    };

    const oldHeader = data[0].split("|");
    const oldSettings = (data[1] || "").split("|");
    const oldCoordinates = safeParseJSON(data[2] ?? "");

    if (oldHeader[3]) settings.seed = oldHeader[3];
    if (oldHeader[4]) settings.graph.width = +oldHeader[4];
    if (oldHeader[5]) settings.graph.height = +oldHeader[5];
    settings.graph.points = getLegacyPoints(data[6], settings.graph.width, settings.graph.height);

    if (oldSettings[0]) settings.units.distance.unit = oldSettings[0];
    if (oldSettings[1]) settings.units.distance.scale = +oldSettings[1];
    if (oldSettings[2]) settings.units.area.unit = oldSettings[2];
    if (oldSettings[3]) settings.units.height.unit = oldSettings[3];
    if (oldSettings[4]) settings.units.height.exponent = +oldSettings[4];
    if (oldSettings[5]) settings.units.temperature.unit = oldSettings[5];
    if (oldSettings[12]) settings.units.population.scale = +oldSettings[12];
    if (oldSettings[13]) settings.units.population.urbanization.rate = +oldSettings[13];
    if (oldSettings[20]) settings.lore.name = oldSettings[20];
    if (oldSettings[22]) settings.style.preset = oldSettings[22];
    if (oldSettings[24]) settings.units.population.urbanization.density = +oldSettings[24];

    // very old maps kept the world configuration in the pipe string, and it wins over the object
    if (oldSettings[14]) settings.geography.mapSize = +oldSettings[14];
    if (oldSettings[15]) settings.geography.latitude = +oldSettings[15];
    if (oldSettings[16]) settings.climate.temperature.equator = +oldSettings[16];
    if (oldSettings[17]) settings.climate.temperature.northPole = +oldSettings[17];
    if (oldSettings[17]) settings.climate.temperature.southPole = +oldSettings[17];
    if (oldSettings[18]) settings.climate.precipitation = +oldSettings[18];
    if (oldSettings[25]) settings.geography.longitude = +oldSettings[25];

    // before v1.3 the slot held the winds array, since then the whole options object
    const oldSettings19 = safeParseJSON(oldSettings[19] ?? "");
    if (Array.isArray(oldSettings19)) settings.climate.winds = oldSettings19;
    const oldOptions = (Array.isArray(oldSettings19) ? null : oldSettings19) ?? {};

    if (oldOptions.labels) settings.labels = oldOptions.labels;
    if (oldOptions.military) settings.military.units = oldOptions.military;
    if (oldOptions.transports) settings.transports = oldOptions.transports;
    if (oldOptions.coastline) settings.coastline = oldOptions.coastline;
    if (oldOptions.burgs?.groups) settings.burgs.groups = oldOptions.burgs.groups;

    if (oldOptions.mapSize !== undefined) settings.geography.mapSize = oldOptions.mapSize;
    if (oldOptions.latitude !== undefined) settings.geography.latitude = oldOptions.latitude;
    if (oldOptions.longitude !== undefined) settings.geography.longitude = oldOptions.longitude;
    if (oldOptions.temperatureEquator !== undefined)
      settings.climate.temperature.equator = oldOptions.temperatureEquator;
    if (oldOptions.temperatureNorthPole !== undefined)
      settings.climate.temperature.northPole = oldOptions.temperatureNorthPole;
    if (oldOptions.temperatureSouthPole !== undefined)
      settings.climate.temperature.southPole = oldOptions.temperatureSouthPole;
    if (oldOptions.prec !== undefined) settings.climate.precipitation = oldOptions.prec;
    if (oldOptions.winds) settings.climate.winds = oldOptions.winds;
    if (oldOptions.year !== undefined) settings.lore.calendar.year = oldOptions.year;
    if (oldOptions.era) settings.lore.calendar.era = oldOptions.era;
    if (oldOptions.eraShort) settings.lore.calendar.eraShort = oldOptions.eraShort;

    // v1.140.0 moved the label settings into the labels section and the naming mode onto the state group
    // a pre-1.140 map carries no groups at all, so there is usually nothing here to write the mode onto
    if (oldOptions.stateLabelsMode) {
      const stateGroup = settings.labels.groups.find(group => group.type === "state");
      if (stateGroup) stateGroup.mode = oldOptions.stateLabelsMode;
      else settings.labels.groups.push({ ...Labels.getFallbackGroup("state"), mode: oldOptions.stateLabelsMode });
    }

    // v1.152.0 moved the mapCoordinates from own slot into the settings object
    if (oldCoordinates) settings.geography.coordinates = oldCoordinates;
    else delete (settings.geography as { coordinates?: unknown }).coordinates;

    return settings;

    function getLegacyPoints(serialized: string, width: number, height: number): number {
      const graph = safeParseJSON(serialized ?? "");
      if (typeof graph?.cellsDesired === "number" && graph.cellsDesired > 0) return graph.cellsDesired;

      // Frozen legacy density choices; spacing was rounded to two decimals when the grid was built.
      const counts = [1000, 2000, 5000, 10000, 20000, 30000, 40000, 50000, 60000, 70000, 80000, 90000, 100000];
      const count = counts.find(count => rn(Math.sqrt((width * height) / count), 2) === graph?.spacing);
      return count ?? (Array.isArray(graph?.points) && graph.points.length ? graph.points.length : 10000);
    }
  }

  /** Records an older version did not write, as those of a map with nothing in them */
  private addMissingRecords(data: string[]): void {
    data[29] ||= JSON.stringify([{ i: 0, name: "No religion" }]);
    data[30] ||= "[0]"; // provinces
    data[36] ||= "{}"; // the routes of each cell
    for (const index of LIST_RECORDS) data[index] ||= "[]";
    for (const index of CELL_RECORDS) data[index] ||= data[16].replace(/[^,]+/g, "0"); // a zero for each cell
  }

  // rendered for the geometry the steps measure, in a shadow root so its ids never meet the live map's
  private parseSvg(markup: string): ShadowRoot {
    const host = document.createElement("div");
    host.style.cssText =
      "position: fixed; width: 0; height: 0; overflow: hidden; visibility: hidden; pointer-events: none";
    document.body.append(host);
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = markup;
    return root;
  }

  /** v1.160.0 keeps the edited and custom name bases in `options.map.nameBases` under stable ids */
  async updateNameBases(data: string[]): Promise<void> {
    const legacy = NAME_BASES.slice(0, LEGACY_BASES).map(({ id }) => id);
    const taken = NAME_BASES.map(({ id }) => id);

    const stored = data[31] ? this.splitNameBases(data[31]) : [];
    const ids = stored.map(([name, min, max, doubled, , names = ""], index) => {
      if (names.split(",").length <= 2 && legacy[index]) return legacy[index];
      const id = NameBases.uniqueId(
        name,
        taken.filter(id => id !== legacy[index]) // a shipped base edited in its place
      );
      taken.push(id);
      NameBases.add(NameBases.compose(id, name, [+min, +max], names ? names.split(",") : [], doubled));
      return id;
    });

    for (const culture of (pack.cultures ?? []) as { base: string | number }[])
      if (typeof culture?.base === "number") culture.base = (data[31] ? ids : legacy)[culture.base] ?? legacy[0];
    await NameBases.loadUsed();
  }

  // the record never escaped its "/" separator: a slash typed into a field splits a base, so pieces are joined back to six fields
  private splitNameBases(record: string): string[][] {
    const bases: string[][] = [];
    let piece: string | null = null;
    for (const part of record.split("/")) {
      piece = piece === null ? part : `${piece}/${part}`;
      if (piece.split("|").length < 6) continue;
      bases.push(piece.split("|"));
      piece = null;
    }
    if (piece !== null) bases.push(piece.split("|"));
    return bases;
  }

  /** Notes of one entity collide into one */
  private appendNote(ref: EntityRef, note: string): boolean {
    if (!note) return true;
    const existing = Notes.get(ref);
    return Notes.set(ref, existing ? `${existing}${note}` : note);
  }

  /** A predefined culture's development by name; sets naming at random are skipped */
  private getCultureDevelopment(name: string): number | undefined {
    if (!this.cultureDevelopments) {
      this.cultureDevelopments = new Map();
      for (const set of Object.keys(CULTURE_SETS)) {
        if (set === "english" || set === "random") continue;
        for (const culture of Cultures.getDefault(0, set))
          if (culture.development !== undefined) this.cultureDevelopments.set(culture.name, culture.development);
      }
    }
    return this.cultureDevelopments.get(name);
  }
}

export const MapUpdate = new MapUpdateService();
