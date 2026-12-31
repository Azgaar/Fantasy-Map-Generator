import { select } from "d3";
import { Controllers } from "@/controllers";
import { Pack } from "@/model/graph/pack-generator";
import { Rivers } from "@/model/physical/river-generator";
import { Layers } from "@/renderers/layers/layers";
import { Dialog } from "@/ui/dialog/dialog";
import { addControlCells } from "@/ui/map/control-points";
import { getMapPoint } from "@/ui/map/map-pointer";
import { applyDefaultViewboxEvents } from "@/ui/map/viewbox-events";
import { StatusLine } from "@/ui/status-line";
import { toast } from "@/ui/toasts";
import { t } from "@/utils/i18n";
import { ensureEl } from "@/utils/node-utils";
import { errorText } from "@/utils/string-utils";

let creatorCells: number[] = [];

let isCellsLayerForced = false; // the cells layer is turned on for the editing mode

function open(): void {
  if (options.app.mode) return;
  Dialog.closeAll();
  Layers.show("rivers");

  isCellsLayerForced = !Layers.isOn("cells");
  Layers.show("cells");

  StatusLine.pin("riverCreator", t("Click to add river point, click again to remove"));
  addControlCells();
  select<SVGElement, unknown>("#viewbox").style("cursor", "crosshair").on("click", onCellClick);

  creatorCells = [];
  renderDialog();

  Dialog.open("riverCreator", {
    title: t("Create River"),
    position: { my: "left top", at: "left+10 top+10", of: "#map" },
    onClose: closeRiverCreator
  });
}

function renderDialog(): void {
  Dialog.destroy("riverCreator");

  const html = /* html */ `<div id="riverCreator" class="dialog">
    <div id="riverCreatorBody" class="table"></div>
    <div id="riverCreatorBottom">
      <button id="riverCreatorComplete" data-tip="${t("Complete river creation")}" class="icon-check"></button>
      <button id="riverCreatorCancel" data-tip="${t("Cancel the creation")}" class="icon-cancel"></button>
    </div>
  </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);

  // add listeners — dropped together with the dialog HTML on close
  ensureEl("riverCreatorComplete").addEventListener("click", addRiver);
  ensureEl("riverCreatorCancel").addEventListener("click", cancelCreation);
  ensureEl("riverCreatorBody").addEventListener("click", onBodyClick);
}

function cancelCreation(): void {
  Dialog.close("riverCreator");
}

function onBodyClick(ev: Event): void {
  const el = ev.target as HTMLElement;
  const cl = el.classList;
  const cell = +(el.parentNode as HTMLElement).dataset.cell!;
  if (cl.contains("editFlux")) pack.cells.fl[cell] = +(el as HTMLInputElement).value;
  else if (cl.contains("icon-trash-empty")) removeCell(cell);
}

function onCellClick(this: SVGElement, event: MouseEvent): void {
  const cell = Pack.findCell(...getMapPoint(event))!;

  if (creatorCells.includes(cell)) removeCell(cell);
  else addCell(cell);
}

function addCell(cell: number): void {
  creatorCells.push(cell);
  drawCells(creatorCells);

  const flux = pack.cells.fl[cell];
  const line = `<div class="editorLine" data-cell="${cell}">
      <span>Cell ${cell}</span>
      <span data-tip="${t("Set flux affects river width")}" style="margin-left: 0.4em">${t("Flux")}</span>
      <input type="number" min=0 value="${flux}" class="editFlux" style="width: 5em"/>
      <span data-tip="${t("Remove")}" class="icon-trash-empty pointer"></span>
    </div>`;
  ensureEl("riverCreatorBody").innerHTML += line;
}

function removeCell(cell: number): void {
  creatorCells = creatorCells.filter(c => c !== cell);
  drawCells(creatorCells);
  ensureEl("riverCreatorBody").querySelector(`div[data-cell='${cell}']`)?.remove();
}

function drawCells(cells: number[]): void {
  select(Layers.get("controls").find())
    .select("#controlCells")
    .selectAll(`polygon`)
    .data(cells)
    .join("polygon")
    .attr("points", (d: number) => String(Pack.getPolygon(d)))
    .attr("class", "current");
}

function addRiver(): void {
  if (creatorCells.length < 2) {
    toast(t("Add at least 2 cells"), "error");
    return;
  }
  let riverId: number;
  try {
    riverId = Rivers.create(creatorCells);
  } catch (error) {
    toast(errorText(error), "error");
    return;
  }
  Layers.draw("rivers");
  void Controllers.RiverEditor.open(`river${riverId}`);
}

function closeRiverCreator(): void {
  select(Layers.get("controls").find()).select("#controlCells").remove();
  applyDefaultViewboxEvents();
  StatusLine.unpin("riverCreator");

  if (isCellsLayerForced) Layers.hide("cells");
  isCellsLayerForced = false;

  creatorCells = [];
  Dialog.destroy("riverCreator");
}

export const RiverCreator = { open };
