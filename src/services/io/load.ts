import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { Routes } from "@/model/economy/routes-generator";
import { GraphOverride } from "@/model/graph/graph-override";
import { Grid } from "@/model/graph/grid-generator";
import { Pack } from "@/model/graph/pack-generator";
import { Icons } from "@/model/icons";
import { mapHistory, registerMap } from "@/model/map-history";
import { Options } from "@/model/options/options-model";
import { Features } from "@/model/physical/features-generator";
import { HeightmapGenerator } from "@/model/physical/heightmap-generator";
import { NameBases } from "@/model/society/names/name-bases";
import { Journeys } from "@/model/story/journeys/journeys-generator";
import { Styles } from "@/model/styles/styles";
import { applyVignetteOptions } from "@/renderers/draw-vignette";
import { zonesFilter } from "@/renderers/draw-zones";
import { FlowAnimation } from "@/renderers/flow/flow-animation";
import { Hatches } from "@/renderers/hatches";
import { HeightmapColorSchemes } from "@/renderers/heightmap/heightmap-color-schemes";
import { Layers } from "@/renderers/layers";
import { MapPerformance } from "@/renderers/performance";
import { StyleWriter } from "@/renderers/style-writer";
import { TradeAnimation } from "@/renderers/trade-animation";
import { undraw } from "@/renderers/undraw";
import { Services } from "@/services";
import { declareFont, fonts } from "@/services/fonts";
import { BrowserSaves } from "@/services/io/browser-saves";
import { MapRepair } from "@/services/io/map-repair";
import { publishCatalog } from "@/services/io/parent-pin";
import { parentOrigin } from "@/services/io/parent-save";
import { applyUrlMode, blocksEdit } from "@/services/map-mode";
import { StylePresetsService } from "@/services/style-presets";
import { focusOn, generateMapOnLoad } from "@/services/url-params";
import { clearCache, compareVersions, isValidVersion, parseMapVersion, VERSION } from "@/services/versioning";
import { App } from "@/ui/app-commands";
import { Dialog } from "@/ui/dialog/dialog";
import { Camera } from "@/ui/map/camera";
import { applyGraphSize, fitMapToScreen } from "@/ui/map/canvas";
import { applyDefaultViewboxEvents } from "@/ui/map/viewbox-events";
import { StatusLine } from "@/ui/status-line";
import { toast } from "@/ui/toasts";
import { link, parseError } from "@/utils/common-utils";
import { sentences, t } from "@/utils/i18n";
import { log } from "@/utils/logger";
import { ensureEl } from "@/utils/node-utils";
import { rn } from "@/utils/number-utils";
import { safeParseJSON } from "@/utils/string-utils";

/** Load the most recent browser save, quick or auto */
async function quickLoad(): Promise<void> {
  if (blocksEdit()) return;
  const latest = await BrowserSaves.latest();
  if (latest) return loadFromBrowser(latest.id);
  toast(
    parentOrigin()
      ? t("No map stored. Back up the map to browser storage first")
      : t("No map stored. Save map to browser storage first"),
    "error"
  );
  log.error("No map stored");
}

async function loadFromBrowser(id: string): Promise<void> {
  if (blocksEdit()) return;
  const blob = await BrowserSaves.read(id);
  if (blob) loadMapPrompt(blob);
}

async function loadFromDropbox(): Promise<void> {
  if (blocksEdit()) return;
  const mapPath = ensureEl<HTMLInputElement>("loadFromDropboxSelect").value;

  log.info("Loading map from Dropbox:", mapPath);
  const blob = await Services.Cloud.load(mapPath);
  uploadMap(blob);
}

async function createSharableDropboxLink(): Promise<void> {
  const mapFile = (document.querySelector("#loadFromDropbox select") as HTMLSelectElement).value;
  const sharableLink = ensureEl("sharableLink");
  const sharableLinkContainer = ensureEl("sharableLinkContainer");

  try {
    const previewLink = await Services.Cloud.getLink(mapFile);
    const directLink = previewLink.replace("www.dropbox.com", "dl.dropboxusercontent.com"); // DL allows CORS
    const finalLink = `${location.origin}${location.pathname}?maplink=${directLink}`;

    sharableLink.textContent = `${finalLink.slice(0, 45)}...`;
    sharableLink.setAttribute("href", finalLink);
    sharableLinkContainer.style.display = "block";
  } catch (error) {
    log.error(error);
    return toast(t("Dropbox API error. Can not create link."), "error");
  }
}

