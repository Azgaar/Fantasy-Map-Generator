import { drag, select } from "d3";
import { cellsDensityColor, POINTS_BY_DENSITY } from "@/data/graph-density";
import { registerMap } from "@/model/map-history";
import { MapRestoration } from "@/model/map-restoration";
import { Options } from "@/model/options/options-model";
import { Resample } from "@/model/resample";
import { Layers } from "@/renderers/layers/layers";
import { undraw } from "@/renderers/undraw";
import { App } from "@/ui/app-commands";
import { Dialog } from "@/ui/dialog/dialog";
import { checkbox } from "@/ui/elements/checkbox";
import { Camera } from "@/ui/map/camera";
import { applyGraphSize, fitMapToScreen, redrawMap } from "@/ui/map/canvas";
import { toast } from "@/ui/toasts";
import { sentences, t } from "@/utils/i18n";
import { log } from "@/utils/logger";
import { ensureEl } from "@/utils/node-utils";
import { minmax, rn } from "@/utils/number-utils";
import { type Box, getBounds } from "@/utils/path-utils";
import { drawPreview, getPreviewScale, pickArea, renderIntro, renderPreview, showNewMap, stopPicking } from "./new-map";

const SCALE_STEP = 1.0965; // the slider's -25 to 25 is [0.1, 10]x

function open(): void {
  Dialog.closeAll(".stable", { minimized: true });
  renderDialog();
  addListeners();
  handleInput();
  void drawPreview();

  Dialog.open("transformTool", {
    title: t("Transform Map"),
    position: { my: "right top", at: "right-10 top+10", of: "svg" },
    onClose: cleanup,
    buttons: [
      {
        label: t("Transform"),
        onClick: () => {
          transformMap();
          Dialog.close("transformTool");
        }
      },
      {
        label: t("Cancel"),
        onClick: () => {
          Dialog.close("transformTool");
        }
      }
    ]
  });
}

