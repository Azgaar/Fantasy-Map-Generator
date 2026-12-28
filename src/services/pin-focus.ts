// Apply a location pin: zoom a burg, fit and fog an area, and honor the stored focus.
// A burg pin always zooms to the burg; a containing Focus still fogs the rest.

import { fog, unfog } from "@/renderers/overlays/fogging";
import { viewport } from "@/renderers/viewport/viewport";
import type { ApplyRequest, MapPin, NamedPinKind } from "@/services/io/parent-pin";
import type { Point } from "@/types/global";
import { Camera } from "@/ui/map/camera";
import { getBounds, getIsolines, getVertexPath } from "@/utils/path-utils";

const DEFAULT_ZOOM = 8;
const AREA_MAX_SCALE = { province: 4, state: 2, zone: 3 } as const;

type FocusMemory = { pin: MapPin; crop?: string; zoom: number };
type FocusOptions = { duration?: number; openBurg?: boolean };

let focused: FocusMemory | undefined;

function namedRow<T extends { i: number; name?: string; fullName?: string; removed?: boolean }>(
  rows: T[] | undefined,
  token: string
): T | undefined {
  if (!rows) return;
  if (/^\d+$/.test(token)) return rows[+token];
  return rows.find(row => row && !row.removed && (row.name === token || row.fullName === token));
}

function burgByName(name: string) {
  return namedRow(pack.burgs, name);
}

function areaPoint(kind: "province" | "state" | "zone", id: number): [number, number] | undefined {
  if (kind === "state") {
    const state = pack.states[id];
    if (!state || state.removed) return;
    return (state.pole as [number, number] | undefined) || pack.cells.p[state.center ?? 0];
  }
  if (kind === "province") {
    const province = pack.provinces[id];
    if (!province || province.removed) return;
    return (province.pole as [number, number] | undefined) || pack.cells.p[province.center ?? 0];
  }
  const zone = pack.zones[id];
  if (!zone) return;
  const cell = zone.cells?.[0];
  return cell == null ? undefined : pack.cells.p[cell];
}

function areaPath(kind: "province" | "state" | "zone", id: number): string | undefined {
  const selector = kind === "state" ? `#state${id}` : kind === "province" ? `#province${id}` : `#zone${id}`;
  const drawn = document.querySelector(selector)?.getAttribute("d");
  if (drawn) return drawn;
  if (kind === "zone") {
    const cells = pack.zones[id]?.cells;
    return cells?.length ? getVertexPath(cells, pack) : undefined;
  }
  const isolines = getIsolines(
    pack,
    cellId => (kind === "state" ? pack.cells.state[cellId] : pack.cells.province[cellId]),
    { fill: true }
  );
  return isolines[id]?.fill;
}

function containingArea(
  burgName: string,
  crop: string
): { kind: "province" | "state" | "zone"; id: number } | undefined {
  const burg = burgByName(burgName);
  if (!burg) return;
  const province = pack.cells.province?.[burg.cell];
  if (crop === "province" && province) return { kind: "province", id: province };
  if (crop === "state" && burg.state) return { kind: "state", id: burg.state };
  if (crop === "zone") {
    const zone = zoneForCells([burg.cell], burg.cell);
    if (zone) return { kind: "zone", id: zone };
  }
  return;
}

function cellsForArea(kind: "province" | "state" | "zone", id: number): number[] {
  if (kind === "zone") return pack.zones[id]?.cells ?? [];
  const membership = kind === "state" ? pack.cells.state : pack.cells.province;
  const cells = pack.cells.i ?? pack.cells.p.map((_, index) => index);
  return cells.filter(cell => membership[cell] === id);
}

function zoneForCells(cells: number[], preferCell?: number): number | undefined {
  if (!Array.isArray(pack.zones) || cells.length === 0) return;
  if (preferCell != null) {
    const preferred = pack.zones.find(row => row.cells?.includes(preferCell));
    if (preferred) return preferred.i;
  }
  return pack.zones.find(row => row.cells?.some(cell => cells.includes(cell)))?.i;
}

function containingFromArea(
  kind: "province" | "state",
  id: number,
  crop: string
): { kind: "province" | "state" | "zone"; id: number } | undefined {
  if (crop === "everything") return;
  if (crop === "area" || crop === kind) return { kind, id };
  if (kind === "province" && crop === "state") {
    const state = pack.provinces[id]?.state;
    if (state) return { kind: "state", id: state };
  }
  if (crop === "zone") {
    const prefer = kind === "province" ? pack.provinces[id]?.center : pack.states[id]?.center;
    const zone = zoneForCells(cellsForArea(kind, id), prefer);
    if (zone) return { kind: "zone", id: zone };
  }
  return { kind, id };
}

