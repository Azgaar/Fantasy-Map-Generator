import type { Layer } from "@/renderers/layers/layer";
import { type LayerId, Layers } from "@/renderers/layers/layers";
import { viewport } from "@/renderers/viewport/viewport";
import { Dialog } from "@/ui/dialog/dialog";

import { Camera } from "@/ui/map/camera";
import { t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { minmax, rn } from "@/utils/number-utils";

const PICTURE_WIDTH = 640; // px, twice the minimap: sharp on a dense screen
let stopFollowing: (() => void) | undefined;

function open(): void {
  Dialog.closeAll("#minimap, .stable");
  renderDialog();
  drawLayers();
  updateMinimap();
  stopFollowing?.();
  const unsubscribes = [Camera.onMove(updateMinimap), Layers.subscribe(drawLayers)];
  const canvases = Layers.all.filter(layer => layer.canvas).map(layer => layer.getCanvas());
  for (const canvas of canvases) canvas.addEventListener("drawn", drawPictures);
  stopFollowing = () => {
    for (const unsubscribe of unsubscribes) unsubscribe();
    for (const canvas of canvases) canvas.removeEventListener("drawn", drawPictures);
  };

  Dialog.open("minimap", {
    title: t("Minimap"),
    width: "auto",
    position: { my: "left bottom", at: "left+10 bottom-25", of: "svg" },
    onClose: closeMinimap
  });
}

function renderDialog(): void {
  Dialog.destroy("minimap");
  const html = /* html */ `<div id="minimap" class="dialog stable">
      <div id="minimapViewportWrap">
        <svg id="minimapSurface" preserveAspectRatio="xMidYMid meet" aria-label="${t("Map minimap")}">
          <g id="minimapLayers"></g>
          <rect id="minimapViewport"></rect>
        </svg>
      </div>
    </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);
  ensureEl("minimapSurface").addEventListener("click", minimapClickToPan);

  findEl("minimapStyles")?.remove();
  const style = document.createElement("style");
  style.id = "minimapStyles";
  style.textContent = /* css */ `
    #minimap {
      padding: 0;
      overflow: hidden;
      background: transparent;
    }

    #minimapViewportWrap {
      position: relative;
      width: 20em;
      border: 0;
    }

    #minimapSurface {
      display: block;
      width: 100%;
      height: auto;
      cursor: crosshair;
    }

    #minimapLayers {
      pointer-events: none;
    }

    #minimapViewport {
      fill: rgba(190, 255, 137, 0.1);
      stroke: #624954;
      stroke-width: 1;
      stroke-dasharray: 4;
      vector-effect: non-scaling-stroke;
      pointer-events: none;
    }
  `;
  document.head.append(style);
}

function closeMinimap(): void {
  stopFollowing?.();
  stopFollowing = undefined;
  Dialog.destroy("minimap");
  findEl("minimapStyles")?.remove();
}

function minimapClickToPan(event: MouseEvent): void {
  const minimap = findEl<SVGSVGElement>("minimapSurface");
  if (!minimap) return;

  const point = minimap.createSVGPoint();
  point.x = event.clientX;
  point.y = event.clientY;

  const ctm = minimap.getScreenCTM();
  if (!ctm) return;

  const svgPoint = point.matrixTransform(ctm.inverse());
  const x = minmax(svgPoint.x, 0, options.map.graph.width);
  const y = minmax(svgPoint.y, 0, options.map.graph.height);
  Camera.zoomTo(x, y, viewport.scale, 450);
}

/** The layers that are on, each mirrored live: the camera is above their groups, so they show the whole map */
function drawLayers(): void {
  const isShown = ({ id, parent, canvas }: Layer) =>
    parent === "viewbox" && Layers.isOn(id as LayerId) && (!canvas || !!canvas.getPicture);
  const shown = Layers.all.filter(isShown);
  const { width, height } = options.map.graph;
  ensureEl("minimapLayers").innerHTML = shown
    .map(({ id, canvas }) =>
      canvas ? `<image data-canvas="${id}" width="${width}" height="${height}"/>` : `<use href="#${id}"/>`
    )
    .join("");
  drawPictures();
}

/** A canvas has nothing to mirror: its layer is a picture, made again whenever the layer is */
function drawPictures(): void {
  const { width, height } = options.map.graph;
  for (const image of ensureEl("minimapLayers").querySelectorAll<SVGImageElement>("[data-canvas]")) {
    const layer = Layers.get(image.dataset.canvas as LayerId);
    const picture = layer.canvas!.getPicture!(PICTURE_WIDTH, Math.round((PICTURE_WIDTH * height) / width));
    image.setAttribute("href", picture);
    image.setAttribute("style", layer.getCanvas().getAttribute("style") ?? ""); // its opacity and filter
  }
}

function updateMinimap(): void {
  const minimap = findEl<SVGSVGElement>("minimapSurface");
  const viewportRect = findEl<SVGRectElement>("minimapViewport");
  if (!minimap || !viewportRect) return;

  minimap.setAttribute("viewBox", `0 0 ${options.map.graph.width} ${options.map.graph.height}`);
  const inverseScale = viewport.scale ? 1 / viewport.scale : 1;

  const left = Math.max(0, -viewport.x * inverseScale);
  const top = Math.max(0, -viewport.y * inverseScale);
  const right = Math.min(options.map.graph.width, left + viewport.width * inverseScale);
  const bottom = Math.min(options.map.graph.height, top + viewport.height * inverseScale);

  viewportRect.setAttribute("x", String(rn(left, 3)));
  viewportRect.setAttribute("y", String(rn(top, 3)));
  viewportRect.setAttribute("width", String(rn(Math.max(0, right - left), 3)));
  viewportRect.setAttribute("height", String(rn(Math.max(0, bottom - top), 3)));
}

export const Minimap = { open };
