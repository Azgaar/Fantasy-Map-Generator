// Live pin lists and pin/crop messages between the embedded fork and the Lore page.

import { Layers } from "@/renderers/layers";
import { canPinFromMap, isViewOnly } from "@/services/map-mode";
import { parentOrigin } from "./parent-save";

export const PARENT_CATALOG_TYPE = "lore-n-roll:azgaar-catalog";
export const PARENT_PIN_TYPE = "lore-n-roll:azgaar-pin";
export const PARENT_LAYERS_TYPE = "lore-n-roll:azgaar-layers";
export const PARENT_APPLY_TYPE = "lore-n-roll:azgaar-apply";

export type CatalogPlaceRef = { id: number; name: string };
export type CatalogPlace = CatalogPlaceRef & {
  province?: CatalogPlaceRef;
  state?: CatalogPlaceRef;
  zone?: CatalogPlaceRef;
  zones?: CatalogPlaceRef[];
};
export type Catalog = {
  burgs: CatalogPlace[];
  provinces: CatalogPlace[];
  states: CatalogPlace[];
  zones: CatalogPlace[];
};

export type NamedPinKind = "burg" | "province" | "state" | "zone";
export type MapPin =
  | { kind: NamedPinKind; name: string }
  | { kind: "cell"; id: number }
  | { kind: "point"; x: number; y: number };

export type ApplyRequest = { pin: MapPin | null; crop?: string };

type ApplyHandler = (request: ApplyRequest) => void;

let applyHandler: ApplyHandler | undefined;
let listening = false;
let watchingLayers = false;
let layersTimer: ReturnType<typeof setTimeout> | undefined;

type NamedRow = {
  i?: number;
  name?: string;
  fullName?: string;
  removed?: boolean;
};

function placeName(row: NamedRow | undefined): string {
  return String(row?.fullName || row?.name || "").trim();
}

function placeRef(row: NamedRow | undefined): CatalogPlaceRef | undefined {
  const name = placeName(row);
  if (!row || row.removed || !name || row.i == null || row.i <= 0) return;
  return { id: row.i, name };
}

function namedPlaces(rows: NamedRow[] | undefined): CatalogPlace[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap(row => {
    const place = placeRef(row);
    return place ? [place] : [];
  });
}

function rowById<T extends { i?: number }>(rows: T[] | undefined, id: number | undefined): T | undefined {
  if (!Array.isArray(rows) || id == null || id <= 0) return;
  return rows.find(row => row?.i === id) ?? rows[id];
}

function zonesForCells(cells: number[]): CatalogPlaceRef[] {
  if (!Array.isArray(pack?.zones) || cells.length === 0) return [];
  return pack.zones.flatMap(zone => {
    const place = placeRef(zone);
    if (!place || !zone.cells?.some(cell => cells.includes(cell))) return [];
    return [place];
  });
}

function withZones(place: CatalogPlace, cells: number[]): CatalogPlace {
  const zones = zonesForCells(cells);
  if (!zones.length) return place;
  return { ...place, zones, ...(zones.length === 1 ? { zone: zones[0] } : {}) };
}

function cellsWithId(ids: ArrayLike<number> | undefined, placeId: number): number[] {
  if (!ids || typeof ids.length !== "number") return [];
  const cells: number[] = [];
  for (let cell = 0; cell < ids.length; cell++) {
    if (ids[cell] === placeId) cells.push(cell);
  }
  return cells;
}

function catalogBurgs(): CatalogPlace[] {
  if (!Array.isArray(pack?.burgs)) return [];
  return pack.burgs.flatMap(burg => {
    const place = placeRef(burg);
    if (!place) return [];
    const cell = burg.cell;
    const provinceId = pack.cells?.province?.[cell] || 0;
    const province = placeRef(rowById(pack.provinces, provinceId));
    const stateId = burg.state || pack.cells?.state?.[cell] || rowById(pack.provinces, provinceId)?.state;
    const state = placeRef(rowById(pack.states, stateId));
    return [
      withZones(
        { ...place, ...(province ? { province } : {}), ...(state ? { state } : {}) },
        cell != null ? [cell] : []
      )
    ];
  });
}

