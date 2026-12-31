// `window.FMG`: what the browser console and the Assistant's read_map scripts reach. The app never reads it
import { hideOptions, toggleOptions } from "@/app/chrome/options-panel";
import { changeCellsDensity } from "@/app/chrome/tabs/options-tab";
import { drawCellsValue, drawPath, drawPoint, drawPolygons, drawRouteConnections } from "@/app/debug-drawing";
import { applyLayersPreset, applyURLLayers } from "@/app/layers-presets";
import { regenerateMap, regeneratePrompt } from "@/app/lifecycle";
import { generateMapWithSeed, restoreSeed, showSeedHistoryDialog } from "@/app/seed";
import { Controllers } from "@/controllers";
import { heightmapTemplates } from "@/data/heightmap-templates";
import { precreatedHeightmaps } from "@/data/precreated-heightmaps";
import { AddedLabels } from "@/model/annotations/added-labels";
import { Labels } from "@/model/annotations/labels-generator";
import { Legends } from "@/model/annotations/legends";
import { Measurers } from "@/model/annotations/measurers-generator";
import { Accounts } from "@/model/economy/accounts";
import { Corruption } from "@/model/economy/corruption";
import { DEAL_KINDS, Deals } from "@/model/economy/deals";
import { EconomyDebug } from "@/model/economy/economy-debug";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { Output } from "@/model/economy/output";
import { Production } from "@/model/economy/production-generator";
import { Prosperity } from "@/model/economy/prosperity";
import { Routes } from "@/model/economy/routes-generator";
import { StateOrders } from "@/model/economy/state-orders";
import { Taxes } from "@/model/economy/taxes";
import { Trade } from "@/model/economy/trade";
import { TradeRoutes } from "@/model/economy/trade-routes";
import { TradeTraffic } from "@/model/economy/trade-traffic";
import { ErasePipeline, GenerationPipeline } from "@/model/generation-pipeline";
import { GraphOverride } from "@/model/graph/graph-override";
import { Grid } from "@/model/graph/grid-generator";
import { Pack } from "@/model/graph/pack-generator";
import { IconSets } from "@/model/icon-sets";
import { CustomIcons, Icons } from "@/model/icons";
import { MapEntities } from "@/model/map-entities";
import { mapHistory } from "@/model/map-history";
import { MapIntegrity } from "@/model/map-integrity";
import { MapRestoration } from "@/model/map-restoration";
import { Options } from "@/model/options/options-model";
import { Pins } from "@/model/options/pins";
import { Biomes } from "@/model/physical/biomes-generator";
import { Climate } from "@/model/physical/climate/climate";
import { Coastline } from "@/model/physical/coastline-generator";
import { Coordinates } from "@/model/physical/coordinates";
import { Features } from "@/model/physical/features-generator";
import { HeightmapGenerator } from "@/model/physical/heightmap-generator";
import { Ice } from "@/model/physical/ice-generator";
import { Lakes } from "@/model/physical/lakes";
import { Ocean } from "@/model/physical/ocean-generator";
import { Relief } from "@/model/physical/relief-generator";
import { Rivers } from "@/model/physical/river-generator";
import { Burgs } from "@/model/political/burgs-generator";
import { Emblems } from "@/model/political/emblems-generator";
import { Military } from "@/model/political/military-generator";
import { Provinces } from "@/model/political/provinces-generator";
import { Stability } from "@/model/political/stability";
import { States } from "@/model/political/states-generator";
import { Zones } from "@/model/political/zones-generator";
import { Resample } from "@/model/resample";
import { Cultures } from "@/model/society/cultures-generator";
import { Development } from "@/model/society/development-generator";
import { NameBases } from "@/model/society/names/name-bases";
import { Names } from "@/model/society/names/names-generator";
import { Population } from "@/model/society/population-generator";
import { Religions } from "@/model/society/religions-generator";
import { Dates } from "@/model/story/dates";
import { Events } from "@/model/story/events";
import { Journeys } from "@/model/story/journeys/journeys-generator";
import { Transports } from "@/model/story/journeys/transports-generator";
import { Lore } from "@/model/story/lore";
import { Markers } from "@/model/story/markers-generator";
import { Notes } from "@/model/story/notes";
import { Styles } from "@/model/styles/styles";
import { Tags } from "@/model/tags";
import * as units from "@/model/units";
import { EmblemRenderer } from "@/renderers/emblems/renderer";
import { getLabelsData } from "@/renderers/layers/labels/label-data";
import { Layers } from "@/renderers/layers/layers";
import { fitLegendBox } from "@/renderers/layers/legend/draw-legend";
import { TradeAnimation } from "@/renderers/layers/trade/trade-animation";
import { StyleWriter } from "@/renderers/style-writer";
import { ViewportLayers } from "@/renderers/viewport/viewport-renderer";
import { Services } from "@/services";
import { initiateAutosave, toggleSaveReminder } from "@/services/autosave";
import { fonts } from "@/services/fonts";
import { getFileName } from "@/services/io/file-name";
import { speak } from "@/services/speech";
import { copyMapURL } from "@/services/url-params";
import { cleanupData, VERSION } from "@/services/versioning";
import { Dialog } from "@/ui/dialog/dialog";

