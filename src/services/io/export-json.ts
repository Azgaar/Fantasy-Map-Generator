import { mapHistory } from "@/model/map-history";
import { Climate } from "@/model/physical/climate/climate";
import { Koppen } from "@/model/physical/climate/koppen";
import { Plates } from "@/model/physical/tectonics/map-plates";
import { NameBases } from "@/model/society/names/name-bases";
import { getFileName } from "@/services/io/file-name";
import { savedMessage } from "@/services/platform";
import { VERSION } from "@/services/versioning";
import { Dialog } from "@/ui/dialog/dialog";
import { toast } from "@/ui/toasts";
import { SEA_LEVEL } from "@/utils/height-utils";
import { t } from "@/utils/i18n";
import { log } from "@/utils/logger";
import { rn } from "@/utils/number-utils";

type ExportJsonType = "Full" | "Minimal" | "PackCells" | "GridCells";

const typeMap = {
  Full: getFullDataJson,
  Minimal: getMinimalDataJson,
  PackCells: getPackDataJson,
  GridCells: getGridDataJson
};

function exportToJson(type: ExportJsonType): void {
  if (options.app.mode) {
    toast(t("Data cannot be exported when edit mode is active, please exit the mode and retry"), "error");
    return;
  }
  Dialog.closeAll(undefined, { keepMessages: true });

  log.time("exportToJson");
  const mapData = typeMap[type]();
  const blob = new Blob([mapData], { type: "application/json" });
  const URL = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = `${getFileName(type)}.json`;
  link.href = URL;
  link.click();
  toast(savedMessage(link.download), "success");
  window.URL.revokeObjectURL(URL);
  log.timeEnd("exportToJson");
}

function getFullDataJson(): string {
  const info = getMapInfo();
  const settings = getSettings();
  const packData = getPackCellsData();
  const gridData = getGridCellsData();

  return JSON.stringify({
    info,
    settings,
    mapCoordinates: options.map.geography.coordinates,
    pack: packData,
    grid: gridData,
    nameBases: NameBases.loaded()
  });
}

function getMinimalDataJson(): string {
  const info = getMapInfo();
  const settings = getSettings();
  const packData = {
    features: pack.features,
    biomes: options.map.biomes,
    cultures: pack.cultures,
    burgs: pack.burgs,
    states: pack.states,
    provinces: pack.provinces,
    religions: pack.religions,
    rivers: pack.rivers,
    goods: options.map.goods,
    markers: pack.markers,
    events: pack.events,
    markets: pack.markets,
    deals: pack.deals,
    routes: pack.routes,
    zones: pack.zones,
    measurers: pack.measurers,
    journeys: pack.journeys
  };
  return JSON.stringify({
    info,
    settings,
    mapCoordinates: options.map.geography.coordinates,
    pack: packData,
    nameBases: NameBases.loaded()
  });
}

function getPackDataJson(): string {
  const info = getMapInfo();
  const cells = getPackCellsData();
  return JSON.stringify({ info, cells });
}

function getGridDataJson(): string {
  const info = getMapInfo();
  const cells = getGridCellsData();
  return JSON.stringify({ info, cells });
}

function getMapInfo() {
  return {
    version: VERSION,
    description: "Azgaar's Fantasy Map Generator output: azgaar.github.io/Fantasy-map-generator",
    exportedAt: new Date().toISOString(),
    mapName: options.map.lore.name,
    width: options.map.graph.width,
    height: options.map.graph.height,
    seed: options.map.seed,
    mapId: mapHistory.at(-1)?.created ?? Date.now()
  };
}

function getSettings() {
  return {
    distanceUnit: options.map.units.distance.unit,
    distanceScale: options.map.units.distance.scale,
    areaUnit: options.map.units.area.unit,
    heightUnit: options.map.units.height.unit,
    heightExponent: options.map.units.height.exponent,
    temperatureScale: options.map.units.temperature.unit,
    moneyUnit: options.map.units.money.unit,
    populationRate: options.map.units.population.scale,
    urbanization: options.map.units.population.urbanization.rate,
    urbanDensity: options.map.units.population.urbanization.density,
    options,
    mapName: options.map.lore.name,
    stylePreset: options.map.style.preset
  };
}

