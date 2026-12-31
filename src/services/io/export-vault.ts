// The map as an Obsidian vault: a Markdown note per entity with its data as properties, a Bases table per type,
// the .map file and the plugin that shows it beside the notes
import { ENTITY_TYPES, type EntityRef, type EntityTarget, type EntityType, MapEntities } from "@/model/map-entities";
import { mapHistory } from "@/model/map-history";
import { Meanings } from "@/model/society/names/meanings";
import { Events } from "@/model/story/events";
import { getArea, getAreaUnit, getCellPopulation, getPeople } from "@/model/units";
import { getFileName } from "@/services/io/file-name";
import { htmlToMarkdown } from "@/services/io/html-to-markdown";
import { Save } from "@/services/io/save";
import { savedMessage } from "@/services/platform";
import { Dialog } from "@/ui/dialog/dialog";
import { toast } from "@/ui/toasts";
import { isElectron } from "@/utils/environment";
import { downloadFile } from "@/utils/file-utils";
import { t } from "@/utils/i18n";
import { rn } from "@/utils/number-utils";
import { capitalize } from "@/utils/string-utils";
import pluginCode from "../../../obsidian-plugin/main.js?raw";
import pluginManifest from "../../../obsidian-plugin/manifest.json?raw";
import pluginStyles from "../../../obsidian-plugin/styles.css?raw";
import readme from "../../../obsidian-plugin/vault-readme.md?raw";

type Value = string | number | boolean | string[] | null | undefined;
type Properties = Record<string, Value>;

type NoteType = (typeof ENTITY_TYPES)[number];

/** The folder of each type and the columns of its table. A type with no table is exported only where it has a note */
const FOLDERS: Record<NoteType, { name: string; columns?: string[] }> = {
  state: { name: "States", columns: ["form", "capital", "culture", "population", "area", "burgs"] },
  province: { name: "Provinces", columns: ["form", "state", "capital", "population", "area", "burgs"] },
  burg: { name: "Burgs", columns: ["state", "province", "culture", "religion", "group", "population"] },
  marker: { name: "Markers", columns: ["kind", "state", "province"] },
  river: { name: "Rivers" },
  route: { name: "Routes" },
  feature: { name: "Geography" },
  zone: { name: "Zones" },
  journey: { name: "Journeys" },
  event: { name: "Events", columns: ["kind", "start", "end", "states", "parent"] },
  market: { name: "Markets" },
  regiment: { name: "Regiments" },
  addedLabel: { name: "Labels" },
  culture: { name: "Cultures", columns: ["kind", "origins", "population", "area"] },
  religion: { name: "Religions", columns: ["kind", "form", "deity", "culture", "population", "area"] },
  biome: { name: "Biomes" },
  good: { name: "Goods" }
};

const TERRITORIES = ["state", "province", "culture", "religion"] as const;
const BURG_FEATURES = ["capital", "port", "citadel", "walls", "plaza", "temple", "shanty"] as const;
const PLUGIN = "fantasy-map-generator"; // as in its manifest

type Territory = (typeof TERRITORIES)[number];
type Totals = { population: number; area: number; burgs: number };

