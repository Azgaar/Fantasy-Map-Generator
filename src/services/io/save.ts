// Save the whole .map project to storage, machine or cloud

import { GraphOverride } from "@/model/graph/graph-override";
import { mapHistory } from "@/model/map-history";
import { Notes } from "@/model/story/notes";
import { Layers } from "@/renderers/layers";
import { restoreOceanVectors } from "@/renderers/ocean-cache";
import { Services } from "@/services";
import { getUsedFonts } from "@/services/fonts";
import { getFileName } from "@/services/io/file-name";
import { savedMessage } from "@/services/platform";
import { VERSION } from "@/services/versioning";
import { Dialog } from "@/ui/dialog/dialog";
import { restoreFeatureMaskBounds } from "@/ui/map/zoom";
import { toast } from "@/ui/toasts";
import { link, parseError } from "@/utils/common-utils";
import { isElectron } from "@/utils/environment";
import { downloadFile } from "@/utils/file-utils";
import { sentences, t } from "@/utils/i18n";
import { log } from "@/utils/logger";
import { ensureEl } from "@/utils/node-utils";
import { rn } from "@/utils/number-utils";
import { parentOrigin } from "./parent-save";
import { type SaveOutcome, saveToFileSystem } from "./save-to-file";

type Writer = () => Promise<void>;

const toStorage = (): Promise<void> =>
  save(async () => {
    await writeToStorage(prepareMapData(), "quick");
    toast(
      parentOrigin() ? t("Map is backed up to the browser storage") : t("Map is saved to the browser storage"),
      "success"
    );
    void navigator.storage?.persist?.(); // ask the browser not to evict the saves; asked on a user gesture only
  });
const toMachine = (overwrite = false, viewOnly = false): Promise<void> =>
  save(() => writeToMachine(overwrite, viewOnly));
const toDropbox = (viewOnly = false): Promise<void> =>
  save(() => writeToDropbox(prepareMapData(viewOnly), mapFileName(viewOnly)));

// a view-only copy never takes the editable file's name
const mapFileName = (viewOnly: boolean): string => `${getFileName()}${viewOnly ? " view" : ""}.map`;

async function save(write: Writer): Promise<void> {
  if (options.app.mode)
    return toast(
      parentOrigin()
        ? t("Map cannot be backed up in EDIT mode, please complete the edit and retry")
        : t("Map cannot be saved in EDIT mode, please complete the edit and retry"),
      "error"
    );
  if (options.map.viewOnly)
    return toast(
      parentOrigin()
        ? t("The map is in view-only mode and cannot be backed up")
        : t("The map is in view-only mode and cannot be saved"),
      "warn"
    );
  Dialog.closeAll(undefined, { keepMessages: true }); // save may be asked from a message

  try {
    await write();
  } catch (error) {
    log.error(error);
    const saveError = error instanceof Error ? error : new Error(String(error));
    Dialog.message({
      message: /* html */ `${t(
        parentOrigin()
          ? "An error occurred while backing up the map. If the issue persists, please copy the message below and report it on {{- github}}."
          : "An error occurred while saving the map. If the issue persists, please copy the message below and report it on {{- github}}.",
        { github: link("https://github.com/Azgaar/Fantasy-Map-Generator/issues", "GitHub") }
      )} <p id="errorBox">${parseError(saveError)}</p>`,
      title: parentOrigin() ? t("Backup error") : t("Saving error"),
      width: "28em",
      buttons: [
        {
          label: t("Retry"),
          onClick: () => {
            save(write);
          }
        },
        { label: t("Close") }
      ]
    });
  }
}

