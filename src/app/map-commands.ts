import { showInfo } from "@/app/chrome/app-info";
import {
  loadURL,
  openExportToPngTiles,
  pickMapFile,
  showExportPane,
  showLoadPane,
  showSavePane
} from "@/app/chrome/io-panes";
import { openTab, toggleOptions } from "@/app/chrome/options-panel";
import { LAYER_PRESETS } from "@/app/chrome/tabs/layers-tab";
import { applyPreset, savePreset } from "@/app/layers-presets";
import { regeneratePrompt } from "@/app/lifecycle";
import { showSeedHistoryDialog } from "@/app/seed";
import { Controllers } from "@/controllers";
import { LAYER_TOGGLES } from "@/data/layer-labels";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { Production } from "@/model/economy/production-generator";
import { Routes } from "@/model/economy/routes-generator";
import { Options } from "@/model/options/options-model";
import { Ice } from "@/model/physical/ice-generator";
import { Relief } from "@/model/physical/relief-generator";
import { Rivers } from "@/model/physical/river-generator";
import { Burgs } from "@/model/political/burgs-generator";
import { Emblems } from "@/model/political/emblems-generator";
import { Military } from "@/model/political/military-generator";
import { States } from "@/model/political/states-generator";
import { Zones } from "@/model/political/zones-generator";
import { Cultures } from "@/model/society/cultures-generator";
import { NameBases } from "@/model/society/names/name-bases";
import { Population } from "@/model/society/population-generator";
import { Religions } from "@/model/society/religions-generator";
import type { LayerId } from "@/renderers/layers/layers";
import { Layers } from "@/renderers/layers/layers";
import { unfog } from "@/renderers/overlays/fogging";
import { Services } from "@/services";
import { toggleSaveReminder } from "@/services/autosave";
import { copyMapURL } from "@/services/url-params";
import { confirmCleanupData } from "@/services/versioning";
import { Dialog } from "@/ui/dialog/dialog";
import { closeEntityDialogs, refreshEditors } from "@/ui/dialog/dialog-helpers";
import { checkbox } from "@/ui/elements/checkbox";
import { Camera } from "@/ui/map/camera";
import { toast } from "@/ui/toasts";
import { isCtrlClick } from "@/utils/common-utils";
import { t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { gauss } from "@/utils/probability-utils";
import { escapeHtml } from "@/utils/string-utils";

export interface MapCommand {
  id: string;
  name: string;
  aliases: string;
  run: (event?: MouseEvent, query?: string) => unknown; // query: what the omnibar holds when the command is picked
  layer?: LayerId;
  matches?: (query: string) => boolean; // queries the command answers beyond its name and aliases
  link?: true; // an Assistant answer may link it: it only opens a dialog, tab or chart
}

export const isLinkable = (command: MapCommand): boolean => command.link === true;

/** Ordered by priority: the omnibar breaks score ties by definition order */
export const MAP_COMMANDS: MapCommand[] = [
  {
    id: "assistant",
    name: t("Azgaar Assistant"),
    aliases: "help chat question ask faq support how why what ?",
    matches: isQuestion,
    run: (_event, query) =>
      query && isQuestion(query) ? Controllers.Assistant.ask(query) : Controllers.Assistant.open()
  },
  {
    id: "startTour",
    name: t("Start Interactive Tour"),
    aliases: "help guide tutorial",
    run: () => Services.UiTour.start()
  },
  { id: "newMap", name: t("Generate New Map"), aliases: "regenerate random create", run: () => regeneratePrompt() },
  {
    id: "saveToMachine",
    name: t("Save Map File"),
    aliases: "save .map disk",
    run: () => Services.Save.toMachine()
  },
  {
    id: "overwriteMapFile",
    name: t("Overwrite Saved Map File"),
    aliases: "save same file update replace .map",
    run: () => Services.Save.toMachine(true)
  },
  {
    id: "loadFromFile",
    name: t("Load Map from File"),
    aliases: "open upload disk",
    run: () => pickMapFile()
  },
  {
    id: "quickLoad",
    name: t("Quick Load Map"),
    aliases: "browser storage restore",
    run: () => Services.Load.quickLoad()
  },
  {
    id: "saveToStorage",
    name: t("Save Map to browser storage"),
    aliases: "browser storage",
    run: () => Services.Save.toStorage()
  },
  { id: "saveToDropbox", name: t("Save Map to Dropbox"), aliases: "cloud", run: () => Services.Save.toDropbox() },
  { id: "loadFromURL", name: t("Load Map from URL"), aliases: "open link", run: () => loadURL() },
  { id: "saveButton", name: t("Show Save Panel"), link: true, aliases: "store dialog", run: () => showSavePane() },
  { id: "loadButton", name: t("Load Map"), aliases: "open dialog", run: () => showLoadPane() },
  {
    id: "exportButton",
    name: t("Show Export Panel"),
    link: true,
    aliases: "map download image data",
    run: () => showExportPane()
  },
  { id: "copyMapURL", name: t("Copy Map URL"), aliases: "seed link share clipboard", run: () => copyMapURL() },
  {
    id: "seedHistory",
    name: t("Show Seed History"),
    link: true,
    aliases: "previous maps restore",
    run: () => showSeedHistoryDialog()
  },
  {
    id: "editStatesButton",
    name: t("States Overview"),
    link: true,
    aliases: "countries kingdoms nations",
    run: () => Controllers.StatesOverview.open()
  },
  {
    id: "overviewBurgsButton",
    name: t("Burgs Overview"),
    link: true,
    aliases: "settlements cities towns villages",
    run: () => Controllers.BurgsOverview.open()
  },
  {
    id: "editCulturesButton",
    name: t("Cultures Editor"),
    link: true,
    aliases: "people",
    run: () => Controllers.CulturesEditor.open()
  },
  {
    id: "editReligions",
    name: t("Religions Editor"),
    link: true,
    aliases: "faith beliefs",
    run: () => Controllers.ReligionsEditor.open()
  },
  {
    id: "editProvincesButton",
    name: t("Provinces Editor"),
    link: true,
    aliases: "territories counties",
    run: () => Controllers.ProvincesEditor.open()
  },
  {
    id: "editHeightmapButton",
    name: t("Edit Heightmap"),
    link: true,
    aliases: "terrain elevation",
    run: () => Controllers.HeightmapEditor.open()
  },
  {
    id: "editBiomesButton",
    name: t("Biomes Editor"),
    link: true,
    aliases: "environment terrain",
    run: () => Controllers.BiomesEditor.open()
  },
  {
    id: "editReliefRules",
    name: t("Relief Rules"),
    link: true,
    aliases: "terrain icons mountains hills trees biome rules",
    run: () => Controllers.ReliefRulesEditor.open()
  },
  {
    id: "editDiplomacyButton",
    name: t("Diplomacy Overview"),
    link: true,
    aliases: "relations allies wars",
    run: () => Controllers.DiplomacyOverview.open()
  },
  {
    id: "overviewFeaturesButton",
    name: t("Geographical Features Overview"),
    link: true,
    aliases: "islands lakes oceans landmasses water bodies continents",
    run: () => Controllers.FeaturesOverview.open()
  },
  {
    id: "editPlatesButton",
    name: t("Plates Editor"),
    link: true,
    aliases: "tectonics tectonic plates drift",
    run: () => Controllers.PlatesEditor.open()
  },
  {
    id: "overviewKoppenButton",
    name: t("Köppen Classes Overview"),
    link: true,
    aliases: "climate classification zones",
    run: () => Controllers.KoppenOverview.open()
  },
  {
    id: "overviewRiversButton",
    name: t("Rivers Overview"),
    link: true,
    aliases: "waterways",
    run: () => Controllers.RiversOverview.open()
  },
  {
    id: "overviewRoutesButton",
    name: t("Routes Overview"),
    link: true,
    aliases: "roads paths trails",
    run: () => Controllers.RoutesOverview.open()
  },
  {
    id: "overviewMarkersButton",
    name: t("Markers Overview"),
    link: true,
    aliases: "points of interest",
    run: () => Controllers.MarkersOverview.open()
  },
  {
    id: "overviewLabelsButton",
    name: t("Labels Overview"),
    link: true,
    aliases: "text typography",
    run: () => Controllers.LabelsOverview.open()
  },
  {
    id: "editZonesButton",
    name: t("Zones Editor"),
    link: true,
    aliases: "areas regions",
    run: () => Controllers.ZonesEditor.open()
  },
  {
    id: "overviewMilitaryButton",
    name: t("Military Overview"),
    link: true,
    aliases: "armies regiments",
    run: () => Controllers.MilitaryOverview.open()
  },
  {
    id: "regiments",
    name: t("Regiments Overview"),
    link: true,
    aliases: "military armies",
    run: () => Controllers.RegimentsOverview.open()
  },
  {
    id: "editEmblemButton",
    name: t("Edit Emblem"),
    link: true,
    aliases: "heraldry coat of arms",
    run: () => Controllers.EmblemsEditor.openDefault()
  },
  {
    id: "openChronicleButton",
    name: t("Chronicle"),
    link: true,
    aliases: "history events wars battles alliances relations timeline",
    run: () => Controllers.Chronicle.open()
  },
  {
    id: "editNotesButton",
    name: t("Notes Editor"),
    link: true,
    aliases: "lore descriptions legends",
    run: () => Controllers.NotesEditor.open()
  },
  {
    id: "lore",
    name: t("Setup Lore"),
    link: true,
    aliases: "description history story",
    run: () => Controllers.LoreEditor.open()
  },
  {
    id: "editNamesBaseButton",
    name: t("Namesbases Overview"),
    link: true,
    aliases: "names language",
    run: () => Controllers.NamesbasesOverview.open()
  },
  {
    id: "editUnitsButton",
    name: t("Units Editor"),
    link: true,
    aliases: "scale distance population",
    run: () => Controllers.UnitsEditor.open()
  },
  {
    id: "editCoastlineSettings",
    name: t("Coastline Settings"),
    link: true,
    aliases: "coast islands oceans",
    run: () => Controllers.CoastlineEditor.open()
  },
  {
    id: "editMeasurersButton",
    name: t("Measurers Editor"),
    link: true,
    aliases: "rulers distances",
    run: () => Controllers.MeasurersEditor.open()
  },
  {
    id: "editGoods",
    name: t("Goods Editor"),
    link: true,
    aliases: "resources products economy",
    run: () => Controllers.GoodsEditor.open()
  },
  {
    id: "editDevelopmentButton",
    name: t("Development Editor"),
    link: true,
    aliases: "technology tech level era civilization progress",
    run: () => Controllers.DevelopmentEditor.open()
  },
  {
    id: "eras",
    name: t("Eras"),
    link: true,
    aliases: "development technology rename",
    run: () => Controllers.ErasEditor.open()
  },
  {
    id: "overviewMarketsButton",
    name: t("Markets Overview"),
    link: true,
    aliases: "economy trade",
    run: () => Controllers.MarketsOverview.open()
  },
  {
    id: "productionChains",
    name: t("Production Chains"),
    link: true,
    aliases: "goods recipes economy",
    run: () => Controllers.ProductionChains.open()
  },
  {
    id: "editTradeAnimationButton",
    name: t("Trade Animation Editor"),
    link: true,
    aliases: "economy",
    run: () => Controllers.TradeAnimationEditor.open()
  },
  {
    id: "overviewJourneysButton",
    name: t("Journeys Overview"),
    link: true,
    aliases: "travel quests",
    run: () => Controllers.JourneysOverview.open()
  },
  {
    id: "transports",
    name: t("Transport Types"),
    link: true,
    aliases: "journeys travel speed",
    run: () => Controllers.TransportEditor.open()
  },
  {
    id: "burgGroups",
    name: t("Configure burg groups"),
    link: true,
    aliases: "settlements cities towns villages types",
    run: () => Controllers.BurgGroupEditor.open()
  },
  {
    id: "labelGroups",
    name: t("Configure Label Groups"),
    link: true,
    aliases: "labels text typography fonts",
    run: () => Controllers.LabelGroupsConfigurator.open()
  },
  {
    id: "routeGroups",
    name: t("Edit route groups"),
    link: true,
    aliases: "roads paths trails types",
    run: () => Controllers.RouteGroupsEditor.open()
  },
  {
    id: "riverGroups",
    name: t("Edit river groups"),
    link: true,
    aliases: "rivers streams frozen dry lava types",
    run: () => Controllers.RiverGroupsEditor.open()
  },
  {
    id: "editClimateButton",
    name: t("Climate Editor"),
    link: true,
    aliases: "temperature precipitation winds currents monsoons gyres anomalies",
    run: () => Controllers.ClimateEditor.open()
  },
  {
    id: "editWorldButton",
    name: t("World Editor"),
    link: true,
    aliases: "world configurator map size position globe latitude longitude meridian",
    run: () => Controllers.WorldEditor.open()
  },
  {
    id: "overviewCellsButton",
    name: t("Cell Details"),
    link: true,
    aliases: "cell information",
    run: () => Controllers.CellInfo.open()
  },
  {
    id: "overviewChartsButton",
    name: t("Data Charts"),
    link: true,
    aliases: "statistics graphs",
    run: () => Controllers.ChartsOverview.open()
  },
  {
    id: "addBurgTool",
    name: t("Add Burg"),
    aliases: "add burgs settlement city town village",
    run: () => Controllers.BurgCreator.toggle()
  },
  { id: "addLabel", name: t("Add Label"), aliases: "text", run: () => Controllers.LabelCreator.toggle() },
  {
    id: "addMarker",
    name: t("Add Marker"),
    aliases: "point of interest",
    run: () => Controllers.MarkerCreator.toggle()
  },
  { id: "addRiver", name: t("Add River"), aliases: "waterway", run: () => Controllers.RiverAutoCreator.toggle() },
  {
    id: "drawRiver",
    name: t("Draw River"),
    aliases: "add waterway manually",
    run: () => Controllers.RiverCreator.open()
  },
  { id: "addRoute", name: t("Add Route"), aliases: "road trail path", run: () => Controllers.RouteCreator.open() },
  {
    id: "selectHeightmap",
    name: t("Select Heightmap Template"),
    aliases: "precreated generation options",
    run: () => Controllers.HeightmapSelection.open()
  },
  {
    id: "openSubmapTool",
    name: t("Create Submap"),
    aliases: "generate region",
    run: () => Controllers.SubmapTool.open()
  },
  {
    id: "openTransformTool",
    name: t("Transform Map"),
    aliases: "rotate resize",
    run: () => Controllers.TransformTool.open()
  },
  {
    id: "openWrapTool",
    name: t("Wrap Tool"),
    link: true,
    aliases: "reshape cells brush",
    run: () => Controllers.WrapTool.open()
  },
  {
    id: "openMinimapButton",
    name: t("Minimap"),
    link: true,
    aliases: "navigation",
    run: () => Controllers.Minimap.open()
  },
  {
    id: "viewMesh",
    name: t("3D Preview"),
    link: true,
    aliases: "view mode mesh",
    run: () => Controllers.View3d.open("viewMesh")
  },
  {
    id: "viewGlobe",
    name: t("Open Globe View"),
    link: true,
    aliases: "view mode planet",
    run: () => Controllers.View3d.open("viewGlobe")
  },
  {
    id: "showStatesChart",
    name: t("States bubble chart"),
    link: true,
    aliases: "countries kingdoms area population bubble",
    run: () => Controllers.StatesOverview.showChart()
  },
  {
    id: "showProvincesChart",
    name: t("Provinces chart"),
    link: true,
    aliases: "territories area population treemap",
    run: () => Controllers.ProvincesEditor.showChart()
  },
  {
    id: "showBurgsChart",
    name: t("Burgs bubble chart"),
    link: true,
    aliases: "settlements cities population bubble",
    run: () => Controllers.BurgsOverview.showChart()
  },
  {
    id: "showCulturesHierarchy",
    name: t("Cultures tree"),
    link: true,
    aliases: "people origins tree",
    run: () => Controllers.CulturesEditor.showHierarchy()
  },
  {
    id: "showReligionsHierarchy",
    name: t("Religions tree"),
    link: true,
    aliases: "faith beliefs origins tree",
    run: () => Controllers.ReligionsEditor.showHierarchy()
  },

  {
    id: "regenerateStates",
    name: `${t("Regenerate")}: ${t("States")}`,
    aliases: "generate countries kingdoms",
    run: () => confirmRegeneration("regenerateStates", regenerateStates)
  },
  {
    id: "regenerateProvinces",
    name: `${t("Regenerate")}: ${t("Provinces")}`,
    link: true,
    aliases: "generate counties",
    run: () => Controllers.ProvincesRegeneration.open()
  },
  {
    id: "regenerateBurgs",
    name: `${t("Regenerate")}: ${t("Burgs")}`,
    aliases: "generate settlements cities towns",
    run: () => confirmRegeneration("regenerateBurgs", regenerateBurgs)
  },
  {
    id: "regenerateCultures",
    name: `${t("Regenerate")}: ${t("Cultures")}`,
    aliases: "generate people",
    run: () => confirmRegeneration("regenerateCultures", regenerateCultures)
  },
  {
    id: "regenerateReligions",
    name: `${t("Regenerate")}: ${t("Religions")}`,
    aliases: "generate faith",
    run: () => confirmRegeneration("regenerateReligions", regenerateReligions)
  },
  {
    id: "regenerateRivers",
    name: `${t("Regenerate")}: ${t("Rivers")}`,
    aliases: "generate waterways",
    run: () => confirmRegeneration("regenerateRivers", regenerateRivers)
  },
  {
    id: "regenerateRoutes",
    name: `${t("Regenerate")}: ${t("Routes")}`,
    aliases: "generate roads",
    run: () => confirmRegeneration("regenerateRoutes", regenerateRoutes)
  },
  {
    id: "regenerateStateLabels",
    name: `${t("Regenerate")}: ${t("State Labels")}`,
    aliases: "generate text placement",
    run: () => confirmRegeneration("regenerateStateLabels", regenerateStateLabels)
  },
  {
    id: "regenerateReliefIcons",
    name: `${t("Regenerate")}: ${t("Relief")}`,
    aliases: "generate mountains forests",
    run: () => confirmRegeneration("regenerateReliefIcons", regenerateReliefIcons)
  },
  {
    id: "regenerateEmblems",
    name: `${t("Regenerate")}: ${t("Emblems")}`,
    aliases: "generate heraldry",
    run: () => confirmRegeneration("regenerateEmblems", regenerateEmblems)
  },
  {
    id: "regenerateMarkers",
    name: `${t("Regenerate")}: ${t("Markers")}`,
    link: true,
    aliases: "generate points of interest settings configure multiplier",
    run: () => Controllers.MarkersSettings.open()
  },
  {
    id: "regenerateZones",
    name: `${t("Regenerate")}: ${t("Zones")}`,
    aliases: "generate regions",
    run: event => confirmRegeneration("regenerateZones", () => regenerateZones(event))
  },
  {
    id: "regenerateMilitary",
    name: `${t("Regenerate")}: ${t("Military")}`,
    aliases: "generate armies regiments",
    run: () => openMilitaryRegeneration()
  },
  {
    id: "regeneratePopulation",
    name: `${t("Regenerate")}: ${t("Population")}`,
    aliases: "generate people",
    run: () => confirmRegeneration("regeneratePopulation", regeneratePopulation)
  },
  {
    id: "regenerateEconomy",
    name: `${t("Regenerate")}: ${t("Economy")}`,
    aliases: "generate goods resources deposits markets production trade",
    run: () => openEconomyRegeneration(["production"])
  },
  {
    id: "regenerateIce",
    name: `${t("Regenerate")}: ${t("Ice")}`,
    aliases: "generate glaciers icebergs",
    run: () => confirmRegeneration("regenerateIce", regenerateIce)
  },
  { id: "zoomReset", name: t("Reset Zoom"), aliases: "fit view whole map", run: () => Camera.reset(1000) },
  { id: "zoomIn", name: t("Zoom In"), aliases: "view closer", run: () => Camera.scaleBy(1.2) },
  { id: "zoomOut", name: t("Zoom Out"), aliases: "view farther", run: () => Camera.scaleBy(0.8) },
  { id: "toggleOptions", name: t("Toggle Menu"), aliases: "options panel show hide", run: () => toggleOptions() },
  { id: "layersTab", name: t("Layers Tab"), link: true, aliases: "menu panel", run: () => openTab("layersTab") },
  {
    id: "styleTab",
    name: t("Style Tab"),
    link: true,
    aliases: "menu panel editor",
    run: () => openTab("styleTab")
  },
  {
    id: "optionsTab",
    name: t("Options Tab"),
    link: true,
    aliases: "menu panel settings",
    run: () => openTab("optionsTab")
  },
  { id: "toolsTab", name: t("Tools Tab"), link: true, aliases: "menu panel", run: () => openTab("toolsTab") },
  {
    id: "aboutTab",
    name: t("About Tab"),
    link: true,
    aliases: "menu panel info credits",
    run: () => openTab("aboutTab")
  },
  {
    id: "exportSvg",
    name: t("Export as SVG"),
    aliases: "download vector image",
    run: () => Services.ExportMap.exportToSvg()
  },
  { id: "exportPng", name: t("Export as PNG"), aliases: "download image", run: () => Services.ExportMap.exportToPng() },
  {
    id: "exportJpeg",
    name: t("Export as JPEG"),
    aliases: "download image",
    run: () => Services.ExportMap.exportToJpeg()
  },
  { id: "exportTiles", name: t("Export as PNG Tiles"), aliases: "download zip", run: () => openExportToPngTiles() },
  {
    id: "exportAtlasPage",
    name: t("Export Atlas page"),
    link: true,
    aliases: "export download print pdf state province burg sheet",
    run: () => Controllers.AtlasExporter.open()
  },
  {
    id: "exportJsonFull",
    name: `${t("Export to JSON")}: ${t("Full")}`,
    aliases: "download data",
    run: () => Services.ExportJson.exportToJson("Full")
  },
  {
    id: "exportJsonMinimal",
    name: `${t("Export to JSON")}: ${t("Minimal")}`,
    aliases: "download data",
    run: () => Services.ExportJson.exportToJson("Minimal")
  },
  {
    id: "exportJsonPackCells",
    name: `${t("Export to JSON")}: ${t("Pack cells")}`,
    aliases: "download data",
    run: () => Services.ExportJson.exportToJson("PackCells")
  },
  {
    id: "exportJsonGridCells",
    name: `${t("Export to JSON")}: ${t("Grid cells")}`,
    aliases: "download data",
    run: () => Services.ExportJson.exportToJson("GridCells")
  },
  {
    id: "exportObsidianVault",
    name: `${t("Export to Markdown")}: ${t("Obsidian Vault")}`,
    aliases: "download notes wiki md bases",
    run: () => Services.ExportVault.exportToObsidian()
  },
  {
    id: "exportGeoJsonCells",
    name: `${t("Export to GeoJSON")}: ${t("Cells")}`,
    aliases: "download gis",
    run: () => Services.ExportMap.saveGeoJsonCells()
  },
  {
    id: "exportGeoJsonRoutes",
    name: `${t("Export to GeoJSON")}: ${t("Routes")}`,
    aliases: "download gis",
    run: () => Services.ExportMap.saveGeoJsonRoutes()
  },
  {
    id: "exportGeoJsonRivers",
    name: `${t("Export to GeoJSON")}: ${t("Rivers")}`,
    aliases: "download gis",
    run: () => Services.ExportMap.saveGeoJsonRivers()
  },
  {
    id: "exportGeoJsonMarkers",
    name: `${t("Export to GeoJSON")}: ${t("Markers")}`,
    aliases: "download gis",
    run: () => Services.ExportMap.saveGeoJsonMarkers()
  },
  {
    id: "exportGeoJsonZones",
    name: `${t("Export to GeoJSON")}: ${t("Zones")}`,
    aliases: "download gis",
    run: () => Services.ExportMap.saveGeoJsonZones()
  },
  {
    id: "exportCsvBurgs",
    name: `${t("Export to CSV")}: ${t("Burgs")}`,
    aliases: "download table settlements cities towns",
    run: () => Controllers.BurgsOverview.exportCsv()
  },
  {
    id: "exportCsvBiomes",
    name: `${t("Export to CSV")}: ${t("Biomes")}`,
    aliases: "download table environment terrain",
    run: () => Controllers.BiomesEditor.exportCsv()
  },
  {
    id: "exportCsvChronicle",
    name: `${t("Export to CSV")}: ${t("Chronicle")}`,
    aliases: "download table history events wars battles",
    run: () => Controllers.Chronicle.exportCsv()
  },
  {
    id: "exportCsvRelations",
    name: `${t("Export to CSV")}: ${t("Relations")}`,
    aliases: "download table diplomacy matrix",
    run: () => Controllers.DiplomacyOverview.exportCsv()
  },
  {
    id: "exportCsvGoods",
    name: `${t("Export to CSV")}: ${t("Goods")}`,
    aliases: "download table resources economy",
    run: () => Controllers.GoodsEditor.exportCsv()
  },
  {
    id: "exportCsvMarkers",
    name: `${t("Export to CSV")}: ${t("Markers")}`,
    aliases: "download table points of interest",
    run: () => Controllers.MarkersOverview.exportCsv()
  },
  {
    id: "exportCsvMarkets",
    name: `${t("Export to CSV")}: ${t("Markets")}`,
    aliases: "download table economy trade",
    run: () => Controllers.MarketsOverview.exportCsv()
  },
  {
    id: "exportCsvMilitary",
    name: `${t("Export to CSV")}: ${t("Military")}`,
    aliases: "download table armies forces",
    run: () => Controllers.MilitaryOverview.exportCsv()
  },
  {
    id: "exportCsvRegiments",
    name: `${t("Export to CSV")}: ${t("Regiments")}`,
    aliases: "download table military armies",
    run: () => Controllers.RegimentsOverview.exportCsv()
  },
  {
    id: "exportCsvNotes",
    name: `${t("Export to CSV")}: ${t("Notes")}`,
    aliases: "download table lore legends descriptions",
    run: () => Controllers.NotesEditor.exportCsv()
  },
  {
    id: "exportCsvZones",
    name: `${t("Export to CSV")}: ${t("Zones")}`,
    aliases: "download table areas regions",
    run: () => Controllers.ZonesEditor.exportCsv()
  },
  { id: "showInfo", name: t("Show App Info"), link: true, aliases: "about version help", run: () => showInfo() },
  {
    id: "getApp",
    name: t("Get Desktop App"),
    aliases: "install download electron",
    run: () => Services.AppOffer.open()
  },
  {
    id: "toggleSaveReminder",
    name: t("Toggle Save Reminder"),
    aliases: "autosave notification",
    run: () => toggleSaveReminder()
  },
  {
    id: "optionsReset",
    name: t("Reset Options"),
    aliases: "restore defaults clear cache reload",
    run: () => confirmCleanupData()
  },
  { id: "savePresetButton", name: t("Save Layers Preset"), aliases: "displayed layers", run: () => savePreset() },
  ...Object.entries(LAYER_PRESETS).map(([id, label]) => ({
    id: `preset:${id}`,
    name: t("Apply Layers Preset: {{- preset}}", { preset: label }),
    aliases: "layers preset show",
    run: () => applyPreset(id)
  })),
  ...[...LAYER_TOGGLES].map(([id, layer]) => ({
    id: `layer:${id}`,
    name: t("Toggle {{- layer}}", { layer: layer.label }),
    aliases: "layer visibility show hide",
    layer: id,
    run: () => Layers.toggle(id)
  }))
];

/** A typed question: ends with a question mark or opens with a question word */
function isQuestion(text: string): boolean {
  const query = text.trim();
  const QUESTION_START = /^(how|what|why|where|when|which|who|can|could|should|is|are|do|does|did|will|would)\s+\S/i;
  return query.includes("?") || QUESTION_START.test(query);
}

async function applyRegeneration(action: () => unknown): Promise<void> {
  await action();
  closeEntityDialogs();
  refreshEditors();
}

const regenerationMessage = (
  before = "",
  after = ""
) => /* html */ `<div style="display: flex; flex-direction: column; gap: 0.6em;">
    <div>${t("Regeneration will remove all the custom changes for the element.")}</div>
    ${before}
    <div>${t("Are you sure you want to proceed?")}</div>
    ${after}
  </div>`;

/** "Do not ask again" covers this regeneration alone, for the session */
function confirmRegeneration(id: string, action: () => unknown): void {
  const key = `regenerateDontAsk-${id}`;
  if (sessionStorage.getItem(key)) return void applyRegeneration(action);

  const remember = () => {
    if (findEl<HTMLInputElement>("regenerateDontAsk")?.checked) sessionStorage.setItem(key, "true");
  };

  Dialog.confirm({
    title: t("Regenerate element"),
    message: regenerationMessage(
      "",
      /* html */ `<div>
        ${checkbox("regenerateDontAsk", `<i>${t("Do not ask again")}</i>`)}
      </div>`
    ),
    confirm: t("Proceed"),
    onConfirm: () => {
      remember();
      applyRegeneration(action);
    }
  });
}

const ECONOMY_PARTS = ["restore", "deposits", "markets", "territories", "production"] as const;
type EconomyPart = (typeof ECONOMY_PARTS)[number];

/** Asks what to regenerate, each time: choosing is the point of it */
export function openEconomyRegeneration(preset: EconomyPart[]): void {
  const labels: Record<EconomyPart, string> = {
    restore: t("Restore default goods"),
    deposits: t("Regenerate good deposits"),
    markets: t("Regenerate markets"),
    territories: t("Regenerate market areas"),
    production: t("Regenerate production and trade deals")
  };

  const box = (part: EconomyPart) => ensureEl<HTMLInputElement>(`regeneratePart-${part}`);

  Dialog.confirm({
    title: t("Economy Regeneration"),
    message: regenerationMessage(
      /*html*/ `<div style="display: flex; flex-direction: column; gap: 0.3em;">${ECONOMY_PARTS.map(
        part => /* html */ `<div>
      ${checkbox(`regeneratePart-${part}`, labels[part], preset.includes(part) ? "checked" : "")}
    </div>`
      ).join("")}</div>`
    ),
    confirm: t("Proceed"),
    onConfirm: () =>
      applyRegeneration(() => regenerateEconomy(new Set(ECONOMY_PARTS.filter(part => box(part).checked))))
  });

  // a part that rebuilds another includes it, so that box is ticked and locked while it is
  for (const [part, included] of [
    ["restore", "deposits"],
    ["markets", "territories"]
  ] as const) {
    const rebuilds = box(part);
    const includes = box(included);
    const sync = () => {
      includes.checked = rebuilds.checked || preset.includes(included);
      includes.disabled = rebuilds.checked;
    };
    rebuilds.addEventListener("change", sync);
    sync();
  }
}

/** Asks how to recalculate the forces, each time: of one state or of all, after the `units` changed or of every unit */
export function openMilitaryRegeneration({ units, stateId }: { units?: string[]; stateId?: number } = {}): void {
  const state = stateId ? pack.states[stateId] : undefined;
  const stateIds = state ? [state.i] : undefined;
  const run = (action: () => void) => () =>
    applyRegeneration(() => {
      action();
      if (findEl("regimentEditor")) Dialog.close("regimentEditor"); // its regiment may be gone
      Layers.draw("military");
    });

  const choices = [
    {
      label: t("Update"),
      tip: t("Update troop numbers in existing regiments. New regiments form only where a state has none nearby"),
      onClick: run(() => Military.raiseUnits(units ?? options.map.military.units.map(({ name }) => name), stateIds))
    },
    {
      label: t("Regenerate"),
      tip: t("Regenerate regiments from scratch. Manual changes to them will be lost"),
      onClick: run(() => Military.regenerate(stateIds))
    },
    units
      ? {
          label: t("Keep"),
          tip: t("Change nothing now. The new settings apply at the next recalculation")
        }
      : { label: t("Cancel"), tip: "" }
  ];
  const subject = units
    ? t("Units are saved. Troops of changed units are not updated yet: {{units}}", { units: units.join(", ") })
    : state
      ? t("Recalculate military forces of {{state}}?", { state: escapeHtml(state.name) })
      : t("Are you sure you want to recalculate military forces for all states?");

  Dialog.message({
    title: t("Recalculate military"),
    message: [subject, ...choices.filter(({ tip }) => tip).map(({ label, tip }) => `<b>${label}</b>: ${tip}`)].join(
      "<br><br>"
    ),
    width: "32em",
    buttons: choices
  });
}

function regenerateStateLabels(): void {
  for (const state of pack.states) {
    if (!state.i || state.removed) continue;
    if (state.label) delete state.label; // cleanup custom label data to force recalculation of pathPoints
  }
  Layers.draw("labels");
}

function regenerateReliefIcons(): void {
  Relief.generate();
  Layers.draw("relief");
}

function regenerateRoutes(): void {
  Routes.regenerate();
  Layers.draw("routes", "goods", "trade");
}

function regenerateRivers(): void {
  Rivers.regenerate();
  Burgs.syncPorts();
  Routes.sync(); // its river edges follow the rivers
  Layers.draw("rivers", "burgIcons");
}

function regeneratePopulation(): void {
  Population.regenerate();
  States.collectStatistics();
  Layers.draw("population", "goods");
}

function regenerateStates(): void {
  const { warning, error } = States.regenerate();
  if (error) return void toast(error, "error");
  if (warning) toast(warning, "warn");

  Production.regenerate(); // the new states tax the deals
  Military.regenerate(); // after the economy, as armies are equipped from what their states consume
  unfog();
  Layers.draw(
    "states",
    "borders",
    "provinces",
    "labels",
    "burgIcons",
    "military",
    "markets",
    "goods",
    "trade",
    "emblems"
  );
}

function regenerateBurgs(): void {
  Burgs.regenerate();
  States.collectStatistics(); // the run reads the states' people
  Markets.regenerate(); // the market centers were burgs
  Production.regenerate();
  Layers.draw("burgIcons", "labels", "routes", "population", "markets", "goods", "trade", "emblems");
}

function regenerateEconomy(parts: Set<EconomyPart>): void {
  const restore = parts.has("restore");
  if (restore) {
    const previousIds = options.map.goods.map(good => good.i);
    Goods.restoreDefaults();
    Options.save();
    States.pruneTariffs({ goods: previousIds.filter(id => !Goods.get(id)) }); // a later good could reuse the id
    Goods.generate();
  } else if (parts.has("deposits")) Goods.regenerate();

  const markets = parts.has("markets");
  if (markets) Markets.regenerate();
  else if (parts.has("territories")) Markets.expand();

  if (parts.has("production")) Production.regenerate();
  else if (restore || markets) Production.clear(); // the deals and stocks named what was replaced
  Layers.draw("markets", "goods", "trade");
}

function regenerateEmblems(): void {
  Emblems.regenerate();
  Layers.draw("emblems");
}

function regenerateReligions(): void {
  Religions.regenerate();
  Layers.draw("religions", "goods");
}

async function regenerateCultures(): Promise<void> {
  Cultures.regenerate();
  await NameBases.loadUsed();
  Cultures.defineNames();
  Layers.draw("cultures", "goods");
}

function regenerateIce(): void {
  Ice.regenerate();
  Layers.draw("ice");
}

function regenerateZones(event?: MouseEvent): void {
  function applyZonesRegeneration(multiplier: number): void {
    Zones.regenerate(multiplier);
    refreshEditors();
    Layers.draw("zones", "goods");
  }

  if (!event || !isCtrlClick(event)) {
    applyZonesRegeneration(gauss(1, 0.5, 0.6, 5, 2));
    return;
  }

  Dialog.prompt(t("Please provide zones number multiplier"), { default: 1, step: 0.01, min: 0, max: 100 }, value =>
    applyZonesRegeneration(value)
  );
}