function catalogProvinces(): CatalogPlace[] {
  if (!Array.isArray(pack?.provinces)) return [];
  return pack.provinces.flatMap(province => {
    const place = placeRef(province);
    if (!place) return [];
    const state = placeRef(rowById(pack.states, province.state));
    return [withZones({ ...place, ...(state ? { state } : {}) }, cellsWithId(pack.cells?.province, place.id))];
  });
}

function catalogStates(): CatalogPlace[] {
  if (!Array.isArray(pack?.states)) return [];
  return pack.states.flatMap(state => {
    const place = placeRef(state);
    if (!place) return [];
    return [withZones(place, cellsWithId(pack.cells?.state, place.id))];
  });
}

export function readCatalog(): Catalog {
  return {
    burgs: catalogBurgs(),
    provinces: catalogProvinces(),
    states: catalogStates(),
    zones: namedPlaces(pack?.zones)
  };
}

function post(message: unknown): void {
  const origin = parentOrigin();
  if (!origin || !window.parent) return;
  try {
    window.parent.postMessage(message, origin);
  } catch {
    // A refused post must not become a map error.
  }
}

/** Layer ids currently on, excluding permanent chrome. */
export function activeLayerIds(): string[] {
  return [...Layers.state.active];
}

/** After the map is ready, send the live lists to the parent. */
export function publishCatalog(): void {
  if (!parentOrigin()) return;
  post({ type: PARENT_CATALOG_TYPE, ...readCatalog() });
  watchParentLayers();
}

/** Later layer toggles and presets, not the layers the map opened with. */
export function watchParentLayers(): void {
  if (!parentOrigin() || watchingLayers) return;
  watchingLayers = true;
  Layers.subscribe(() => {
    if (!canPinFromMap() || isViewOnly()) return;
    if (layersTimer) clearTimeout(layersTimer);
    layersTimer = setTimeout(() => publishLayers(), 300);
  });
}

/** The Layers tab the parent should store on this location. */
export function publishLayers(): void {
  if (!parentOrigin() || !canPinFromMap() || isViewOnly()) return;
  post({ type: PARENT_LAYERS_TYPE, layers: activeLayerIds() });
}

/** A pin action on an editable embedded map. Inspect and view-only stay quiet. */
export function publishPin(pin: MapPin, crop?: string): void {
  if (!canPinFromMap() || isViewOnly()) return;
  post({ type: PARENT_PIN_TYPE, pin, crop, layers: activeLayerIds() });
}

export function onParentApply(handler: ApplyHandler): void {
  applyHandler = handler;
}

function parseApply(data: unknown): ApplyRequest | undefined {
  if (!data || typeof data !== "object") return;
  const body = data as { type?: unknown; pin?: unknown; crop?: unknown };
  if (body.type !== PARENT_APPLY_TYPE) return;
  const crop = typeof body.crop === "string" ? body.crop : undefined;
  if (body.pin == null) return { pin: null, crop };
  if (typeof body.pin !== "object") return;
  const pin = body.pin as Record<string, unknown>;
  const kind = pin.kind;
  if (kind === "burg" || kind === "province" || kind === "state" || kind === "zone") {
    const name = String(pin.name ?? "").trim();
    if (!name) return;
    return { pin: { kind, name }, crop };
  }
  if (kind === "cell") {
    const id = Number(pin.id);
    if (!Number.isFinite(id)) return;
    return { pin: { kind: "cell", id }, crop };
  }
  if (kind === "point") {
    const x = Number(pin.x);
    const y = Number(pin.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    return { pin: { kind: "point", x, y }, crop };
  }
  return;
}

/** Listen for apply messages from the parent origin only. */
export function listenForParentApply(): void {
  const origin = parentOrigin();
  if (!origin || listening) return;
  listening = true;

  window.addEventListener("message", event => {
    if (event.origin !== origin) return;
    if (event.source !== window.parent) return;
    const request = parseApply(event.data);
    if (!request) return;
    applyHandler?.(request);
  });
}