function loadMapPrompt(blob: Blob): void {
  if (blocksEdit()) return;
  const current = mapHistory.at(-1);
  const workingTime = current ? (Date.now() - current.registeredAt) / 60000 : 0; // minutes
  if (workingTime < 5) {
    loadLastSavedMap();
    return;
  }

  Dialog.confirm({
    title: t("Load saved map"),
    message: `${t("Are you sure you want to load saved map?")}<br>${t("All unsaved changes made to the current map will be lost")}`,
    confirm: t("Load"),
    onConfirm: loadLastSavedMap
  });

  function loadLastSavedMap() {
    log.warn("Load last saved map");
    try {
      uploadMap(blob);
    } catch (error) {
      log.error(error);
      toast(t("Cannot load last saved map"), "error");
    }
  }
}

async function loadMapFromURL(maplink: string, random?: boolean): Promise<void> {
  const controller = new AbortController();
  const TIMEOUT = 120000; // 120 seconds
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT);

  try {
    const url = decodeURIComponent(maplink);
    const response = await fetch(url, { method: "GET", mode: "cors", signal: controller.signal });
    if (!response.ok) throw new Error("Cannot load map from URL");

    const blob = await response.blob();
    await uploadMap(blob);
  } catch (error) {
    const message =
      (error as Error)?.name === "AbortError"
        ? t("Cannot load map from URL: request timed out")
        : (error as Error).message;
    showUploadErrorMessage(message, maplink, random && !parentOrigin());
    if (random && !parentOrigin()) await generateMapOnLoad();
  } finally {
    clearTimeout(timeoutId);
  }
}

function showUploadErrorMessage(error: string, maplink: string, random?: boolean): void {
  log.error(error);
  const source = link(maplink, t("link provided"));
  Dialog.message({
    message: random
      ? sentences(
          t("Cannot load map from the {{- source}}", { source }),
          t("A new random map is generated"),
          t("Please ensure the linked file is reachable and CORS is allowed on server side")
        )
      : sentences(
          t("Cannot load map from the {{- source}}", { source }),
          t("Please ensure the linked file is reachable and CORS is allowed on server side")
        ),
    title: t("Loading error"),
    width: "32em",
    buttons: [
      {
        label: t("Clear cache"),
        onClick: () => {
          clearCache();
          return false;
        }
      },
      { label: t("OK") }
    ]
  });
}

let uploadTimeStart = 0;

async function uploadMap(file: Blob, callback?: () => void): Promise<void> {
  if (options.app.mode) {
    callback?.();
    toast(t("Map cannot be loaded in EDIT mode, please complete the edit and retry"), "error");
    return;
  }
  uploadTimeStart = performance.now();

  const result = await file.arrayBuffer().catch(() => new ArrayBuffer(0)); // an unreadable file is an invalid one
  callback?.();
  ensureEl("coas").innerHTML = ""; // remove auto-generated emblems

  const { mapData, mapVersion } = await parseLoadedResult(result);

  const isInvalid = !mapData || !isValidVersion(mapVersion!) || mapData.length < 10;
  if (isInvalid) return showUploadMessage("invalid", mapData, mapVersion);

  const isUpdated = compareVersions(mapVersion!, VERSION).isEqual;
  if (isUpdated) return showUploadMessage("updated", mapData, mapVersion);

  const isAncient = compareVersions(mapVersion!, "0.70.0").isOlder;
  if (isAncient) return showUploadMessage("ancient", mapData, mapVersion);

  const isNewer = compareVersions(mapVersion!, VERSION).isNewer;
  if (isNewer) return showUploadMessage("newer", mapData, mapVersion);

  const isOutdated = compareVersions(mapVersion!, VERSION).isOlder;
  if (isOutdated) return showUploadMessage("outdated", mapData, mapVersion);
}

