// The app's modules, loaded once the interface language's strings are: their markup is translated as they load
import "@/model/globals";
import "@/model/options/options-defaults";
import "./chrome/tabs";
import { changeCellsDensity, syncOptionInputs } from "./chrome/tabs/options-tab";
import { isLinkable, MAP_COMMANDS, openEconomyRegeneration } from "./map-commands";

import "@/data/heightmap-templates";
import "@/model/options/options-model";
import { bindApp } from "@/ui/app-commands";
import "@/ui/tooltips";
import "@/ui/map/map-tooltip";
import "@/ui/map/zoom";
import "@/ui/map/viewbox-events";
import "./hotkeys";
import "@/renderers/layers";
import { applyLayersPreset, applyURLLayers } from "./layers-presets";
import "@/ui/map/canvas";
import { pickMapFile, showExportPane } from "./chrome/io-panes";
import "@/renderers/view-mode";
import { openTab } from "./chrome/options-panel";
import "@/ui/dialog/dialog"; // tracks Shift for confirmations from boot
import "@/ui/dialog/sorting";
import "@/ui/elements/checkbox";
import "@/ui/elements/fill-box";
import "@/ui/elements/slider-input";
import "@/controllers";
import "@/services";
import "@/services/platform";
import "@/services/autosave";
import "@/services/url-params";
import "@/services/versioning";
import "@/services/io/styles-legacy";
import "./fmg";

bindApp({
  syncOptionInputs,
  changeCellsDensity,
  openTab,
  pickMapFile,
  showExportPane,
  applyLayersPreset,
  applyURLLayers,
  mapCommands: MAP_COMMANDS,
  openEconomyRegeneration,
  isLinkable
});

export { boot } from "./lifecycle";