import { Camera } from "@/ui/map/camera";
import { StatusLine } from "@/ui/status-line";
import { toast } from "@/ui/toasts";
import * as arrayUtils from "@/utils/array-utils";
import * as colorUtils from "@/utils/color-utils";
import * as commonUtils from "@/utils/common-utils";
import * as fileUtils from "@/utils/file-utils";
import * as heightUtils from "@/utils/height-utils";
import * as languageUtils from "@/utils/language-utils";
import { log } from "@/utils/logger";
import * as nodeUtils from "@/utils/node-utils";
import * as numberUtils from "@/utils/number-utils";
import * as objectUtils from "@/utils/object-utils";
import * as pathUtils from "@/utils/path-utils";
import * as probabilityUtils from "@/utils/probability-utils";
import * as stringUtils from "@/utils/string-utils";

const FMG = {
  // replaced wholesale on regeneration and load, so read through getters
  get pack() {
    return pack;
  },
  get grid() {
    return grid;
  },
  get options() {
    return options;
  },
  get styles() {
    return styles;
  },

  // helpers
  ...arrayUtils,
  ...colorUtils,
  ...commonUtils,
  ...fileUtils,
  ...heightUtils,
  ...languageUtils,
  ...nodeUtils,
  ...numberUtils,
  ...objectUtils,
  ...pathUtils,
  ...probabilityUtils,
  ...stringUtils,
  ...units,
  speak,
  getFileName,
  VERSION,
  DEAL_KINDS,
  mapHistory,
  log,
  fonts,
  heightmapTemplates,
  precreatedHeightmaps,

  Accounts,
  AddedLabels,
  Biomes,
  Burgs,
  Climate,
  Coastline,
  Coordinates,
  Cultures,
  CustomIcons,
  Deals,
  Development,
  EconomyDebug,
  Emblems,
  ErasePipeline,
  Features,
  GenerationPipeline,
  Goods,
  Corruption,
  GraphOverride,
  Grid,
  HeightmapGenerator,
  Ice,
  IconSets,
  Icons,
  Journeys,
  Labels,
  Lakes,
  Legends,
  Dates,
  Events,
  Lore,
  MapEntities,
  MapIntegrity,
  MapRestoration,
  Markers,
  Markets,
  Measurers,
  Military,
  NameBases,
  Names,
  Notes,
  Ocean,
  Options,
  Output,
  Pack,
  Pins,
  Population,
  Production,
  Prosperity,
  Provinces,
  Relief,
  Religions,
  Resample,
  Rivers,
  Routes,
  Stability,
  StateOrders,
  States,
  Styles,
  Tags,
  Taxes,
  Trade,
  TradeRoutes,
  TradeTraffic,
  Transports,
  Zones,

  Layers,
  StyleWriter,
  ViewportLayers,
  TradeAnimation,
  EmblemRenderer,
  getLabelsData,
  fitLegendBox,

  Controllers,
  Services,

  toast,
  StatusLine,
  Dialog,
  zoomTo: Camera.zoomTo.bind(Camera),
  resetZoom: Camera.reset.bind(Camera),
  setMapZoom: Camera.setScale.bind(Camera),
  setZoomExtent: Camera.setScaleExtent.bind(Camera),
  setTranslateExtent: Camera.setTranslateExtent.bind(Camera),
  invokeActiveZooming: Camera.settle.bind(Camera),

  regenerateMap,
  regeneratePrompt,
  generateMapWithSeed,
  restoreSeed,
  showSeedHistoryDialog,
  applyLayersPreset,
  applyURLLayers,
  toggleOptions,
  hideOptions,
  changeCellsDensity,
  initiateAutosave,
  toggleSaveReminder,
  copyMapURL,
  cleanupData,

  // debugging aids for the devtools prompt, drawn into the #controls layer
  drawCellsValue: (data: unknown[], points = pack.cells.p) => drawCellsValue(data, points),
  drawPolygons: (data: number[]) => drawPolygons(data, grid),
  drawRouteConnections: () => drawRouteConnections(pack),
  drawPoint,
  drawPath,
  getVertexPath: (cells: number[]) => pathUtils.getVertexPath(cells, pack)
};

Object.defineProperty(window, "FMG", { value: FMG });
