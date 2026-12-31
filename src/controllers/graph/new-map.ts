// What the Submap and Transform tools share: a box drawn on the map picks the area, an outline and a preview show the new map
import { type D3DragEvent, drag, select } from "d3";
import { drawMarquee, removeSelection } from "@/renderers/overlays/cell-selection";
import { viewport } from "@/renderers/viewport/viewport";
import { Services } from "@/services";
import type { Point } from "@/types/global";
import { getMapPoint } from "@/ui/map/map-pointer";
import { applyDefaultViewboxEvents } from "@/ui/map/viewbox-events";
import { t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { minmax } from "@/utils/number-utils";
import { type Box, getBounds } from "@/utils/path-utils";

type DragEvent = D3DragEvent<SVGGElement, unknown, unknown>;
type Projection = (x: number, y: number) => Point;

/** The map to come: its size, and where the points of the current one go */
interface NewMap {
  width: number;
  height: number;
  projection: Projection;
  inverse: Projection;
}

const MIN_SIDE = 5; // px on screen, a smaller box is a click
const PREVIEW_SIDE = 400; // px
const PICTURE_SIDE = 3200; // px, more than the preview: a part of the map is enlarged

/** The warning and the helper text both dialogs open with */
export const renderIntro = (): string => /* html */ `<p style="width: 40em; font-weight: bold">
    ${t("This operation is destructive and irreversible. It will create a completely new map based on the current one. Don't forget to save the .map file to your machine first!")}
  </p>
  <p style="width: 40em">
    ${t("Drag over the map to draw a box around the area to keep, click to reset")}
  </p>`;

export function renderPreview(): string {
  const { width, height } = options.map.graph;
  const background = styles.ocean.groups.base.attrs.fill ?? "none"; // beyond the current map is sea
  return /* html */ `<div id="newMapPreview" style="position: relative; overflow: hidden; outline: 1px solid #666; background: ${background}">
    <canvas style="position: absolute; transform-origin: 0 0; width: ${width}px; height: ${height}px"></canvas>
  </div>`;
}

/** Take over the drags and clicks on the map: a box gives its area in map units, a click gives none */
export function pickArea(onPick: (area: Box | null) => void): void {
  const { width, height } = options.map.graph;
  const getPoint = (event: DragEvent): Point => {
    const [x, y] = getMapPoint(event);
    return [minmax(x, 0, width), minmax(y, 0, height)];
  };

  const start = (event: DragEvent) => {
    const from = getPoint(event);
    event.on("drag", (dragEvent: DragEvent) => {
      const [x0, y0, x1, y1] = getBounds([from, getPoint(dragEvent)]);
      if (Math.min(x1 - x0, y1 - y0) * viewport.scale >= MIN_SIDE) onPick([x0, y0, x1, y1]);
    });
  };

  select<SVGGElement, unknown>("#viewbox")
    .style("cursor", "crosshair")
    .on("click", () => onPick(null))
    .call(drag<SVGGElement, unknown>().clickDistance(MIN_SIDE).on("start", start));
}

export function stopPicking(): void {
  removeSelection();
  applyDefaultViewboxEvents();
}

/** Preview pixels per map pixel: the new map fits the preview box */
export function getPreviewScale(width: number, height: number): number {
  return Math.min(PREVIEW_SIDE, window.innerWidth * 0.5) / Math.max(width, height);
}

/** Outline the new map on the current one and show it in the preview */
export function showNewMap({ width, height, projection, inverse }: NewMap): void {
  drawMarquee([inverse(0, 0), inverse(width, 0), inverse(width, height), inverse(0, height)], false);

  const scale = getPreviewScale(width, height);
  const preview = ensureEl("newMapPreview");
  Object.assign(preview.style, { width: `${width * scale}px`, height: `${height * scale}px` });

  const [x, y] = projection(0, 0);
  const [rightX, rightY] = projection(1, 0);
  const [downX, downY] = projection(0, 1);
  const matrix = [rightX - x, rightY - y, downX - x, downY - y, x, y].map(value => value * scale);
  preview.querySelector("canvas")!.style.transform = `matrix(${matrix})`;
}

/** Draw the current map for the preview; its labels and compass are placed anew on the new one */
export async function drawPreview(): Promise<void> {
  const { width, height } = options.map.graph;
  const hidden = '[data-layer="compass"]';
  const urlOptions = { fullMap: true, noLabels: true, noScaleBar: true, noVignette: true, hidden };
  const picture = new Image();
  picture.src = await Services.ExportMap.getMapURL("png", urlOptions);
  await picture.decode();

  const canvas = findEl("newMapPreview")?.querySelector("canvas");
  if (!canvas) return; // closed before the picture loaded
  const scale = PICTURE_SIDE / Math.max(width, height);
  canvas.width = width * scale;
  canvas.height = height * scale;
  canvas.getContext("2d")?.drawImage(picture, 0, 0, canvas.width, canvas.height);
}