function areaPoints(kind: "province" | "state" | "zone", id: number): Point[] {
  if (kind === "zone") {
    return (pack.zones[id]?.cells ?? []).map(cell => pack.cells.p[cell]).filter(Boolean);
  }
  const membership = kind === "state" ? pack.cells.state : pack.cells.province;
  const points: Point[] = [];
  const cells = pack.cells.i ?? pack.cells.p.map((_, index) => index);
  for (const cell of cells) {
    const point = pack.cells.p[cell];
    if (membership[cell] === id && point) points.push(point);
  }
  return points;
}

function zoomArea(kind: "province" | "state" | "zone", id: number, duration: number): void {
  const points = areaPoints(kind, id);
  if (points.length) {
    const [x0, y0, x1, y1] = getBounds(points);
    const fit = Math.min(
      AREA_MAX_SCALE[kind],
      (viewport.width * 0.65) / Math.max(1, x1 - x0),
      (viewport.height * 0.65) / Math.max(1, y1 - y0)
    );
    // Camera.zoomTo already clamps to the map's cover scale, which can sit below 1 in a small iframe
    Camera.zoomTo((x0 + x1) / 2, (y0 + y1) / 2, fit, duration);
    return;
  }
  const point = areaPoint(kind, id);
  if (point) Camera.zoomTo(point[0], point[1], AREA_MAX_SCALE[kind], duration);
}

function openPinnedBurg(id: number): void {
  void import("@/controllers").then(({ Controllers }) => Controllers.BurgEditor.open(id));
}

function fogArea(kind: "province" | "state" | "zone", id: number): void {
  const path = areaPath(kind, id);
  if (!path) return;
  unfog();
  fog(`focus${kind[0].toUpperCase()}${kind.slice(1)}${id}`, path);
}

/** Zoom and fog for a stored pin. A missing place leaves the default view. */
export function applyPinFocus(
  pin: MapPin | null | undefined,
  crop?: string,
  zoom = DEFAULT_ZOOM,
  { duration = 1600, openBurg = true }: FocusOptions = {}
): boolean {
  unfog();
  if (!pin) {
    focused = undefined;
    return false;
  }

  if (pin.kind === "cell") {
    const point = pack.cells.p[pin.id];
    if (!point) return false;
    Camera.zoomTo(point[0], point[1], zoom, duration);
    focused = { pin, crop, zoom };
    return true;
  }

  if (pin.kind === "point") {
    Camera.zoomTo(pin.x, pin.y, zoom, duration);
    focused = { pin, crop, zoom };
    return true;
  }

  if (pin.kind === "burg") {
    const burg = burgByName(pin.name);
    if (!burg) return false;
    Camera.zoomTo(burg.x, burg.y, zoom, duration);
    const area = crop && crop !== "everything" ? containingArea(pin.name, crop) : undefined;
    if (area) fogArea(area.kind, area.id);
    focused = { pin, crop, zoom };
    if (openBurg && burg.i) openPinnedBurg(burg.i);
    return true;
  }

  const row =
    pin.kind === "province"
      ? namedRow(pack.provinces, pin.name)
      : pin.kind === "state"
        ? namedRow(pack.states, pin.name)
        : namedRow(pack.zones, pin.name);
  if (!row?.i) return false;
  const focus =
    pin.kind === "zone" || !crop || crop === "everything"
      ? { kind: pin.kind, id: row.i }
      : pin.kind === "province" || pin.kind === "state"
        ? (containingFromArea(pin.kind, row.i, crop) ?? { kind: pin.kind, id: row.i })
        : { kind: pin.kind, id: row.i };
  zoomArea(focus.kind, focus.id, duration);
  if ((crop ?? "area") !== "everything") fogArea(focus.kind, focus.id);
  focused = { pin, crop, zoom };
  return true;
}

/** Keep the stored pin view after an embedded iframe changes size. */
export function reapplyPinFocus(): boolean {
  if (!focused) return false;
  return applyPinFocus(focused.pin, focused.crop, focused.zoom, { duration: 0, openBurg: false });
}

export function applyRequest(request: ApplyRequest, zoom = DEFAULT_ZOOM): boolean {
  return applyPinFocus(request.pin, request.crop, zoom);
}

export function pinFromUrl(params: URLSearchParams): { pin: MapPin; crop?: string } | undefined {
  const crop = params.get("crop") ?? undefined;
  for (const kind of ["burg", "province", "state", "zone"] as NamedPinKind[]) {
    const name = params.get(kind);
    if (name) return { pin: { kind, name }, crop };
  }
  const cell = params.get("cell");
  if (cell && /^\d+$/.test(cell)) return { pin: { kind: "cell", id: +cell } };
  if (params.has("x") || params.has("y")) {
    return {
      pin: {
        kind: "point",
        x: +(params.get("x") ?? 0) || options.map.graph.width / 2,
        y: +(params.get("y") ?? 0) || options.map.graph.height / 2
      }
    };
  }
  return;
}
