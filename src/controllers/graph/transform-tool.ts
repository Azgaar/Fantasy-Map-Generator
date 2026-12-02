import { cellsDensityColor, POINTS_BY_DENSITY } from "@/data/graph-density";
import { registerMap } from "@/model/map-history";
import { MapRestoration } from "@/model/map-restoration";
import { Options } from "@/model/options/options-model";
import { Resample } from "@/model/resample";
import { Layers } from "@/renderers/layers";
import { undraw } from "@/renderers/undraw";
import { Services } from "@/services";
import { App } from "@/ui/app-commands";
import { Dialog } from "@/ui/dialog/dialog";
import { checkbox } from "@/ui/elements/checkbox";
import { applyGraphSize, fitMapToScreen, redrawMap } from "@/ui/map/canvas";
import { resetZoom } from "@/ui/map/zoom";
import { tip } from "@/ui/tooltips";
import { sentences, t } from "@/utils/i18n";
import { log } from "@/utils/logger";
import { ensureEl, findEl } from "@/utils/node-utils";
import { minmax, rn } from "@/utils/number-utils";

let mouseIsDown = false;
let mouseX = 0;
let mouseY = 0;

function open(): void {
  renderDialog();
  addListeners();
  void loadPreview();

  Dialog.open("transformTool", {
    title: t("Transform Map"),
    position: { my: "center", at: "center", of: "svg" },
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
    <div style="padding-top: 0.5em; width: 40em; font-weight: bold">
      ${t("This operation is destructive and irreversible. It will create a completely new map based on the current one. Don't forget to save the .map file to your machine first!")}
    </div>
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
        <input id="transformScaleInput" type="range" min="-25" max="25" value="0" />
        <output id="transformScaleResult">1</output>x
      </div>
      <div>${t("Mirror")}</div>
      <div style="display: flex; gap: 0.5em">
        ${checkbox("transformMirrorH", t("horizontally"))}
        ${checkbox("transformMirrorV", t("vertically"))}
      </div>
    </div>
    <div id="transformPreview" style="position: relative; overflow: hidden; outline: 1px solid #666">
      <canvas id="transformPreviewCanvas" style="position: absolute; transform-origin: center"></canvas>
    </div>
  </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);
}

function addListeners(): void {
  ensureEl("transformToolBody").addEventListener("input", handleInput);
  ensureEl<HTMLInputElement>("transformPointsInput").oninput = handlePointsInput;

  const preview = ensureEl("transformPreview");
  preview.addEventListener("mousedown", handleMousedown);
  preview.addEventListener("mouseup", handleMouseup);
  preview.addEventListener("mousemove", handleMousemove);
  preview.addEventListener("wheel", handleWheel);
}

function cleanup(): void {
  mouseIsDown = false;
  Dialog.destroy("transformTool");
}

/** The new map extent; values under an input's minimum are read as the minimum */
function getSize(): [width: number, height: number] {
  const read = (id: string) => {
    const input = ensureEl<HTMLInputElement>(id);
    return Math.max(Math.round(+input.value || 0), +input.min);
  };
  return [read("transformWidth"), read("transformHeight")];
}

/** Preview pixels per map pixel: the new extent fits the preview box */
function getPreviewScale(): number {
  const [width, height] = getSize();
  return Math.min(400, window.innerWidth * 0.5) / Math.max(width, height);
}

/** The frame shows the new extent, the current map centered in it */
function layoutPreview(): void {
  const [width, height] = getSize();
  const previewScale = getPreviewScale();
  const frame = ensureEl("transformPreview").style;
  frame.width = `${width * previewScale}px`;
  frame.height = `${height * previewScale}px`;

  const canvas = ensureEl("transformPreviewCanvas").style;
  canvas.width = `${options.map.graph.width * previewScale}px`;
  canvas.height = `${options.map.graph.height * previewScale}px`;
  canvas.left = `${((width - options.map.graph.width) * previewScale) / 2}px`;
  canvas.top = `${((height - options.map.graph.height) * previewScale) / 2}px`;
}

async function loadPreview(): Promise<void> {
  layoutPreview();
  const width = Math.min(400, window.innerWidth * 0.5);
  const height = (options.map.graph.height * width) / options.map.graph.width;

  const urlOptions = { noWater: true, fullMap: true, noLabels: true, noScaleBar: true, noVignette: true, noIce: true };
  const url = await Services.ExportMap.getMapURL("png", urlOptions);
  const SCALE = 4;

  const img = new Image();
  img.src = url;
  img.onload = () => {
    const $canvas = findEl<HTMLCanvasElement>("transformPreviewCanvas");
    if (!$canvas) return; // closed before the preview loaded
    $canvas.width = width * SCALE;
    $canvas.height = height * SCALE;
    $canvas.getContext("2d")?.drawImage(img, 0, 0, width * SCALE, height * SCALE);
  };
}

function handlePointsInput(e: Event): void {
  const cells = POINTS_BY_DENSITY[+(e.target as HTMLInputElement).value];
  const output = ensureEl<HTMLOutputElement>("transformPointsFormatted");
  output.value = `${cells / 1000}K`;
  output.style.color = cellsDensityColor(cells);
}

function handleInput(): void {
  layoutPreview();
  const previewScale = getPreviewScale();

  const angleDegrees = ensureEl<HTMLInputElement>("transformAngleInput").value;
  ensureEl<HTMLOutputElement>("transformAngleOutput").value = angleDegrees;
  const angle = (+angleDegrees / 180) * Math.PI;
  const shiftX = +ensureEl<HTMLInputElement>("transformShiftX").value;
  const shiftY = +ensureEl<HTMLInputElement>("transformShiftY").value;
  const mirrorH = ensureEl<HTMLInputElement>("transformMirrorH").checked;
  const mirrorV = ensureEl<HTMLInputElement>("transformMirrorV").checked;

  const EXP = 1.0965;
  const scale = rn(EXP ** +ensureEl<HTMLInputElement>("transformScaleInput").value, 2); // [0.1, 10]x
  ensureEl<HTMLOutputElement>("transformScaleResult").value = String(scale);

  ensureEl<HTMLCanvasElement>("transformPreviewCanvas").style.transform = `
    translate(${shiftX * previewScale}px, ${shiftY * previewScale}px)
    scale(${mirrorH ? -scale : scale}, ${mirrorV ? -scale : scale})
    rotate(${angle}rad)
  `;
}

function handleMousedown(e: MouseEvent): void {
  const previewScale = getPreviewScale();

  mouseIsDown = true;
  const shiftX = +ensureEl<HTMLInputElement>("transformShiftX").value;
  const shiftY = +ensureEl<HTMLInputElement>("transformShiftY").value;
  mouseX = shiftX - e.clientX / previewScale;
  mouseY = shiftY - e.clientY / previewScale;
}

function handleMouseup(): void {
  mouseIsDown = false;
}

function handleMousemove(e: MouseEvent): void {
  if (!mouseIsDown) return;
  e.preventDefault();

  const previewScale = getPreviewScale();

  ensureEl<HTMLInputElement>("transformShiftX").value = String(Math.round(mouseX + e.clientX / previewScale));
  ensureEl<HTMLInputElement>("transformShiftY").value = String(Math.round(mouseY + e.clientY / previewScale));
  handleInput();
}

function handleWheel(e: WheelEvent): void {
  const $scaleInput = ensureEl<HTMLInputElement>("transformScaleInput");
  $scaleInput.value = String($scaleInput.valueAsNumber - Math.sign(e.deltaY));
  handleInput();
}

function transformMap(): void {
  log.group("transformMap");

  try {
    MapRestoration.transaction(() => {
      const transformPointsValue = ensureEl<HTMLInputElement>("transformPointsInput").value;
      const globalPointsValue = String(options.generation.graph.density);
      if (transformPointsValue !== globalPointsValue) App.changeCellsDensity(+transformPointsValue);

      const [width, height] = getSize();
      const [projection, inverse] = getProjection(width, height);
      relocateGeography(width, height);

      undraw();
      Resample.process({ projection, inverse, scale: 1, width, height });
      Options.save();
      applyGraphSize();
      fitMapToScreen();
      resetZoom(0);
    });
  } catch (error) {
    log.error(error);
    redrawMap();
    const failed = t("Failed to transform the map: {{error}}", { error: (error as Error).message });
    tip(sentences(failed, t("The map is unchanged")), false, "error", 6000);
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

function getProjection(
  width: number,
  height: number
): [(x: number, y: number) => [number, number], (x: number, y: number) => [number, number]] {
  const centerX = options.map.graph.width / 2;
  const centerY = options.map.graph.height / 2;
  const newCenterX = width / 2;
  const newCenterY = height / 2;
  const shiftX = +ensureEl<HTMLInputElement>("transformShiftX").value;
  const shiftY = +ensureEl<HTMLInputElement>("transformShiftY").value;
  const angle = (+ensureEl<HTMLInputElement>("transformAngleInput").value / 180) * Math.PI;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const scale = +ensureEl<HTMLOutputElement>("transformScaleResult").value;
  const mirrorH = ensureEl<HTMLInputElement>("transformMirrorH").checked;
  const mirrorV = ensureEl<HTMLInputElement>("transformMirrorV").checked;

  function project(x: number, y: number): [number, number] {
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

  return [project, inverse];
}

export const TransformTool = { open };