/** `viewOnly` saves a copy that opens for browsing only */
function prepareMapData(viewOnly = false): string {
  const date = new Date();
  const dateString = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  const license = "File can be loaded in azgaar.github.io/Fantasy-Map-Generator"; // file format text: never translated
  const params = [
    VERSION,
    license,
    dateString,
    options.map.seed,
    options.map.graph.width,
    options.map.graph.height,
    mapHistory.at(-1)?.created ?? Date.now() // the map id: when the map on screen was created
  ].join("|");

  const settings = JSON.stringify(viewOnly ? { ...options.map, viewOnly } : options.map); // the requests and preferences stay out
  const measurers = JSON.stringify(pack.measurers ?? []);
  const journeys = JSON.stringify(pack.journeys ?? []);
  const events = JSON.stringify(pack.events ?? []);
  const legends = JSON.stringify(pack.legends);
  const fonts = JSON.stringify(
    getUsedFonts(
      styles,
      Notes.list().map(entry => entry.note)
    )
  );
  const layers = JSON.stringify(Layers.state);
  const graphOverride = JSON.stringify(GraphOverride.state);

  // TEMPORARY SAFETY MEASURE for the next few versions: record 5 keeps the svg no current map reads; drop this block then
  const cloneEl = ensureEl("map").cloneNode(true) as SVGSVGElement;

  restoreOceanVectors(cloneEl);
  restoreFeatureMaskBounds(cloneEl);

  // reset transform values to default
  cloneEl.setAttribute("width", String(options.map.graph.width));
  cloneEl.setAttribute("height", String(options.map.graph.height));
  cloneEl.querySelector("#viewbox")?.removeAttribute("transform");

  // relief icons are stored in pack.relief, the layer holds only the currently visible ones
  Layers.get("relief").find(cloneEl)?.replaceChildren();

  for (const group of Array.from(Layers.get("emblems").find(cloneEl)?.children ?? [])) group.innerHTML = "";

  Layers.get("rulers").find(cloneEl)?.replaceChildren(); // always remove rulers
  Layers.get("trade").find(cloneEl)?.replaceChildren(); // always remove transient trade animations
  cloneEl.querySelector("#journeyOverlay")?.remove(); // transient journey path-editing handles
  cloneEl.querySelector("#journeyTravel")?.remove(); // transient journey travel animation

  const serializedSVG = new XMLSerializer().serializeToString(cloneEl);

  const { spacing, cellsX, cellsY, boundary, points, features } = grid;
  const gridGeneral = JSON.stringify({ spacing, cellsX, cellsY, boundary, points, features });
  const packFeatures = JSON.stringify(pack.features);
  const biomes = JSON.stringify(pack.biomes);
  const cultures = JSON.stringify(pack.cultures);
  const states = JSON.stringify(pack.states);
  const burgs = JSON.stringify(pack.burgs);
  const religions = JSON.stringify(pack.religions);
  const provinces = JSON.stringify(pack.provinces);
  const rivers = JSON.stringify(pack.rivers);
  const relief = JSON.stringify(pack.relief || []);
  const markers = JSON.stringify(pack.markers);
  const cellRoutes = JSON.stringify(pack.cells.routes);
  const routes = JSON.stringify(pack.routes);
  const zones = JSON.stringify(pack.zones);
  const ice = JSON.stringify(pack.ice);
  const markets = JSON.stringify(pack.markets || []);
  const deals = JSON.stringify(pack.deals || []);
  const labels = JSON.stringify(pack.addedLabels || []);
  const styleData = JSON.stringify(styles);

  // round population to save space
  const pop = Array.from(pack.cells.pop).map(p => rn(p, 4));

  // data format as below
  const mapData = [
    params,
    settings,
    "", // deprecated separate mapCoordinates, now options.map.geography.coordinates
    biomes,
    "", // deprecated notes array, now a note field on the entity it describes
    serializedSVG, // temporary, see above
    gridGeneral,
    grid.cells.h,
    grid.cells.prec,
    grid.cells.f,
    grid.cells.t,
    grid.cells.temp,
    packFeatures,
    cultures,
    states,
    burgs,
    pack.cells.biome,
    pack.cells.burg,
    pack.cells.conf,
    pack.cells.culture,
    pack.cells.fl,
    pop,
    pack.cells.r,
    [], // deprecated pack.cells.road
    pack.cells.s,
    pack.cells.state,
    pack.cells.religion,
    pack.cells.province,
    [], // deprecated pack.cells.crossroad
    religions,
    provinces,
    "", // deprecated name bases, now options.map.nameBases
    rivers,
    "", // rulers are deprecated, use pack.measurers instead
    fonts,
    markers,
    cellRoutes,
    routes,
    zones,
    ice,
    pack.cells.good,
    "", // deprecated goods, now options.map.goods
    markets,
    deals,
    pack.cells.market,
    "", // deprecated custom good icons, now options.map.customIcons
    measurers,
    labels,
    styleData,
    relief,
    layers,
    graphOverride,
    journeys,
    legends,
    pack.cells.prosperity,
    pack.cells.development,
    events
  ].join("\r\n");
  return mapData;
}

// a quick save has its own slot; autosaves rotate through theirs
async function writeToStorage(mapData: string, kind: "quick" | "auto"): Promise<void> {
  const mapId = mapHistory.at(-1)?.created ?? 0;
  const snapshot = { name: options.map.lore.name, mapId, version: VERSION, data: mapData };
  await (kind === "quick" ? Services.BrowserSaves.writeQuick(snapshot) : Services.BrowserSaves.writeAuto(snapshot));
}

// a view-only copy never becomes the file an overwrite updates: that is the author's editable map
async function writeToMachine(overwrite: boolean, viewOnly: boolean): Promise<void> {
  // A cross-origin iframe cannot open the file picker. Download a backup copy instead.
  if (parentOrigin()) {
    downloadFile(viewOnly ? prepareMapData(true) : Save.prepareMapData(), mapFileName(viewOnly));
    notifySaveOutcome({ type: "downloaded-fallback" });
    return;
  }

  const outcome = await saveToFileSystem(() => prepareMapData(viewOnly), mapFileName(viewOnly), overwrite, viewOnly);
  notifySaveOutcome(outcome);
}

export function notifySaveOutcome(outcome: SaveOutcome): void {
  if (outcome.type === "cancelled") return;
  if (outcome.type === "saved") {
    toast(
      parentOrigin()
        ? t("Map is backed up to “{{file}}”", { file: outcome.filename })
        : t("Map is saved to “{{file}}”", { file: outcome.filename }),
      "success"
    );
    return;
  }

  let message = parentOrigin() ? t("{{file}} is backed up", { file: t("Map") }) : savedMessage(t("Map"));
  if (!isElectron()) {
    const noticeKey = "savePickerFallbackNoticeShown";
    try {
      if (!localStorage.getItem(noticeKey)) {
        message = sentences(
          message,
          parentOrigin()
            ? t("A backup-location picker is unavailable here; your browser's download settings control the location.")
            : t("A save-location picker is unavailable here; your browser's download settings control the location.")
        );
        localStorage.setItem(noticeKey, "true");
      }
    } catch {
      // Storage preferences must never prevent a download.
    }
  }
  toast(message, "success");
}

async function writeToDropbox(mapData: string, filename: string): Promise<void> {
  await Services.Cloud.save(filename, mapData);
  toast(parentOrigin() ? t("Map is backed up to your Dropbox") : t("Map is saved to your Dropbox"), "success");
}

export const Save = { toStorage, toMachine, toDropbox, prepareMapData, writeToStorage };
