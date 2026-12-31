import { cellsDensityColor, POINTS_BY_DENSITY } from "@/data/graph-density";
import { registerMap } from "@/model/map-history";
import { MapRestoration } from "@/model/map-restoration";
import { Options } from "@/model/options/options-model";
import { Burgs } from "@/model/political/burgs-generator";
import { Resample } from "@/model/resample";
import { Layers } from "@/renderers/layers/layers";
import { undraw } from "@/renderers/undraw";
import { viewport } from "@/renderers/viewport/viewport";
import { App } from "@/ui/app-commands";
import { Dialog } from "@/ui/dialog/dialog";
import { checkbox } from "@/ui/elements/checkbox";
import { Camera } from "@/ui/map/camera";
import { applyGraphSize, fitMapToScreen, redrawMap } from "@/ui/map/canvas";
import { toast } from "@/ui/toasts";
import { getLatitude, getLongitude } from "@/utils/common-utils";
import { sentences, t } from "@/utils/i18n";
import { log } from "@/utils/logger";
import { ensureEl } from "@/utils/node-utils";
import { minmax, rn } from "@/utils/number-utils";
import type { Box } from "@/utils/path-utils";
import { drawPreview, pickArea, renderIntro, renderPreview, showNewMap, stopPicking } from "./new-map";

type Region = { x0: number; y0: number; scale: number };

let area: Box | null = null; // the box drawn, in map units; what is on screen when none
let stopFollowing: (() => void) | null = null;

function open(): void {
  Dialog.closeAll(".stable", { minimized: true });
  renderDialog();
  addListeners();
  showSubmap();
  void drawPreview();

  Dialog.open("submapTool", {
    title: t("Create Submap"),
    position: { my: "right top", at: "right-10 top+10", of: "svg" },
    onClose: cleanup,
    buttons: [
      {
        label: t("Submap"),
        onClick: () => {
          generateSubmap();
          Dialog.close("submapTool");
        }
      },
      {
        label: t("Cancel"),
        onClick: () => {
          Dialog.close("submapTool");
        }
      }
    ]
  });
}