/** A name that is safe as a file on any system and inside a [[link]] */
const toFileName = (name: string): string =>
  name
    .replace(/[\\/:*?"<>|#^[\]\p{Cc}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 100)
    .trim();

/** Properties as YAML: a JSON string or list is valid in it */
const toYaml = (properties: Properties): string =>
  Object.entries(properties)
    .filter(([, value]) => value != null && value !== "" && !(Array.isArray(value) && !value.length))
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}\n`)
    .join("");

class Vault {
  readonly files = new Map<string, string>(); // text by path
  readonly images = new Map<string, string>(); // base64 by path
  private readonly names = new Map<string, string>(); // file names by entity key
  private readonly taken = new Set<string>(); // lower-cased: some systems tell no case
  private readonly totals = this.countTotals();
  private readonly mapId = mapHistory.at(-1)?.created ?? 0;

  constructor() {
    this.taken.add("readme");
    const home = this.takeName(options.map.lore.name, "Map");
    const targets = ENTITY_TYPES.flatMap(type =>
      MapEntities.collect(type).filter(({ entity }) => FOLDERS[type].columns || entity.note)
    );
    for (const { ref } of targets) this.names.set(MapEntities.key(ref), this.takeName(MapEntities.getName(ref), ref));
    for (const target of targets) this.addNote(target);
    for (const type of ENTITY_TYPES) this.addTable(type);
    this.addHome(home);
    this.files.set(`${home}.map`, Save.prepareMapData());
    this.files.set("README.md", readme.replaceAll("{{map}}", home));
    this.addPlugin();
  }

  /** One name in the whole vault, as links go by the name alone */
  private takeName(name: string, owner: EntityRef | "Map"): string {
    const kind = owner === "Map" ? owner : capitalize(owner.type);
    const id = owner === "Map" ? "" : ` ${MapEntities.key(owner).split(":")[1]}`;
    const base = toFileName(name) || kind + id;
    const free = [base, `${base} (${kind})`, `${base} (${kind}${id})`].find(
      name => !this.taken.has(name.toLowerCase())
    );
    this.taken.add(free!.toLowerCase());
    return free!;
  }

  private link(type: EntityType, id: number | null | undefined): string | undefined {
    const name = id == null ? undefined : this.names.get(MapEntities.key({ type, id }));
    return name && `[[${name}]]`;
  }

  private links(type: EntityType, ids: readonly (number | null)[] = []): string[] {
    return ids.flatMap(id => this.link(type, id) ?? []);
  }

  private addNote({ ref, entity }: EntityTarget): void {
    const name = this.names.get(MapEntities.key(ref))!;
    const title = MapEntities.getName(ref);
    const properties = toYaml({
      type: ref.type,
      aliases: title && title !== name ? [title] : [],
      ...this.describe(ref),
      tags: entity.tags?.map(tag => tag.trim().replace(/[^\p{L}\p{N}_/-]+/gu, "-")),
      fmg_id: MapEntities.key(ref).replace(":", "-"), // Obsidian takes "burg:1" for a link
      fmg_map: this.mapId
    });
    const text = htmlToMarkdown(entity.note ?? "", src => this.saveImage(name, src));
    this.files.set(`${FOLDERS[ref.type as NoteType].name}/${name}.md`, `---\n${properties}---\n${text}\n`);
  }

  private saveImage(name: string, src: string): string {
    const embedded = /^data:image\/([\w+]+);base64,(.*)$/s.exec(src);
    if (!embedded) return src;
    const file = `${name} ${this.images.size + 1}.${embedded[1].replace("+xml", "")}`;
    this.images.set(`Attachments/${file}`, embedded[2]);
    return `../Attachments/${file}`;
  }

  private describe({ type, id }: EntityRef): Properties {
    if (type === "state") return this.describeState(id);
    if (type === "province") return this.describeProvince(id);
    if (type === "burg") return this.describeBurg(id);
    if (type === "marker") return this.describeMarker(id);
    if (type === "event") return this.describeEvent(id);
    if (type === "culture") return this.describeCulture(id);
    if (type === "religion") return this.describeReligion(id);
    return {};
  }

  private describeState(id: number): Properties {
    const { formName, capital, culture, diplomacy, meaning } = pack.states[id];
    const others = (stance: string) =>
      pack.states.filter(({ i, removed }) => i && !removed && diplomacy?.[i] === stance).map(({ i }) => i);
    return {
      form: formName,
      capital: this.link("burg", capital),
      culture: this.link("culture", culture),
      ...this.totals.state[id],
      allies: this.links("state", others("Ally")),
      enemies: this.links("state", others("Enemy")),
      suzerain: this.links("state", others("Vassal")), // a stance says what this state is to the other
      vassals: this.links("state", others("Suzerain")),
      meaning: meaning && Meanings.gloss(meaning)
    };
  }

  private describeProvince(id: number): Properties {
    const { formName, state, burg, meaning } = pack.provinces[id];
    return {
      form: formName,
      state: this.link("state", state),
      capital: this.link("burg", burg),
      ...this.totals.province[id],
      meaning: meaning && Meanings.gloss(meaning)
    };
  }

  private describeBurg(id: number): Properties {
    const burg = pack.burgs[id];
    const { province, religion } = pack.cells;
    return {
      state: this.link("state", burg.state),
      province: this.link("province", province[burg.cell]),
      culture: this.link("culture", burg.culture),
      religion: this.link("religion", religion[burg.cell]),
      group: burg.group,
      population: getPeople(0, burg.population),
      features: BURG_FEATURES.filter(feature => burg[feature]),
      meaning: burg.meaning && Meanings.gloss(burg.meaning),
      x: rn(burg.x, 2),
      y: rn(burg.y, 2)
    };
  }

  private describeMarker(id: number): Properties {
    const { type, cell, x, y } = pack.markers.find(({ i }) => i === id)!;
    return {
      kind: type,
      state: this.link("state", pack.cells.state[cell]),
      province: this.link("province", pack.cells.province[cell]),
      x: rn(x, 2),
      y: rn(y, 2)
    };
  }

  private describeEvent(id: number): Properties {
    const event = Events.get(id)!;
    const { type, start, end, parent } = event;
    return {
      kind: type,
      start,
      end,
      states: this.links("state", Events.statesOf(event)),
      parent: this.link("event", parent)
    };
  }

  private describeCulture(id: number): Properties {
    const { type, origins } = pack.cultures[id];
    const { population, area } = this.totals.culture[id] ?? {};
    return { kind: type, origins: this.links("culture", origins), population, area };
  }

  private describeReligion(id: number): Properties {
    const { type, form, deity, culture, origins } = pack.religions[id];
    const { population, area } = this.totals.religion[id] ?? {};
    return {
      kind: type,
      form,
      deity,
      culture: this.link("culture", culture),
      origins: this.links("religion", origins ?? []),
      population,
      area
    };
  }

  /** People, area and burgs of every territory, in one pass over the cells */
  private countTotals(): Record<Territory, Totals[]> {
    const totals: Record<Territory, Totals[]> = { state: [], province: [], culture: [], religion: [] };
    for (const cell of pack.cells.i) {
      if (pack.cells.h[cell] < 20) continue;
      const [rural, urban] = getCellPopulation(cell, pack);
      for (const type of TERRITORIES) {
        totals[type][pack.cells[type][cell]] ??= { population: 0, area: 0, burgs: 0 };
        const total = totals[type][pack.cells[type][cell]];
        total.population += rural + urban;
        total.area += pack.cells.area[cell];
        if (pack.cells.burg[cell]) total.burgs++;
      }
    }
    for (const total of Object.values(totals).flat()) {
      if (!total) continue; // a removed one leaves a gap
      total.population = Math.round(total.population);
      total.area = Math.round(getArea(total.area));
    }
    return totals;
  }

  private addTable(type: NoteType): void {
    const { name, columns } = FOLDERS[type];
    if (!columns) return;
    const sort = columns.includes("population")
      ? "    sort:\n      - property: population\n        direction: DESC\n"
      : "";
    const order = ["file.name", ...columns].map(column => `      - ${column}\n`).join("");
    this.files.set(
      `${name}.base`,
      `filters:\n  and:\n    - type == "${type}"\n    - fmg_map == ${this.mapId}\nviews:\n  - type: table\n    name: ${name}\n    order:\n${order}${sort}`
    );
  }

  private addHome(name: string): void {
    const { lore } = options.map;
    const { year, era } = lore.calendar;
    const properties = toYaml({ type: "map", year, era, area_unit: getAreaUnit(), fmg_map: this.mapId });
    const tables = Object.values(FOLDERS).flatMap(({ name, columns }) => (columns ? `- [[${name}.base|${name}]]` : []));
    const text = [lore.description, tables.join("\n")].filter(Boolean).join("\n\n");
    this.files.set(`${name}.md`, `---\n${properties}---\n${text}\n`);
  }

  /** The plugin, turned on once the user trusts the vault, and a first layout: the readme beside the map */
  private addPlugin(): void {
    const pane = (id: string, dimension: number, type: string, state: object) => ({
      id: `${id}-tabs`,
      type: "tabs",
      dimension, // its share of the width, in percent
      children: [{ id, type: "leaf", state: { type, state } }]
    });
    const readme = pane("readme", 40, "markdown", { file: "README.md", mode: "preview" });
    const panes = [readme, pane("map", 60, PLUGIN, {})];
    const main = { id: "main", type: "split", direction: "vertical", children: panes };
    this.files.set(".obsidian/workspace.json", JSON.stringify({ main, active: "readme" }));
    this.files.set(".obsidian/community-plugins.json", JSON.stringify([PLUGIN]));

    const folder = `.obsidian/plugins/${PLUGIN}`;
    this.files.set(`${folder}/main.js`, pluginCode);
    this.files.set(`${folder}/manifest.json`, pluginManifest);
    this.files.set(`${folder}/styles.css`, pluginStyles);
    // the map opens in this very Generator: another one may be older and refuse it. The desktop app has no address
    const settings = { url: location.origin + location.pathname };
    if (!isElectron()) this.files.set(`${folder}/data.json`, JSON.stringify(settings));
  }
}

async function exportToObsidian(): Promise<void> {
  if (options.app.mode) {
    toast(t("Data cannot be exported when edit mode is active, please exit the mode and retry"), "error");
    return;
  }
  Dialog.closeAll(undefined, { keepMessages: true });

  const { default: JSZip } = await import("jszip");
  const { files, images } = new Vault();
  const zip = new JSZip();
  const root = zip.folder(toFileName(options.map.lore.name) || "Map")!;
  for (const [path, text] of files) root.file(path, text);
  for (const [path, data] of images) root.file(path, data, { base64: true });

  const name = `${getFileName("Obsidian")}.zip`;
  downloadFile(await zip.generateAsync({ type: "blob", compression: "DEFLATE" }), name, "application/zip");
  toast(savedMessage(name), "success");
}

export const ExportVault = { exportToObsidian };