async function uncompress(compressedData: ArrayBuffer): Promise<Uint8Array | null> {
  try {
    const uncompressedStream = new Blob([compressedData]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Uint8Array(await new Response(uncompressedStream).arrayBuffer());
  } catch (error) {
    log.error(error);
    return null;
  }
}

/** Records are joined by CRLF, which a text editor or git may change. Only record 5, the svg of an old file, has lines of its own: they end where the grid record starts */
export function splitRecords(content: string): string[] {
  const lines = content.split(content.includes("\r\n") ? "\r\n" : "\n");
  const grid = lines.findIndex(line => line.startsWith('{"spacing"'));
  return grid < 6 ? lines : [...lines.slice(0, 5), lines.slice(5, grid).join("\n"), ...lines.slice(grid)];
}

async function parseLoadedResult(
  result: ArrayBuffer | Uint8Array
): Promise<{ mapData: string[] | null; mapVersion: string | null }> {
  try {
    const resultAsString = new TextDecoder().decode(result);

    // data can be in FMG internal format or base64 encoded
    const isDelimited = resultAsString.substring(0, 10).includes("|");
    const mapData = splitRecords(isDelimited ? resultAsString : decodeURIComponent(atob(resultAsString)));
    const mapVersion = parseMapVersion(mapData[0].split("|")[0] || mapData[0] || "");

    return { mapData, mapVersion };
  } catch (error) {
    const uncompressedData = await uncompress(result as ArrayBuffer); // file can be gzip compressed
    if (uncompressedData) return parseLoadedResult(uncompressedData);

    log.error(error);
    return { mapData: null, mapVersion: null };
  }
}

async function showUploadMessage(type: string, mapData: string[] | null, mapVersion: string | null): Promise<void> {
  let message = "";
  let title = "";

  if (type === "invalid") {
    message = `${t("The file does not look like a valid save file.")}<br>${t("Please check the data format")}`;
    title = t("Invalid file format");
  } else if (type === "updated") {
    return parseLoadedData(mapData!, mapVersion);
  } else if (type === "ancient") {
    const archive = link("https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Changelog", t("archived version"));
    message = `${t("The map version you are trying to load ({{version}}) is too old and cannot be updated to the current version.", { version: mapVersion })}<br>${t("Please keep using an {{- archive}}", { archive })}`;
    title = t("Ancient file");
  } else if (type === "newer") {
    message = `${t("The map version you are trying to load ({{version}}) is newer than the current version.", { version: mapVersion })}<br>${t("Please load the file in the appropriate version")}`;
    title = t("Newer file");
  } else if (type === "outdated") {
    log.info(`Loading map. Auto-updating from ${mapVersion} to ${VERSION}`);
    return parseLoadedData(mapData!, mapVersion);
  }

  Dialog.message({
    message: message,
    title,
    buttons: [
      {
        label: t("Clear cache"),
        onClick: () => {
          clearCache();
          return false;
        }
      },
      { label: t("OK") }
    ]
  });
}

async function parseLoadedData(data: string[], mapVersion: string | null): Promise<void> {
  let isLogGroupOpen = false;

  try {
    const isOutdated = compareVersions(mapVersion, VERSION).isOlder;
    const mapUpdate = isOutdated ? (await import("@/services/migrations/map-update")).MapUpdate : null;

    Dialog.closeAll(undefined, { minimized: true });

    mapUpdate?.updateRecords(mapVersion!, data);
    const settings = data[1] ? safeParseJSON(data[1]) : null;
    if (!settings) throw new Error("Map settings are missing or malformed");
    Options.applyLoaded(settings);
    applyUrlMode();
    App.syncOptionInputs();

    log.group(options.map.seed ? `Loaded Map ${options.map.seed}` : "Loaded Map");
    isLogGroupOpen = true;

    if (data[34]) {
      const usedFonts = JSON.parse(data[34]);
      usedFonts.forEach((usedFont: (typeof fonts)[number]) => {
        const { family: usedFamily, unicodeRange: usedRange, variant: usedVariant } = usedFont;
        const defaultFont = fonts.find(
          ({ family, unicodeRange, variant }) =>
            family === usedFamily && unicodeRange === usedRange && variant === usedVariant
        );
        if (!defaultFont) fonts.push(usedFont);
        declareFont(usedFont);
      });
    }

    undraw(); // the loaded map is drawn from its data into the live svg, as a generated one is
    zonesFilter.type = "all"; // the dropped map's zone types say nothing about the loaded one

    grid = JSON.parse(data[6]);
    Grid.rebuildGraph(grid);
    GraphOverride.clear(); // the loaded world replaces the previous one
    HeightmapGenerator.clearData(); // the generator must not pin the replaced grid
    grid.cells.h = Uint8Array.from(data[7].split(","), Number);
    grid.cells.prec = Uint8Array.from(data[8].split(","), Number);
    grid.cells.f = Uint16Array.from(data[9].split(","), Number);
    grid.cells.t = Int8Array.from(data[10].split(","), Number);
    grid.cells.temp = Int8Array.from(data[11].split(","), Number);
    const coastlineRepairs = MapRepair.repairCoastline();
    Pack.generate();
    Features.markupPack();
    pack.features = JSON.parse(data[12]);
    pack.cultures = JSON.parse(data[13]);
    pack.states = JSON.parse(data[14]);
    pack.burgs = JSON.parse(data[15]);
    pack.religions = JSON.parse(data[29]);
    pack.provinces = JSON.parse(data[30]);
    pack.rivers = JSON.parse(data[32]);
    pack.markers = JSON.parse(data[35]);
    pack.routes = JSON.parse(data[37]);
    pack.zones = JSON.parse(data[38]);
    pack.cells.biome = Uint8Array.from(data[16].split(","), Number);
    pack.cells.burg = Uint16Array.from(data[17].split(","), Number);
    pack.cells.conf = Uint16Array.from(data[18].split(","), Number);
    pack.cells.culture = Uint16Array.from(data[19].split(","), Number);
    pack.cells.fl = Uint16Array.from(data[20].split(","), Number);
    pack.cells.pop = Float32Array.from(data[21].split(","), Number);
    pack.cells.r = Uint16Array.from(data[22].split(","), Number);
    // data[23] had deprecated cells.road
    pack.cells.s = Int16Array.from(data[24].split(","), Number); // old files hold wrapped negatives, which wrap back
    pack.cells.state = Uint16Array.from(data[25].split(","), Number);
    pack.cells.religion = Uint16Array.from(data[26].split(","), Number);
    pack.cells.province = Uint16Array.from(data[27].split(","), Number);
    // data[28] had deprecated cells.crossroad
    // data[33] had deprecated rulers, now replaced by pack.measurers
    pack.cells.routes = JSON.parse(data[36]);
    pack.ice = JSON.parse(data[39]);
    pack.cells.good = Uint16Array.from(data[40].split(","), Number);
    // data[41] had deprecated goods, now options.map.goods
    pack.markets = JSON.parse(data[42]);
    pack.deals = JSON.parse(data[43]);
    pack.cells.market = Uint16Array.from(data[44].split(","), Number);
    if (data[54]) pack.cells.prosperity = Uint8Array.from(data[54].split(","), Number); // the map update adds it to older maps
    if (data[55]) pack.cells.development = Uint8Array.from(data[55].split(","), Number); // the map update adds it to older maps
    pack.measurers = JSON.parse(data[46]);
    pack.addedLabels = JSON.parse(data[47]);
    pack.relief = JSON.parse(data[49]);
    pack.journeys = JSON.parse(data[52]);
    pack.legends = JSON.parse(data[53]);
    pack.events = JSON.parse(data[56]);

    await NameBases.loadUsed();

    await mapUpdate?.resolveVersionConflicts(mapVersion!, data);

    Hatches.sync();

    const styleRecord = data[48] ? safeParseJSON(data[48]) : undefined;
    Styles.set(Styles.parse(styleRecord));
    StylePresetsService.ensureGroupStyles();

    Icons.syncCustom();

    if (data[50]) Layers.restore(JSON.parse(data[50]));
    if (data[51]) GraphOverride.restore(JSON.parse(data[51]));

    const repairs = [...coastlineRepairs, ...MapRepair.repair()];

    Goods.sync();
    Markets.sync();
    Routes.sync();
    TradeAnimation.sync();
    FlowAnimation.keepOnly(Layers.state.active);
    Journeys.sync();

    // add custom heightmap color scheme if any
    for (const { scheme } of [
      styles.heightmap.groups.oceanHeights.options,
      styles.heightmap.groups.landHeights.options
    ]) {
      HeightmapColorSchemes.ensure(scheme);
    }

    applyGraphSize();
    await Layers.loadIcons();
    StyleWriter.writeAll(); // before the draw: the icons take their ink from it
    Layers.drawAll();
    applyVignetteOptions(); // the vignette mask is renderer-owned; its applier shapes it from the store
    MapPerformance.apply();
    applyDefaultViewboxEvents();
    fitMapToScreen();
    Camera.reset(0); // an opened map is shown fitted, whatever window size it was made on
    focusOn();
    Camera.settle();
    publishCatalog();

    log.warn(`TOTAL: ${rn((performance.now() - uploadTimeStart) / 1000, 2)}s`);

    Options.persist(); // the migrations run after the adoption, and they change the map too

    const mapCreatedAt = +data[0].split("|")[6] || Date.now();
    registerMap(mapCreatedAt);
    MapRepair.report(repairs);
    const loaded = t("Map is successfully loaded");
    toast(options.map.viewOnly ? sentences(loaded, t("It is view-only: editing is disabled")) : loaded, "success");
  } catch (error) {
    log.error(error);
    StatusLine.clear();

    Dialog.message({
      message: /* html */ `${t("An error occurred while loading the map. Select a different file to load, generate a new random map or cancel the loading.")}<br>${t("Map version: {{map}}. Generator version: {{generator}}.", { map: mapVersion, generator: VERSION })}
      <p id="errorBox">${parseError(error as Error)}</p>`,
      title: t("Loading error"),
      buttons: [
        {
          label: t("Clear cache"),
          onClick: () => {
            clearCache();
            return false;
          }
        },
        {
          label: t("Select file"),
          onClick: () => {
            App.pickMapFile();
          }
        },
        {
          label: t("New Map"),
          onClick: () => {
            App.regenerateMap("loading error");
          }
        },
        { label: t("Cancel") }
      ]
    });
  } finally {
    if (isLogGroupOpen) log.groupEnd();
  }
}

export const Load = {
  quickLoad,
  loadFromBrowser,
  loadFromDropbox,
  createSharableDropboxLink,
  loadMapFromURL,
  showUploadErrorMessage,
  uploadMap
};