function renderDialog(): void {
  Dialog.destroy("transformTool");

  const pointsValue = String(options.generation.graph.density);
  const cells = POINTS_BY_DENSITY[+pointsValue];
  const { width, height } = options.map.graph;

  const html = /* html */ `<div id="transformTool" class="dialog">
    ${renderIntro()}
    <div
      id="transformToolBody"
      style="
        padding: 0.5em 0;
        width: 100%;
        display: grid;
        grid-template-columns: 1fr 1fr;
        grid-template-rows: repeat(6, 1fr);
        align-items: center;
      "
    >
      <div>${t("Points number")}</div>
      <div>
        <input id="transformPointsInput" type="range" min="1" max="13" value="${pointsValue}" />
        <output id="transformPointsFormatted" style="color: ${cellsDensityColor(cells)}">${cells / 1000}K</output>
      </div>
      <div>${t("Map size")}</div>
      <div>
        <label>W: <input id="transformWidth" type="number" min="240" style="width: 5em" value="${width}" /></label>
        <label>H: <input id="transformHeight" type="number" min="135" style="width: 5em" value="${height}" /></label>
      </div>
      <div>${t("Shift")}</div>
      <div>
        <label>X: <input id="transformShiftX" type="number" size="4" value="0" /></label>
        <label>Y: <input id="transformShiftY" type="number" size="4" value="0" /></label>
      </div>
      <div>${t("Rotate")}</div>
      <div>
        <input id="transformAngleInput" type="range" min="0" max="359" value="0" />
        <output id="transformAngleOutput">0</output>°
      </div>
      <div>${t("Scale")}</div>
      <div>
        <input id="transformScaleInput" type="range" min="-25" max="25" step="any" value="0" />
        <output id="transformScaleResult">1</output>x
      </div>
      <div>${t("Mirror")}</div>
      <div style="display: flex; gap: 0.5em">
        ${checkbox("transformMirrorH", t("horizontally"))}
        ${checkbox("transformMirrorV", t("vertically"))}
      </div>
    </div>
    ${renderPreview()}
  </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);
}

function addListeners(): void {
  ensureEl("transformToolBody").addEventListener("input", handleInput);
  getInput("transformPointsInput").oninput = handlePointsInput;
  pickArea(fitArea);

  ensureEl("newMapPreview").addEventListener("wheel", handleWheel);
  const dragPreview = drag<HTMLElement, unknown>().subject(getPreviewShift).on("drag", handlePreviewDrag);
  select<HTMLElement, unknown>("#newMapPreview").call(dragPreview);
}

function cleanup(): void {
  stopPicking();
  Dialog.destroy("transformTool");
}

/** The new map extent; values under an input's minimum are read as the minimum */
function getSize(): [width: number, height: number] {
  const read = (id: string) => {
    const input = getInput(id);
    return Math.max(Math.round(+input.value || 0), +input.min);
  };
  return [read("transformWidth"), read("transformHeight")];
}

function handlePointsInput(e: Event): void {
  const cells = POINTS_BY_DENSITY[+(e.target as HTMLInputElement).value];
  const output = ensureEl<HTMLOutputElement>("transformPointsFormatted");
  output.value = `${cells / 1000}K`;
  output.style.color = cellsDensityColor(cells);
}

function handleInput(): void {
  ensureEl<HTMLOutputElement>("transformAngleOutput").value = getInput("transformAngleInput").value;
  ensureEl<HTMLOutputElement>("transformScaleResult").value = String(getScale());

  const [width, height] = getSize();
  showNewMap({ width, height, ...getProjection(width, height) });
}

/** Scale and shift the map until the area fills the new one; without an area, show the map whole */
function fitArea(area: Box | null): void {
  const scaleInput = getInput("transformScaleInput");
  if (!area) {
    scaleInput.value = "0";
    setShift(0, 0);
    return;
  }

  const [width, height] = getSize();
  const [left, top, right, bottom] = area;
  const { projection } = getProjection(width, height);
  const corners = [projection(left, top), projection(right, top), projection(right, bottom), projection(left, bottom)];
  const [x0, y0, x1, y1] = getBounds(corners);
  const fit = getScale() * Math.min(width / (x1 - x0), height / (y1 - y0));
  scaleInput.value = String(Math.log(Math.floor(fit * 100) / 100) / Math.log(SCALE_STEP)); // rounded up it would cut the area

  const [shiftX, shiftY] = getShift();
  const [x, y] = getProjection(width, height).projection((left + right) / 2, (top + bottom) / 2);
  setShift(shiftX + width / 2 - x, shiftY + height / 2 - y);
}

function getInput(id: string): HTMLInputElement {
  return ensureEl<HTMLInputElement>(id);
}

function getScale(): number {
  return rn(SCALE_STEP ** +getInput("transformScaleInput").value, 2);
}

function getShift(): [x: number, y: number] {
  return [+getInput("transformShiftX").value, +getInput("transformShiftY").value];
}

function setShift(x: number, y: number): void {
  getInput("transformShiftX").value = String(Math.round(x));
  getInput("transformShiftY").value = String(Math.round(y));
  handleInput();
}

/** The shift in preview pixels, for the drag to add to */
function getPreviewShift(): { x: number; y: number } {
  const scale = getPreviewScale(...getSize());
  const [x, y] = getShift();
  return { x: x * scale, y: y * scale };
}

function handlePreviewDrag({ x, y }: { x: number; y: number }): void {
  const scale = getPreviewScale(...getSize());
  setShift(x / scale, y / scale);
}

function handleWheel(e: WheelEvent): void {
  const scaleInput = getInput("transformScaleInput");
  scaleInput.value = String(+scaleInput.value - Math.sign(e.deltaY));
  handleInput();
}

function transformMap(): void {
  log.group("transformMap");

  try {
    MapRestoration.transaction(() => {
      const transformPointsValue = getInput("transformPointsInput").value;
      const globalPointsValue = String(options.generation.graph.density);
      if (transformPointsValue !== globalPointsValue) App.changeCellsDensity(+transformPointsValue);

      const [width, height] = getSize();
      const newMap = { width, height, ...getProjection(width, height) };
      relocateGeography(width, height);

      undraw();
      Resample.process({ ...newMap, scale: 1 });
      Options.save();
      applyGraphSize();
      fitMapToScreen();
      Camera.reset(0);
    });
  } catch (error) {
    log.error(error);
    redrawMap();
    const failed = t("Failed to transform the map: {{error}}", { error: (error as Error).message });
    toast(sentences(failed, t("The map is unchanged")), "error");
    log.groupEnd();
    return;
  }

  Layers.drawAll();

  registerMap();
  log.groupEnd();
}

/**
 * The canvas grows or shrinks around the map: km per pixel are kept,
 * so the latitude span follows the height and the map center keeps its place on the globe
 */
function relocateGeography(width: number, height: number): void {
  const { geography, graph } = options.map;
  if (width === graph.width && height === graph.height) return;

  const { latT, latN, lonT, lonE } = geography.coordinates;
  const centerLat = latN - latT / 2;
  const centerLon = lonE - lonT / 2;

  geography.mapSize = rn(Math.min((geography.mapSize * height) / graph.height, 100), 2);
  const newLatT = (geography.mapSize / 100) * 180;
  const newLonT = Math.min((width / height) * newLatT, 360);

  const shift = (free: number, offset: number) => (free > 0 ? rn(minmax((offset / free) * 100, 0, 100), 2) : 50);
  geography.latitude = shift(180 - newLatT, 90 - centerLat - newLatT / 2);
  geography.longitude = shift(360 - newLonT, 180 - centerLon - newLonT / 2);
}

function getProjection(width: number, height: number) {
  const centerX = options.map.graph.width / 2;
  const centerY = options.map.graph.height / 2;
  const newCenterX = width / 2;
  const newCenterY = height / 2;
  const [shiftX, shiftY] = getShift();
  const angle = (+getInput("transformAngleInput").value / 180) * Math.PI;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const scale = getScale();
  const mirrorH = getInput("transformMirrorH").checked;
  const mirrorV = getInput("transformMirrorV").checked;

  function projection(x: number, y: number): [number, number] {
    // center the point
    x -= centerX;
    y -= centerY;

    // apply scale
    if (scale !== 1) {
      x *= scale;
      y *= scale;
    }

    // apply rotation
    if (angle) [x, y] = [x * cos - y * sin, x * sin + y * cos];

    // apply mirroring
    if (mirrorH) x = -x;
    if (mirrorV) y = -y;

    // center on the new canvas and apply shift
    return [x + newCenterX + shiftX, y + newCenterY + shiftY];
  }

  function inverse(x: number, y: number): [number, number] {
    // undo shift and center the point
    x -= newCenterX + shiftX;
    y -= newCenterY + shiftY;

    // undo mirroring
    if (mirrorV) y = -y;
    if (mirrorH) x = -x;

    // undo rotation
    if (angle !== 0) [x, y] = [x * cos + y * sin, -x * sin + y * cos];

    // undo scale
    if (scale !== 1) {
      x /= scale;
      y /= scale;
    }

    // uncenter the point
    return [x + centerX, y + centerY];
  }

  return { projection, inverse };
}

export const TransformTool = { open };