function getPackCellsData() {
  const data = {
    v: pack.cells.v,
    c: pack.cells.c,
    p: pack.cells.p,
    g: Array.from(pack.cells.g),
    h: Array.from(pack.cells.h),
    area: Array.from(pack.cells.area),
    f: Array.from(pack.cells.f),
    t: Array.from(pack.cells.t),
    haven: Array.from(pack.cells.haven),
    harbor: Array.from(pack.cells.harbor),
    fl: Array.from(pack.cells.fl),
    r: Array.from(pack.cells.r),
    conf: Array.from(pack.cells.conf),
    biome: Array.from(pack.cells.biome),
    s: Array.from(pack.cells.s),
    pop: Array.from(pack.cells.pop),
    culture: Array.from(pack.cells.culture),
    burg: Array.from(pack.cells.burg),
    routes: pack.cells.routes,
    state: Array.from(pack.cells.state),
    religion: Array.from(pack.cells.religion),
    province: Array.from(pack.cells.province),
    good: Array.from(pack.cells.good),
    market: Array.from(pack.cells.market),
    development: Array.from(pack.cells.development),
    prosperity: Array.from(pack.cells.prosperity)
  };

  return {
    cells: Array.from(pack.cells.i).map(cellId => ({
      i: cellId,
      v: data.v[cellId],
      c: data.c[cellId],
      p: data.p[cellId],
      g: data.g[cellId],
      h: data.h[cellId],
      area: data.area[cellId],
      f: data.f[cellId],
      t: data.t[cellId],
      haven: data.haven[cellId],
      harbor: data.harbor[cellId],
      fl: data.fl[cellId],
      r: data.r[cellId],
      conf: data.conf[cellId],
      biome: data.biome[cellId],
      koppen: data.h[cellId] < SEA_LEVEL ? null : Koppen.getClass(cellId), // land only; derived, never stored
      s: data.s[cellId],
      pop: data.pop[cellId],
      culture: data.culture[cellId],
      burg: data.burg[cellId],
      routes: data.routes[cellId],
      state: data.state[cellId],
      religion: data.religion[cellId],
      province: data.province[cellId],
      good: data.good[cellId],
      market: data.market[cellId],
      development: data.development[cellId],
      prosperity: data.prosperity[cellId]
    })),
    vertices: Array.from(pack.vertices.p).map((_, vertexId) => ({
      i: vertexId,
      p: pack.vertices.p[vertexId],
      v: pack.vertices.v[vertexId],
      c: pack.vertices.c[vertexId]
    })),
    features: pack.features,
    biomes: options.map.biomes,
    cultures: pack.cultures,
    burgs: pack.burgs,
    states: pack.states,
    provinces: pack.provinces,
    religions: pack.religions,
    rivers: pack.rivers,
    goods: options.map.goods,
    markers: pack.markers,
    events: pack.events,
    markets: pack.markets,
    deals: pack.deals,
    routes: pack.routes,
    zones: pack.zones,
    measurers: pack.measurers,
    journeys: pack.journeys
  };
}

function getGridCellsData() {
  const dataArrays = {
    v: grid.cells.v,
    c: grid.cells.c,
    b: grid.cells.b,
    f: Array.from(grid.cells.f),
    t: Array.from(grid.cells.t),
    h: Array.from(grid.cells.h),
    temp: Array.from(grid.cells.temp),
    prec: Array.from(grid.cells.prec)
  };
  const { plateOf, plates } = Plates.get();
  const getMonths = Climate.getMonthsReader();

  const gridData = {
    cells: (Array.from(grid.cells.i) as number[]).map((cellId: number) => {
      const { temperature, precipitation } = getMonths(cellId);
      return {
        i: cellId,
        v: dataArrays.v[cellId],
        c: dataArrays.c[cellId],
        b: dataArrays.b[cellId],
        f: dataArrays.f[cellId],
        t: dataArrays.t[cellId],
        h: dataArrays.h[cellId],
        temp: dataArrays.temp[cellId],
        prec: dataArrays.prec[cellId],
        plate: plateOf[cellId],
        // the twelve months the Köppen class is told from, °C and mm: derived, never stored
        monthTemp: temperature.map(value => rn(value, 1)),
        monthPrec: precipitation.map(value => rn(value, 1))
      };
    }),
    vertices: Array.from(grid.vertices.p).map((_: unknown, vertexId: number) => ({
      i: vertexId,
      p: grid.vertices.p[vertexId],
      v: grid.vertices.v[vertexId],
      c: grid.vertices.c[vertexId]
    })),
    sampling: grid.sampling,
    spacing: grid.spacing,
    cellsY: grid.cellsY,
    cellsX: grid.cellsX,
    points: grid.points,
    boundary: grid.boundary,
    seed: options.map.seed,
    features: pack.features,
    plates
  };
  return gridData;
}

export const ExportJson = { exportToJson };
