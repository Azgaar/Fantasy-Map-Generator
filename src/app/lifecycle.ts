// The app and map lifecycle: start the app, erase what is on screen, generate a new world, put it back

import { restoreUi, syncOptionInputs } from "@/app/chrome/tabs/options-tab";
import { hideLoading, showLoading } from "@/app/loading";
import { setSeed } from "@/app/seed";
import { initShell, warnIfServerless } from "@/app/shell";
import { Controllers } from "@/controllers";
import { getPointsNumber } from "@/data/graph-density";
import { Routes } from "@/model/economy/routes-generator";
import { GenerationPipeline } from "@/model/generation-pipeline";
import { Icons } from "@/model/icons";
import { mapHistory, registerMap } from "@/model/map-history";
import { Options } from "@/model/options/options-model";
import { Biomes } from "@/model/physical/biomes-generator";
import { Climate } from "@/model/physical/climate/climate";
import { Features } from "@/model/physical/features-generator";
import { Rivers } from "@/model/physical/river-generator";
import { NameBases } from "@/model/society/names/name-bases";
import { Hatches } from "@/renderers/hatches";
import { Layers } from "@/renderers/layers";
import { undraw } from "@/renderers/undraw";
import { is3dView } from "@/renderers/view-mode";
import { setViewportSize } from "@/renderers/viewport/viewport";
import { stashCallbackToken } from "@/services/assistant/azgaar-server/auth";
import { initiateAutosave } from "@/services/autosave";
import { declareDefaultFonts } from "@/services/fonts";
import { adoptLegacyIconSlots } from "@/services/io/styles-legacy";
import { registerServiceWorker } from "@/services/platform";
import { checkLoadParameters } from "@/services/url-params";
import { cleanupData, VERSION } from "@/services/versioning";
import type { GridGraph } from "@/types/grid-graph";
import { Dialog } from "@/ui/dialog/dialog";
import { showReports } from "@/ui/dialog/dialog-helpers";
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

  Options.restore();
  await Options.fromIndexedDB(); // icons and name bases, needed before the first map draws
  adoptLegacyIconSlots(options.map.military.units); // the unit types a browser kept from before v1.154.0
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

    await GenerationPipeline.run({ graph: precreatedGraph });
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
  if (generated) showReports();
}, 250);

/** The climate again from the world's place and the climate's inputs, and what follows it: rivers, biomes, features */
export function updateWorld(): void {
  Climate.generate();
  const heights = new Uint8Array(pack.cells.h);
  Rivers.generate(true, Rivers.getLocked());
  Rivers.specify();
  Routes.sync(); // its river edges follow the rivers
  pack.cells.h = new Float32Array(heights);
  Biomes.define();
  Features.defineGroups();
  Features.defineNames();

  Layers.draw("temperature", "precipitation", "winds", "currents");
  Layers.draw("biomes", "coordinates", "rivers");
  if (Dialog.isOpen("climateEditor")) Controllers.ClimateEditor.refresh(); // the centres and gyres the climate places itself follow it
  if (findEl("canvas3d")) setTimeout(() => Controllers.View3d.update(), 500);
}

/** Ask before throwing away a map the user has been working on for a while */
export function regeneratePrompt(config?: GenerationConfig): void {
  if (options.app.mode) {
    toast(t("New map cannot be generated when edit mode is active, please exit the mode and retry"), "error");
    return;
  }

  const current = mapHistory.at(-1);
  const workingMinutes = current ? (Date.now() - current.registeredAt) / 60000 : 0;
  if (workingMinutes < 1) {
    regenerateMap(config);
    return;
  }

  Dialog.confirm({
    title: t("Generate New Map"),
    message: `${t("Are you sure you want to generate a new map?")}<br>${t("All unsaved changes made to the current map will be lost")}`,
    confirm: t("Generate"),
    onConfirm: () => {
      Dialog.closeAll();
      regenerateMap(config);
    }
  });
}
