// The app and map lifecycle: start the app, erase what is on screen, generate a new world, put it back

import { restoreUi, syncOptionInputs } from "@/app/chrome/tabs/options-tab";
import { hideLoading, showLoading } from "@/app/loading";
import { setSeed } from "@/app/seed";
import { initShell, warnIfServerless } from "@/app/shell";
import { Controllers } from "@/controllers";
import { getPointsNumber } from "@/data/graph-density";
import { Routes } from "@/model/economy/routes-generator";
import { GenerationPipeline, GeographyPipeline } from "@/model/generation-pipeline";
import { Icons } from "@/model/icons";
import { registerMap } from "@/model/map-history";
import { Options } from "@/model/options/options-model";
import { updateClimate } from "@/model/physical/climate/update-climate";
import { Ice } from "@/model/physical/ice-generator";
import { NameBases } from "@/model/society/names/name-bases";
import { Hatches } from "@/renderers/hatches";
import { Layers } from "@/renderers/layers";
import { undraw } from "@/renderers/undraw";
import { is3dView } from "@/renderers/view-mode";
import { setViewportSize } from "@/renderers/viewport/viewport";
import { stashCallbackToken } from "@/services/assistant/azgaar-server/auth";
import { initiateAutosave } from "@/services/autosave";
import { declareDefaultFonts } from "@/services/fonts";
import { OptionsUpdate } from "@/services/migrations/options-update";
import { registerServiceWorker } from "@/services/platform";
import { checkLoadParameters } from "@/services/url-params";
import { cleanupData, PREVIOUS_VERSION, VERSION } from "@/services/versioning";
import type { GridGraph } from "@/types/grid-graph";
import { Dialog } from "@/ui/dialog/dialog";
import { refreshEditors, showReports } from "@/ui/dialog/dialog-helpers";
import { reportUncaughtErrors } from "@/ui/error-dialog";
import { applyGraphSize, fitMapToScreen } from "@/ui/map/canvas";
import { applyDefaultViewboxEvents } from "@/ui/map/viewbox-events";
import { invokeActiveZooming, resetZoom } from "@/ui/map/zoom";
import { StatusLine } from "@/ui/status-line";
import { toast } from "@/ui/toasts";
import { debounce, parseError } from "@/utils/common-utils";
import { t } from "@/utils/i18n";
import { log } from "@/utils/logger";
import { findEl } from "@/utils/node-utils";

/** Bring the app up */
export async function boot(): Promise<void> {
  stashCallbackToken(); // before anything reads the URL: the OAuth fragment is not a load parameter
  registerServiceWorker();
  reportUncaughtErrors(VERSION);
  initShell();
  declareDefaultFonts();

  OptionsUpdate.updateStored(PREVIOUS_VERSION);
  Options.restore();
  await Options.fromIndexedDB(); // icons and name bases, needed before the first map draws
  syncOptionInputs();
  restoreUi();
  setViewportSize(options.map.graph.width, options.map.graph.height);
  applyDefaultViewboxEvents();

  if (!warnIfServerless()) {
    try {
      await checkLoadParameters();
    } finally {
      hideLoading(); // the splash covers the app until the map is drawn
    }
  }

  initiateAutosave();
}

export type GenerationConfig = {
  world?: "generated" | "geography" | "empty";
  seed?: string;
  graph?: GridGraph;
  width?: number;
  height?: number;
  points?: number;
  jitter?: number;
};

