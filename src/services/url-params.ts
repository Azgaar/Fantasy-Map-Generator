// Everything the app reads from, or writes to, its own URL: what to load on start-up, where to focus,
// and the shareable link. Deep links come from the wiki, from shared maps and from MFCG
import { leastIndex, select } from "d3";
import type { GenerationConfig } from "@/app/lifecycle";
import { registerMap } from "@/model/map-history";
import type { Burg } from "@/model/political/burgs-generator";
import { Layers } from "@/renderers/layers";
import { Services } from "@/services";
import { getRequestedMapSize } from "@/services/map-size";
import { StylePresetsService } from "@/services/style-presets";
import { App } from "@/ui/app-commands";
import { toggleAssistant } from "@/ui/assistant-bubble";
import { showReports } from "@/ui/dialog/dialog-helpers";
import { Camera } from "@/ui/map/camera";
import { applyGraphSize, fitMapToScreen } from "@/ui/map/canvas";
import { toast } from "@/ui/toasts";
import { t } from "@/utils/i18n";
import { log } from "@/utils/logger";
import { ensureEl } from "@/utils/node-utils";

const MAP_LINK_PATTERN = /(ftp|http|https):\/\/(\w+:{0,1}\w*@)?(\S+)(:[0-9]+)?(\/|\/([\w#!:.?+=&%@!\-/]))?/;

const searchParams = () => new URL(window.location.href).searchParams;

/** Decide what to put on screen on start-up: a linked map, a stored map, or a fresh one */
export async function checkLoadParameters(): Promise<void> {
  const params = searchParams();

  // a linked map is generated at the size the link asks for, whatever the window measures
  const size = getRequestedMapSize(params);

  const maplink = params.get("maplink");
  if (maplink) {
    log.warn("Load map from URL");
    if (MAP_LINK_PATTERN.test(maplink)) {
      await Services.Load.loadMapFromURL(maplink, true);
      return;
    }
    Services.Load.showUploadErrorMessage(t("Map link is not a valid URL"), maplink);
  }

  // a seed provided by the user or by MFCG: generate the map it describes
  if (params.get("seed")) {
    log.warn("Generate map for seed", params.get("seed"));
    await generateMapOnLoad(size);
    return;
  }

  if (options.app.onLoad === "lastSaved") {
    try {
      const latest = await Services.BrowserSaves.latest();
      const blob = latest && (await Services.BrowserSaves.read(latest.id));
      if (blob) {
        log.warn("Loading last stored map");
        await Services.Load.uploadMap(blob);
        return;
      }
    } catch (error) {
      log.error(error);
    }
  }

  log.warn("Generate random map");
  await generateMapOnLoad(size);
}

/** The start-up path: style, world, layers, then wherever the URL says to look */
export async function generateMapOnLoad(config?: GenerationConfig): Promise<void> {
  await StylePresetsService.applyOnLoad(); // the previously selected default or custom style
  const generated = await App.generate(config);
  App.applyLayersPreset();
  applyGraphSize();
  await Layers.loadIcons();
  Layers.drawAll();
  if (generated) registerMap();
  fitMapToScreen();
  Camera.reset(0); // the frame may leave the map less room than the scale it starts at
  focusOn();
  toggleAssistant();
  if (generated) showReports();
}

/** Apply the layer and viewport parameters once the map exists */
export function focusOn(): void {
  const params = searchParams();
  App.applyURLLayers(params);

  if (params.get("from") === "MFCG" && document.referrer) {
    const mfcgSeed = params.get("seed") ?? "";
    // a 13-char MFCG seed carries the burg id in its last 4 digits: show that burg back
    if (mfcgSeed.length === 13) params.set("burg", mfcgSeed.slice(-4));
    else {
      findBurgForMFCG(params); // otherwise pick a burg matching what MFCG generated
      return;
    }
  }

  const scaleParam = params.get("scale");
  const cellParam = params.get("cell");
  const burgParam = params.get("burg");
  if (!scaleParam && !cellParam && !burgParam) return;

  const zoom = +(scaleParam ?? 0) || 8;

  if (cellParam) {
    const [x, y] = pack.cells.p[+cellParam];
    Camera.zoomTo(x, y, zoom, 1600);
    return;
  }

  if (burgParam) {
    const burg = Number.isNaN(+burgParam) ? pack.burgs.find(b => b.name === burgParam) : pack.burgs[+burgParam];
    if (burg) Camera.zoomTo(burg.x, burg.y, zoom, 1600);
    return;
  }

  Camera.zoomTo(
    +(params.get("x") ?? 0) || options.map.graph.width / 2,
    +(params.get("y") ?? 0) || options.map.graph.height / 2,
    zoom,
    1600
  );
}

/** Pick the burg that best matches the settlement MFCG generated, adopt its data and focus on it */
function findBurgForMFCG(params: URLSearchParams): void {
  const { cells } = pack;
  const burgs = pack.burgs;
  if (burgs.length < 2) return void log.error("Cannot select a burg for MFCG");

  const size = +(params.get("size") ?? 0);
  const coast = +(params.get("coast") ?? 0);
  const port = +(params.get("port") ?? 0);
  const river = +(params.get("river") ?? 0);

  const defineSelection = (coast: number | boolean, port: number | boolean, river: number | boolean) => {
    if (port && river) return burgs.filter(b => b.port && cells.r[b.cell]);
    if (!port && coast && river) return burgs.filter(b => !b.port && cells.t[b.cell] === 1 && cells.r[b.cell]);
    if (!coast && !river) return burgs.filter(b => cells.t[b.cell] !== 1 && !cells.r[b.cell]);
    if (!coast && river) return burgs.filter(b => cells.t[b.cell] !== 1 && cells.r[b.cell]);
    if (coast && river) return burgs.filter(b => cells.t[b.cell] === 1 && cells.r[b.cell]);
    return [];
  };

  let selection = defineSelection(coast, port, river);
  if (!selection.length) selection = defineSelection(coast, !port, !river);
  if (!selection.length) selection = defineSelection(!coast, 0, !river);
  if (!selection.length) selection = [burgs[1]]; // nothing matches: take the first burg

  // of the candidates, the one whose population is closest to what MFCG drew
  const distance = (burg: Burg) => Math.abs((burg.population ?? 0) - size);
  const closest = leastIndex(selection, (a, b) => distance(a) - distance(b));
  const burgId = closest === undefined ? 0 : selection[closest].i;
  if (!burgId) return void log.error("Cannot select a burg for MFCG");

  const burg = burgs[burgId];
  for (const [key, value] of new URL(document.referrer).searchParams) {
    if (key === "name") burg.name = value;
    else if (key === "size") burg.population = +value;
    else if (key === "seed") burg.MFCG = value;
    else if (key === "shantytown") burg.shanty = +value;
    else (burg as unknown as Record<string, unknown>)[key] = +value;
  }
  const name = params.get("name");
  if (name && name !== "null") burg.name = name;

  // highlight the renamed label until the user notices it
  const label = select(Layers.get("labels").find()).select<SVGTextElement>(
    `[data-label-type='burg'][data-id='${burgId}']`
  );
  if (!label.empty()) {
    label
      .text(burg.name ?? "")
      .classed("drag", true)
      .on("mouseover", function () {
        select(this).classed("drag", false);
        label.on("mouseover", null);
      });
  }

  Camera.zoomTo(burg.x, burg.y, 8, 1600);
  toast(t("Here stands the glorious city of {{burg}}", { burg: burg.name }), "success");
}

/** Copy a link that reproduces the current map: the seed, the canvas size and whether options are pinned */
export function copyMapURL(): void {
  const isRandomized = !document.querySelectorAll("i.icon-lock").length;
  const seedValue = ensureEl<HTMLInputElement>("seedInput").value;
  const search = `?seed=${seedValue}&width=${options.map.graph.width}&height=${options.map.graph.height}${isRandomized ? "&options=default" : ""}`;

  navigator.clipboard
    .writeText(location.host + location.pathname + search)
    .then(() => toast(t("Map URL is copied to clipboard"), "success"))
    .catch(error => toast(t("Could not copy URL: {{error}}", { error: String(error) }), "error"));
}
