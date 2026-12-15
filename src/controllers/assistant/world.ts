import type { BiomeSet } from "@/data/biomes";
import { MapEntities } from "@/model/map-entities";
import { Styles } from "@/model/styles/styles";
import type { Good } from "@/types/economy";
import type { StylesData } from "@/types/styles";

export type Item = { i: number } & Record<string, unknown>;
export type Cells = Record<number, unknown>;
type Lore = Record<string, unknown>;
type ClimateInputs = typeof globalThis.options.map.climate;

const GRID_FIELDS = new Set(["temp", "prec"]); // the per-cell data that lies on the grid

/** An entity found by its key, with the list holding it */
interface Found {
  list: Item[];
  indexed: boolean; // the list keeps each entity at the index of its id
  i: number;
  item: Item | undefined;
}

/** Everything a proposal can change: the map data (`pack`), the map's goods and biomes, lore, style and climate. Either
 * the live map, or a draft copy that a proposal is tried on first */
export class World {
  private constructor(
    readonly pack: typeof globalThis.pack,
    readonly lore: Lore | undefined,
    readonly styles: StylesData | undefined,
    readonly goods: Good[] | undefined,
    readonly biomes: BiomeSet | undefined,
    readonly climate: ClimateInputs | undefined,
    readonly grid: typeof globalThis.grid | undefined
  ) {}

  static live(): World {
    const map = globalThis.options?.map;
    const lore = map?.lore as unknown as Lore | undefined;
    return new World(globalThis.pack, lore, globalThis.styles, map?.goods, map?.biomes, map?.climate, globalThis.grid);
  }

  static isItem(value: unknown): value is Item {
    return typeof value === "object" && value !== null && Number.isInteger((value as Item).i);
  }

  /** A copy that is safe to change. Cell geometry, which nothing edits, is shared instead of copied */
  draft(): World {
    const GEOMETRY = new Set(["v", "c", "b", "p"]);
    const { vertices, cells, ...rest } = this.pack;
    const copy = { ...structuredClone(rest), vertices } as typeof globalThis.pack;
    if (cells)
      copy.cells = Object.fromEntries(
        Object.entries(cells).map(([field, data]) => [
          field,
          GEOMETRY.has(field) ? data : ArrayBuffer.isView(data) ? (data as Uint32Array).slice() : structuredClone(data)
        ])
      ) as typeof cells;
    return new World(
      copy,
      this.lore && structuredClone(this.lore),
      this.styles && structuredClone(this.styles),
      this.goods && structuredClone(this.goods),
      this.biomes && structuredClone(this.biomes),
      this.climate && structuredClone(this.climate),
      this.draftGrid()
    );
  }

  /** Of the grid, only what the climate writes is copied */
  private draftGrid(): typeof globalThis.grid | undefined {
    const { temp, prec } = this.grid?.cells ?? {};
    if (!this.grid || !temp || !prec) return this.grid;
    return { ...this.grid, cells: { ...this.grid.cells, temp: temp.slice(), prec: prec.slice() } };
  }

  /** Run a task as if this world were the live map. The generators read and write the global map, so it is swapped
   * in for the task and the real one is always put back */
  asLive<T>(task: () => T): T {
    const live = World.live();
    this.makeLive();
    try {
      return task();
    } finally {
      live.makeLive();
    }
  }

  /** An entity list by its field, such as `burgs` */
  items(field: string): Item[] | undefined {
    if (field === "goods") return this.goods as unknown as Item[] | undefined;
    if (field === "biomes") return this.biomes?.list as unknown as Item[] | undefined;
    return MapEntities.list(field, this.pack) as Item[] | undefined;
  }

  /** Per-cell data by its field, such as `state`: of the pack's cells, or of the grid's for temperature and precipitation */
  cells(field: string): Cells | undefined {
    const { cells } = (GRID_FIELDS.has(field) ? this.grid : this.pack) ?? {};
    return (cells as unknown as Record<string, Cells | undefined> | undefined)?.[field];
  }

  /** An entity by its key, such as `burg:12` */
  find(key: string): Found | undefined {
    const ref = MapEntities.parseKey(key);
    const collection = MapEntities.collections().find(({ type }) => type === ref?.type);
    const list = collection && this.items(collection.field);
    if (!ref || !collection || !list) return undefined;
    const i = ref.id;
    const atIndex = list[i];
    const item = World.isItem(atIndex) && atIndex.i === i ? atIndex : list.find(e => World.isItem(e) && e.i === i);
    return { list, indexed: collection.indexed, i, item };
  }

  /** The entity is on the map and not marked removed */
  exists(key: string): boolean {
    const item = this.find(key)?.item;
    return Boolean(item && !item.removed);
  }

  private makeLive(): void {
    globalThis.pack = this.pack;
    if (this.lore && globalThis.options) globalThis.options.map.lore = this.lore as unknown as typeof options.map.lore;
    if (this.goods && globalThis.options) globalThis.options.map.goods = this.goods;
    if (this.biomes && globalThis.options) globalThis.options.map.biomes = this.biomes;
    if (this.climate && globalThis.options) globalThis.options.map.climate = this.climate;
    if (this.grid) globalThis.grid = this.grid;
    if (this.styles) Styles.set(this.styles);
  }
}
