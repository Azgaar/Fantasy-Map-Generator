// The Generator inside the Obsidian plugin (obsidian-plugin/), opened with ?app=obsidian. The plugin calls these methods
// through FMG.Services.Obsidian and gets console messages back. Exported vaults carry their copy of the plugin for good:
// add to the methods, messages and variables here, never rename or remove
import { LAYER_TOGGLES } from "@/data/layer-labels";
import { Pack } from "@/model/graph/pack-generator";
import { type EntityRef, type EntityType, MapEntities } from "@/model/map-entities";
import { mapHistory } from "@/model/map-history";
import { type LayerId, Layers } from "@/renderers/layers/layers";
import { Services } from "@/services";
import { Save } from "@/services/io/save";
import { App } from "@/ui/app-commands";
import { Camera } from "@/ui/map/camera";
import { getMapPoint, getMapTarget } from "@/ui/map/map-pointer";
import { resolveTarget } from "@/ui/map/map-targets";
import { revealEntity } from "@/ui/map/reveal";
import { StatusLine } from "@/ui/status-line";
import { addStyle, ensureEl } from "@/utils/node-utils";
import { generateMapOnLoad } from "./url-params";

const PREFIX = "fmg-notes:";
const TYPES: EntityType[] = [
  "state",
  "province",
  "burg",
  "marker",
  "river",
  "route",
  "feature",
  "zone",
  "journey",
  "regiment",
  "culture",
  "religion"
]; // what can have a page
const FILLS: LayerId[] = ["states", "provinces", "cultures", "religions"]; // they hide one another
const AREAS = [...FILLS, "biomes", "zones"].map(id => `[data-layer=${id}]`).join(); // a click there means no single thing
const DRAG = 4; // px the pointer moves in a click at most

interface Entity {
  key: string;
  type: EntityType;
  name: string;
  kind: string;
}

type MapInfo = { id: number; name: string };
type Message =
  | { type: "ready" | "press" | "save" }
  | { type: "click"; map: number; entity: Entity; keys: Partial<MouseEvent> }
  | { type: "menu"; map: number; entities: Entity[]; x: number; y: number }
  | { type: "hover"; map: number; key: string | null; x?: number; y?: number };

let isBrowsing = true;
let pages = new Set<string>(); // keys of the entities with a page
let lock = { map: options.map, viewOnly: options.map.viewOnly }; // whether the map itself is view-only
let hovered: string | null = null;
let hoverTimer: number;
let pressedAt = [0, 0];

const send = (message: Message): void => console.log(PREFIX + JSON.stringify(message));
const getMapId = (): number => mapHistory.at(-1)?.created ?? 0;
const getMap = (): MapInfo => ({ id: getMapId(), name: options.map.lore.name });

const describe = (ref: EntityRef): Entity => ({
  key: MapEntities.key(ref),
  type: ref.type,
  name: MapEntities.getName(ref),
  kind: MapEntities.getDisplay(ref).kind
});

/** The thing whose icon, label, emblem or line is under the pointer */
function findEntity(event: MouseEvent): EntityRef | undefined {
  const target = getMapTarget(event);
  const ref = target?.closest(AREAS) ? undefined : resolveTarget(target);
  return ref && TYPES.includes(ref.type) && MapEntities.get(ref) ? ref : undefined;
}

/** Wait for the plugin to load a map; until then there is none */
function start(): void {
  addStyle("obsidian", STYLE);
  listen("click", onClick);
  listen("contextmenu", onContextMenu);
  window.addEventListener("pointerdown", onPress, true);

  window.addEventListener("mousemove", event => {
    clearTimeout(hoverTimer);
    hoverTimer = window.setTimeout(hover, 60, event);
  });
  setBrowsing(true);
  send({ type: "ready" });
}

/** While browsing, take events on the map before the Generator does */
function listen(type: "click" | "contextmenu", listener: (event: MouseEvent) => void): void {
  window.addEventListener(
    type,
    event => {
      if (!isBrowsing || !mapHistory.length || !(event.target as Element).closest?.("#map")) return;
      event.stopImmediatePropagation();
      listener(event);
    },
    true
  );
}

function onPress({ clientX, clientY }: PointerEvent): void {
  pressedAt = [clientX, clientY];
  send({ type: "press" });
}

function onClick(event: MouseEvent): void {
  if (Math.hypot(event.clientX - pressedAt[0], event.clientY - pressedAt[1]) > DRAG) return;
  const ref = findEntity(event);
  const { metaKey, ctrlKey, shiftKey, altKey } = event;
  if (ref)
    send({ type: "click", map: getMapId(), entity: describe(ref), keys: { metaKey, ctrlKey, shiftKey, altKey } });
}

/** All there is at the place: first what was clicked, then the rest by type */
function onContextMenu(event: MouseEvent): void {
  event.preventDefault();
  const target = findEntity(event);
  const cell = Pack.findCell(...getMapPoint(event));
  const here = cell === undefined ? [] : MapEntities.at(cell);
  const found = new Map([...(target ? [target] : []), ...here].map(ref => [MapEntities.key(ref), ref]));
  const first = target && MapEntities.key(target);
  const entities = [...found.values()]
    .filter(ref => TYPES.includes(ref.type))
    .map(describe)
    .sort((a, b) => +(b.key === first) - +(a.key === first) || TYPES.indexOf(a.type) - TYPES.indexOf(b.type));
  send({ type: "menu", map: getMapId(), entities, x: event.clientX, y: event.clientY });
}

