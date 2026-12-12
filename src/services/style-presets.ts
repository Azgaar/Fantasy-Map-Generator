import { STYLE_PRESET_LABELS } from "@/data/id-labels";
import { Labels } from "@/model/annotations/labels-generator";
import { Routes } from "@/model/economy/routes-generator";
import { Options } from "@/model/options/options-model";
import { Lakes } from "@/model/physical/lakes";
import { Rivers } from "@/model/physical/river-generator";
import { Burgs } from "@/model/political/burgs-generator";
import { Styles } from "@/model/styles/styles";
import { getHeightUnitRatio, heightToMeters } from "@/model/units";
import { applyVignetteOptions } from "@/renderers/draw-vignette";
import { HeightmapColorSchemes } from "@/renderers/heightmap/heightmap-color-schemes";
import { getContourInterval } from "@/renderers/heightmap/heightmap-contours";
import { StyleWriter } from "@/renderers/style-writer";
import { isLegacyPreset, isStoreStyles, normalizeStyles, presetFromLegacy } from "@/services/io/styles-legacy";
import { VERSION } from "@/services/versioning";
import type { StylesData } from "@/types/styles";
import { toast } from "@/ui/toasts";
import { sentences, t } from "@/utils/i18n";
import { log } from "@/utils/logger";
import { escapeHtml, isValidJSON } from "@/utils/string-utils";

export const SYSTEM_PRESETS = [
  "default",
  "ink",
  "ancient",
  "cinderwood",
  "clean",
  "atlas",
  "light",
  "pale",
  "watercolor",
  "frostbite",
  "gloom",
  "darkSeas",
  "cyberpunk",
  "night",
  "monochrome"
] as readonly string[];

export const CUSTOM_PREFIX = "fmg-style-";
export const LEGACY_PREFIX = "fmgStyle_";

const isSystem = (name: string): boolean => SYSTEM_PRESETS.includes(name);

const listCustom = (): string[] =>
  Object.keys(localStorage).filter(key => key.startsWith(CUSTOM_PREFIX) || key.startsWith(LEGACY_PREFIX));

/** The map's preset; one this browser doesn't have counts as default */
function current(): string {
  const name = options.map.style.preset || "default";
  return isSystem(name) || listCustom().includes(name) ? name : "default";
}

function displayName(name: string): string {
  if (name.startsWith(CUSTOM_PREFIX)) return `${name.slice(CUSTOM_PREFIX.length)} [${t("custom")}]`;
  if (name.startsWith(LEGACY_PREFIX)) return `${name.slice(LEGACY_PREFIX.length)} [${t("custom")}]`;
  return STYLE_PRESET_LABELS[name] ?? name;
}

const isPreset = (json: unknown): boolean =>
  typeof json === "object" && json !== null && (isLegacyPreset(json) || isStoreStyles(json));

/** Presets before v1.157.0, which have no river groups, space contours in generator heights */
function upgradeContours<T>(preset: T): T {
  type Bag = { options?: { contours?: { interval?: number } } };
  const heightmap = (preset as { heightmap?: { groups?: Record<string, Bag> } }).heightmap?.groups;
  const respace = (group: Bag | undefined, heights: number, deepest: number) => {
    const contours = group?.options?.contours;
    if (!contours?.interval || contours.interval > 20) return;
    const count = Math.ceil(heights / contours.interval) - 1;
    contours.interval = getContourInterval(count, Math.abs(heightToMeters(deepest)) * getHeightUnitRatio());
  };
  respace(heightmap?.landHeights, 80, 100);
  respace(heightmap?.oceanHeights, 20, 0);
  return preset;
}

/** Normalize a store-shaped preset, whichever release saved it */
function upgradeStored<T>(preset: T): T {
  const old = !(preset as { rivers?: { groups?: unknown } }).rivers?.groups;
  const normalized = normalizeStyles(preset);
  return old ? upgradeContours(normalized) : normalized;
}

/** A preset record in store shape, whichever format it was saved in; undefined for what is not a preset */
function parse(json: unknown): StylesData | undefined {
  if (!isPreset(json)) return undefined;
  if (isLegacyPreset(json as object))
    return presetFromLegacy(json as Record<string, Record<string, unknown>>, { onUnknown: "skip" });
  // a preset file saved before v1.154.0 is store-shaped but in an older layout; normalize a copy, the
  // default preset is the shared record
  return Styles.parse(upgradeStored(structuredClone(json)));
}