function renderDialog(): void {
  Dialog.destroy("submapTool");

  const pointsValue = String(options.generation.graph.density);
  const cells = POINTS_BY_DENSITY[+pointsValue];

  const html = /* html */ `<div id="submapTool" class="dialog">
    ${renderIntro()}
    <div style="display: flex; flex-direction: column; gap: 0.5em; padding-bottom: 0.5em">
      <div data-tip="${t("Set points (cells) number of the submap")}" style="display: flex; gap: 1em">
        <div>${t("Points number")}</div>
        <div>
          <input id="submapPointsInput" type="range" min="1" max="13" value="${pointsValue}" />
          <output id="submapPointsFormatted" style="color: ${cellsDensityColor(cells)}">${cells / 1000}K</output>
        </div>
      </div>
      <div data-tip="${t("Check to fit burg styles (icon and label size) to the submap scale")}">
        ${checkbox("submapRescaleBurgStyles", t("Rescale burg styles"), "checked")}
      </div>
    </div>
    ${renderPreview()}
  </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);
}

function addListeners(): void {
  ensureEl<HTMLInputElement>("submapPointsInput").oninput = handlePointsInput;
  pickArea(picked => {
    area = picked;
    showSubmap();
  });
  stopFollowing = Camera.onMove(showSubmap);
}

function cleanup(): void {
  stopFollowing?.();
  stopPicking();
  area = null;
  Dialog.destroy("submapTool");
}

function handlePointsInput(e: Event): void {
  const cells = POINTS_BY_DENSITY[+(e.target as HTMLInputElement).value];
  const output = ensureEl<HTMLOutputElement>("submapPointsFormatted");
  output.value = `${cells / 1000}K`;
  output.style.color = cellsDensityColor(cells);
}

function showSubmap(): void {
  const { width, height } = options.map.graph;
  showNewMap({ width, height, ...getProjection(getRegion()) });
}

function generateSubmap(): void {
  log.group("generateSubmap");

  const { x0, y0, scale } = getRegion();
  try {
    MapRestoration.transaction(() => {
      recalculateMapSize(x0, y0, scale);

      const submapPointsValue = ensureEl<HTMLInputElement>("submapPointsInput").value;
      const globalPointsValue = String(options.generation.graph.density);
      if (submapPointsValue !== globalPointsValue) App.changeCellsDensity(+submapPointsValue);

      applyGraphSize();
      fitMapToScreen();
      Camera.reset(0);
      undraw();
      Resample.process({ ...getProjection({ x0, y0, scale }), scale });
    });
  } catch (error) {
    log.error(error);
    redrawMap();
    const failed = t("Failed to create the submap: {{error}}", { error: (error as Error).message });
    toast(sentences(failed, t("The map is unchanged")), "error");
    log.groupEnd();
    return;
  }

  if (ensureEl<HTMLInputElement>("submapRescaleBurgStyles").checked) rescaleBurgStyles(scale);
  Layers.drawAll();

  registerMap();
  log.groupEnd();
}

/**
 * The part of the map that becomes the submap: the area drawn or what is on screen, widened along one axis to the
 * canvas proportions and kept inside the map. `scale` is the parent-to-submap factor, as the canvas is kept
 */
function getRegion(): Region {
  const { width, height } = options.map.graph;
  const { min, max } = options.app.zoomExtent;
  const [left, top, right, bottom] = area ?? getVisibleArea();

  const scale = Math.min(width / (right - left), height / (bottom - top), max / min); // not over the deepest zoom
  const getStart = (middle: number, size: number) => minmax(middle - size / scale / 2, 0, size - size / scale);
  return { x0: getStart((left + right) / 2, width), y0: getStart((top + bottom) / 2, height), scale };
}

function getVisibleArea(): Box {
  const { width, height, inset } = viewport;
  return [...viewport.toMapPoint(inset, inset), ...viewport.toMapPoint(width - inset, height - inset)];
}

function getProjection({ x0, y0, scale }: Region) {
  const projection = (x: number, y: number): [number, number] => [(x - x0) * scale, (y - y0) * scale];
  const inverse = (x: number, y: number): [number, number] => [x / scale + x0, y / scale + y0];
  return { projection, inverse };
}

function recalculateMapSize(x0: number, y0: number, scale: number): void {
  const { geography, graph, units } = options.map;
  const { coordinates } = geography;
  geography.mapSize = rn(geography.mapSize / scale, 2);

  const latT = coordinates.latT / scale;
  const latN = getLatitude(y0, coordinates, graph.height);
  geography.latitude = rn(((90 - latN) / (180 - latT)) * 100, 2);

  const lotT = coordinates.lonT / scale;
  const lonE = getLongitude(x0 + graph.width / scale, coordinates, graph.width);
  geography.longitude = rn(((180 - lonE) / (360 - lotT)) * 100, 2);

  units.distance.scale = rn(units.distance.scale / scale, 2);
  units.population.scale = rn(units.population.scale / scale, 2);
  Options.save();
}

function rescaleBurgStyles(scale: number): void {
  Burgs.ensureBurgGroupStyles(); // a group without a store entry would silently skip the rescale
  for (const { name } of options.map.burgs.groups) {
    const iconStyle = styles.burgIcons.groups[name]?.groups.icons;
    if (iconStyle) iconStyle.options.size = rn(minmax(iconStyle.options.size * scale, 0.2, 10), 2);
  }

  const burgLabelGroups = new Set(
    pack.burgs.filter(burg => burg.i && !burg.removed).map(burg => burg.label?.group || burg.group || "burg")
  );

  for (const groupName of burgLabelGroups) {
    const groupStyle = styles.labels.groups[groupName];
    if (!groupStyle) continue;

    const size = Number.parseFloat(groupStyle.attrs["font-size"]) || 0;
    const rescaledSize = Math.max(rn((size + size / scale) / 2, 2), 1) * scale;
    groupStyle.attrs["font-size"] = `${rn(rescaledSize, 2)}%`;
  }
}

export const SubmapTool = { open };