/** Generate a whole new world; false where it failed. The caller draws and registers it */
export async function generate(config?: GenerationConfig): Promise<boolean> {
  try {
    const { seed: precreatedSeed, graph: precreatedGraph, width, height, points, jitter } = config || {};
    Options.setGraphSize(width, height);
    setSeed(precreatedSeed);
    Options.randomize();
    Icons.syncCustom(); // the carried-over custom icons, and the stored ones at startup
    if (precreatedGraph) {
      // the map is built on the given graph, whatever the settings ask for meanwhile
      if (points !== undefined) options.map.graph.points = points;
      if (jitter !== undefined) options.map.graph.jitter = jitter;
      options.map.graph.sampling = precreatedGraph.sampling;
    }

    const pipeline = config?.world && config.world !== "generated" ? GeographyPipeline : GenerationPipeline;
    await pipeline.run({ graph: precreatedGraph });
    Hatches.sync(); // drops the previous map's derived hatchings
    Options.persist();

    syncOptionInputs();
    invokeActiveZooming();
    return true;
  } catch (error) {
    log.error(error);
    StatusLine.clear();

    Dialog.message({
      message: /* html */ `${t("An error has occurred on map generation. Please retry.")}<br>${t("If error is critical, clear the stored data and try again.")}
      <p id="errorBox">${parseError(error as Error)}</p>`,
      title: t("Generation error"),
      width: "32em",
      buttons: [
        {
          label: t("Cleanup data"),
          onClick: () => {
            cleanupData();
            return false;
          }
        },
        {
          label: t("Regenerate"),
          onClick: () => {
            regenerateMap("generation error");
          }
        },
        { label: t("Ignore") }
      ]
    });
    return false;
  }
}

/** Replace the current map with a new one. Debounced: the hotkey and the button both fire it */
export const regenerateMap = debounce(async (config?: GenerationConfig | string) => {
  const reason = typeof config === "string" ? config : "user request";
  log.warn(`Generate new random map: ${reason}`);

  // a big grid takes long enough that the splash is worth showing. The size asked for, not the
  // one on screen: the map being replaced says nothing about how long the next one will take
  const shouldShowLoading = getPointsNumber(options.generation.graph.density) > 10000;
  shouldShowLoading && showLoading();

  Dialog.closeAll("#worldEditor, #options3d", { minimized: true });
  options.app.mode = null;
  await NameBases.loadAll(); // loading amid the generation would paint an empty map
  resetZoom(1000);
  undraw();
  const generated = await generate(typeof config === "string" ? undefined : config);
  applyGraphSize();
  await Layers.loadIcons();
  Layers.drawAll();
  if (generated) registerMap();

  if (is3dView()) Controllers.View3d.redraw();
  if (findEl("worldEditor")?.offsetParent) Controllers.WorldEditor.open();

  fitMapToScreen();
  shouldShowLoading && hideLoading();
  StatusLine.clear();
  if (generated && typeof config === "object" && config.world === "empty") {
    await Controllers.HeightmapEditor.open({ mode: "erase", tool: "emptyOcean" });
  } else if (generated) showReports();
}, 250);

/** The climate again from the world's place and the climate's inputs, and what follows it: rivers, biomes, features, ice */
export function updateWorld(): void {
  updateClimate();
  Ice.generate();
  Routes.sync(); // its river edges follow the rivers

  Layers.draw("temperature", "precipitation", "winds", "currents");
  Layers.draw("biomes", "koppen", "coordinates", "rivers", "ice");
  refreshEditors(); // a burg's climate, its graph
  if (Dialog.isOpen("climateEditor")) Controllers.ClimateEditor.refresh(); // the centres and gyres the climate places itself follow it
  if (findEl("canvas3d")) setTimeout(() => Controllers.View3d.update(), 500);
}

/** Ask before throwing away the current map and choose what to generate */
export function regeneratePrompt(config?: GenerationConfig): void {
  if (options.app.mode) {
    toast(t("New map cannot be generated when edit mode is active, please exit the mode and retry"), "error");
    return;
  }

  const start = (world: GenerationConfig["world"]) => {
    Dialog.closeAll();
    regenerateMap({ ...config, world });
  };
  Dialog.message({
    title: t("Generate New Map"),
    width: "38em",
    message: `<p><b>${t("Generated World")}</b> · ${t("Generate terrain and civilizations.")}</p>
      <p><b>${t("Geography Only")}</b> · ${t("Generate natural terrain without people or borders.")}</p>
      <p><b>${t("Empty World")}</b> · ${t("Draw land on an empty ocean. Paint at least 200 land cells to finish.")}</p>
      <strong>${t("All unsaved changes made to the current map will be lost")}</strong>`,
    buttons: [
      { label: t("Cancel") },
      { label: t("Empty World"), onClick: () => start("empty") },
      { label: t("Geography Only"), onClick: () => start("geography") },
      { label: t("Generated World"), onClick: () => start("generated") }
    ]
  });
}
