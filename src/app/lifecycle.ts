// The app and map lifecycle: start the app, erase what is on screen, generate a new world, put it back

import { restoreUi, syncOptionInputs } from "@/app/chrome/tabs/options-tab";
import { hideLoading, } from "@/app/loading";
import { initShell, warnIfServerless } from "@/app/shell";
import { Options } from "@/model/options/options-model";
import { setViewportSize } from "@/renderers/viewport/viewport";
import { initiateAutosave } from "@/services/autosave";
import { declareDefaultFonts } from "@/services/fonts";
import { adoptLegacyIconSlots } from "@/services/io/styles-legacy";
import { registerServiceWorker } from "@/services/platform";
import { checkLoadParameters } from "@/services/url-params";
import { applyDefaultViewboxEvents } from "@/ui/map/viewbox-events";

/** Bring the app up */
export async function boot(): Promise<void> {
  registerServiceWorker();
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