/** Tell when the pointer comes to something with a page, or leaves it */
function hover(event: MouseEvent | null): void {
  const ref = event && isBrowsing && !event.buttons && mapHistory.length ? findEntity(event) : undefined;
  const key = ref ? MapEntities.key(ref) : null;
  const linked = key && pages.has(key) ? key : null;
  if (linked === hovered) return;
  hovered = linked;
  document.body.classList.toggle("obsidian-link", Boolean(linked));
  send({ type: "hover", map: getMapId(), key: linked, x: event?.clientX, y: event?.clientY });
}

/** The pointer is off the page, which only the plugin can tell */
function leave(): void {
  clearTimeout(hoverTimer);
  hover(null);
}

/** Editing may have replaced the map */
function updateLock(): void {
  if (lock.map !== options.map) lock = { map: options.map, viewOnly: options.map.viewOnly };
}

/** Browsing hides the Generator's own controls and leaves clicks to the pages */
function setBrowsing(value: boolean): void {
  isBrowsing = value;
  updateLock();
  options.map.viewOnly = value || lock.viewOnly;
  document.body.classList.toggle("obsidian", value);
  if (value) StatusLine.clear();
  hover(null);
}

/** Load a saved map given as base64; null when it cannot be loaded, the Generator's own message tells why */
async function load(data: string, name: string): Promise<MapInfo | null> {
  const last = mapHistory.at(-1);
  const bytes = Uint8Array.from(atob(data), character => character.charCodeAt(0));
  await Services.Load.uploadMap(new File([bytes], name));
  if (mapHistory.at(-1) === last) return null;
  setBrowsing(isBrowsing); // the loaded map has its own view-only setting
  zoom(0);
  return getMap();
}

/** The plugin can save to the vault: send it the Generator's saves. Older plugins never call this */
function takeSaves(): void {
  Save.setHost(() => send({ type: "save" }));
}

/** The map as the text of its file; null when it is view-only or in the middle of an edit */
function getFile(): (MapInfo & { data: string }) | null {
  updateLock();
  if (!mapHistory.length || options.app.mode || lock.viewOnly) return null;
  const { viewOnly } = options.map;
  options.map.viewOnly = lock.viewOnly; // browsing is not a setting of the map
  try {
    return { ...getMap(), data: Save.prepareMapData() };
  } finally {
    options.map.viewOnly = viewOnly;
  }
}

/** Make a random map */
async function generate(): Promise<MapInfo> {
  await generateMapOnLoad();
  setBrowsing(isBrowsing);
  return getMap();
}

/** Tell which entities have a page: they get the look of a link */
function setPages(keys: string[]): void {
  pages = new Set(keys);
}

/** Set the CSS variables of Obsidian's theme that `STYLE` reads */
function setTheme(variables: Record<string, string>): void {
  for (const [name, value] of Object.entries(variables)) document.body.style.setProperty(name, value);
}

/** Show an entity such as "burg:12"; false when it has no place on the map */
function show(key: string): boolean {
  const ref = MapEntities.resolveKey(key);
  if (!ref || !MapEntities.getPoints(ref).length) return false;
  const { layers } = MapEntities.getDisplay(ref);
  if (layers.some(id => FILLS.includes(id) && !Layers.isOn(id)))
    Layers.hide(...FILLS.filter(id => !layers.includes(id)));
  return revealEntity(ref);
}

/** Everything with a name and a place, for the search */
const list = (): (Entity & { context: string })[] =>
  TYPES.flatMap(type =>
    MapEntities.collect(type, { located: true })
      .map(({ ref }) => ({ ...describe(ref), context: MapEntities.getContext(ref) }))
      .filter(({ name }) => name)
  );

/** Zoom by a factor, or out to the middle of the map */
function zoom(factor: number): void {
  const { width, height } = options.map.graph;
  if (factor) Camera.scaleBy(factor);
  else Camera.zoomTo(width / 2, height / 2, 0, 500); // to the smallest scale there is
}

type Choice = { id: string; name: string; isOn: boolean };

function getLayers(): { presets: Choice[]; layers: Choice[] } {
  const presets = Array.from(ensureEl<HTMLSelectElement>("layersPreset").options).filter(({ hidden }) => !hidden);
  return {
    presets: presets.map(({ value, text, selected }) => ({ id: value, name: text, isOn: selected })),
    layers: [...LAYER_TOGGLES].map(([id, { label }]) => ({ id, name: label, isOn: Layers.isOn(id) }))
  };
}

const setPreset = (preset: string): void => App.applyURLLayers(new URLSearchParams({ preset }));
const toggleLayer = (id: LayerId): void => Layers.toggle(id);

const STYLE = /* css */ `
  body.obsidian :is(#optionsContainer, #assistantBubble, #dialogs, #notes, #toasts, #loading) {
    display: none !important;
  }

  body.obsidian-link :is(#viewbox, #viewbox *) {
    cursor: pointer !important;
  }

  body.obsidian #statusLine {
    inset: 8px auto auto 8px;
    box-sizing: border-box;
    width: auto;
    max-width: calc(100% - 80px);
    padding: 4px 8px;
    border: 1px solid var(--background-modifier-border);
    border-radius: var(--radius-s);
    background: var(--background-primary) !important;
    color: var(--text-muted);
    font: var(--font-ui-smaller) var(--font-interface);
    text-align: start;
    text-shadow: none;
  }

  body.obsidian #statusLine:empty {
    display: none;
  }
`;

export const Obsidian = {
  start,
  getMap,
  load,
  takeSaves,
  getFile,
  generate,
  leave,
  setBrowsing,
  setPages,
  setTheme,
  show,
  list,
  zoom,
  getLayers,
  setPreset,
  toggleLayer
};