async function fetchSystem(name: string): Promise<unknown> {
  // the default preset ships in the bundle (src/model/styles/default-styles.json)
  if (name === "default") return Styles.defaults;
  const response = await fetch(`./styles/${name}.json?v=${VERSION}`);
  if (!response.ok) throw new Error(`Style preset ${name} is not available (${response.status})`);
  return await response.json();
}

/** The preset by name, or the default when it is missing or broken: `error` then says why */
async function load(name: string): Promise<{ name: string; styles: unknown; error?: string }> {
  if (isSystem(name)) {
    try {
      return { name, styles: await fetchSystem(name) };
    } catch (error) {
      const message = t("Cannot fetch style preset {{- name}}", { name });
      log.error(`${message}. Applying default style`, error);
      return { name: "default", styles: Styles.defaults, error: message };
    }
  }

  const stored = localStorage.getItem(name);
  if (stored && isValidJSON(stored)) return { name, styles: upgradeStored(JSON.parse(stored)) };

  const error = stored
    ? t("Custom style {{- name}} stored in localStorage is not valid", { name })
    : t("Custom style {{- name}} is not found in localStorage", { name });
  log.error(error);
  return { name: "default", styles: await fetchSystem("default"), error };
}

/** The preset by name; when it is gone or broken, the default with a tip saying so */
async function loadOrDefault(name: string): Promise<{ name: string; styles: unknown }> {
  const loaded = await load(name);
  if (loaded.error) toast(sentences(escapeHtml(loaded.error), t("Applying default style")), "warn");
  return loaded;
}

// a group the preset doesn't cover takes the style of the default group of its type. It's left without a
// style if there is none: getGroupStyle falls back to the built-in style, an empty one would win over it
function fillMissingLabelGroups(): void {
  for (const group of options.map.labels.groups) {
    if (styles.labels.groups[group.name]) continue;
    const defaultGroupStyle = styles.labels.groups[Labels.getFallbackGroup(group.type).name];
    if (defaultGroupStyle) styles.labels.groups[group.name] = structuredClone(defaultGroupStyle);
  }
}

/** Give every group the map knows a store entry: a preset and an opened map both go through here */
function ensureGroupStyles(): void {
  fillMissingLabelGroups();
  Burgs.ensureBurgGroupStyles();
  Routes.ensureRouteGroupStyles();
  Lakes.ensureLakeGroupStyles();
  Rivers.ensureRiverGroupStyles();
}

let applied = ""; // the store as the last preset left it

/** Put a preset record into the store and onto the map */
function apply(presetJson: unknown): void {
  const parsed = parse(presetJson);
  if (!parsed) {
    toast(t("The file is not a style preset - the current style is kept"), "error");
    return;
  }

  Styles.set(parsed);
  ensureGroupStyles();
  applied = JSON.stringify(styles);

  StyleWriter.writeAll();
  // the defs resources are renderer-owned; their appliers shape them from the store
  applyVignetteOptions();

  for (const { options } of [styles.heightmap.groups.landHeights, styles.heightmap.groups.oceanHeights]) {
    HeightmapColorSchemes.ensure(options.scheme);
  }
}

/** True when the style is no longer what the last applied preset left: there are changes a new preset would drop */
const isModified = (): boolean => JSON.stringify(styles) !== applied;

/** The start-up path: the previously selected default or custom style */
async function applyOnLoad(): Promise<void> {
  const desired = options.map.style.preset || "default";
  const { name, styles: preset } = await loadOrDefault(desired);
  apply(preset);
  if (name !== desired) {
    options.map.style.preset = name; // the fallback preset, if the stored one is gone
    Options.save();
  }
}

export const StylePresetsService = {
  isSystem,
  listCustom,
  current,
  displayName,
  isPreset,
  parse,
  load,
  loadOrDefault,
  apply,
  applyOnLoad,
  isModified,
  ensureGroupStyles,
  saveCustom: (name: string, json: string): void => localStorage.setItem(name, json),
  removeCustom: (name: string): void => localStorage.removeItem(name)
};
