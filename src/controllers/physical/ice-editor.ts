import { type D3DragEvent, drag, type Selection, select } from "d3";
import { Controllers } from "@/controllers";
import { Grid } from "@/model/graph/grid-generator";
import { Ice } from "@/model/physical/ice-generator";
import { redrawGlacier, redrawIceberg } from "@/renderers/layers/draw-ice";
import { Layers } from "@/renderers/layers/layers";
import { Dialog } from "@/ui/dialog/dialog";
import { getMapPoint } from "@/ui/map/map-pointer";
import { applyDefaultViewboxEvents } from "@/ui/map/viewbox-events";
import { StatusLine } from "@/ui/status-line";
import { sentences, t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { parseTransform } from "@/utils/string-utils";

let selectedIce: Selection<SVGElement, unknown, HTMLElement, unknown>;

function open(element: SVGElement): void {
  if (options.app.mode) return;
  if (findEl("iceEditor") && element === selectedIce.node()) return;

  Dialog.closeAll(".stable");
  Layers.show("ice");

  selectedIce = select<SVGElement, unknown>(element) as unknown as typeof selectedIce;
  const id = +selectedIce.attr("data-id");
  const iceElement = pack.ice.find(el => el.i === id);
  const isGlacier = selectedIce.attr("type") === "glacier";
  const type = isGlacier ? t("Glacier") : t("Iceberg");

  renderDialog();

  const randomizeBtn = ensureEl("iceRandomize");
  const sizeInput = ensureEl<HTMLInputElement>("iceSize");
  randomizeBtn.style.display = isGlacier ? "none" : "inline-block";
  sizeInput.style.display = isGlacier ? "none" : "inline-block";
  if (!isGlacier) sizeInput.value = String(iceElement && "size" in iceElement ? iceElement.size : "");

  select(Layers.get("ice").find())
    .selectAll<SVGElement, unknown>("*")
    .classed("draggable", true)
    .call(drag<SVGElement, unknown>().on("drag", dragElement));

  Dialog.open("iceEditor", {
    title: t("Edit {{- type}}", { type }),
    position: { my: "center top+60", at: "top", of: "svg" },
    onClose: closeEditor
  });
}

function renderDialog(): void {
  Dialog.destroy("iceEditor");

  const html = /* html */ `<div id="iceEditor" class="dialog">
    <button id="iceEditStyle" data-tip="${t("Edit style in Style Editor")}" class="icon-brush"></button>
    <button id="iceRandomize" data-tip="${t("Randomize Iceberg shape")}" class="icon-shuffle"></button>
    <input id="iceSize" data-tip="${t("Change Iceberg size")}" type="range" min=".05" max="2" step=".01" />
    <button id="iceNew" data-tip="${t("Add an Iceberg (click on map)")}" class="icon-plus"></button>
    <button id="iceRemove" data-tip="${t("Remove")}" data-shortcut="Delete" class="icon-trash fastDelete"></button>
  </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);

  // add listeners — dropped together with the dialog HTML on close
  ensureEl("iceEditStyle").addEventListener("click", () => void Controllers.StyleEditor.open("ice"));
  ensureEl("iceRandomize").addEventListener("click", randomizeShape);
  ensureEl<HTMLInputElement>("iceSize").addEventListener("input", changeSize);
  ensureEl("iceNew").addEventListener("click", toggleAdd);
  ensureEl("iceRemove").addEventListener("click", removeIce);
}

function randomizeShape(): void {
  const selectedId = +selectedIce.attr("data-id");
  Ice.randomizeIcebergShape(selectedId);
  redrawIceberg(selectedId);
}

function changeSize(this: HTMLInputElement): void {
  const newSize = +this.value;
  const selectedId = +selectedIce.attr("data-id");
  Ice.changeIcebergSize(selectedId, newSize);
  redrawIceberg(selectedId);
}

function toggleAdd(): void {
  const iceNewBtn = ensureEl("iceNew");
  iceNewBtn.classList.toggle("pressed");
  if (iceNewBtn.classList.contains("pressed")) {
    select<SVGElement, unknown>("#viewbox").style("cursor", "crosshair").on("click", addIcebergOnClick);
    StatusLine.pin("icebergAdd", sentences(t("Click on map to create an iceberg"), t("Hold Shift to add multiple")));
  } else {
    StatusLine.unpin("icebergAdd");
    applyDefaultViewboxEvents();
  }
}

function addIcebergOnClick(event: PointerEvent): void {
  const [x, y] = getMapPoint(event);
  const i = Grid.findCell(x, y);
  const size = +ensureEl<HTMLInputElement>("iceSize").value || 1;

  redrawIceberg(Ice.addIceberg(i, size));

  if (event.shiftKey === false) toggleAdd();
}

function removeIce(): void {
  const isGlacier = selectedIce.attr("type") === "glacier";
  Dialog.confirm({
    title: t("Remove"),
    message: isGlacier
      ? t("Are you sure you want to remove the glacier?")
      : t("Are you sure you want to remove the iceberg?"),
    confirm: t("Remove"),
    onConfirm: () => {
      const id = +selectedIce.attr("data-id");
      Ice.removeIce(id);
      if (isGlacier) redrawGlacier(id);
      else redrawIceberg(id);
      Dialog.close("iceEditor");
    }
  });
}

function dragElement(this: SVGElement, event: D3DragEvent<SVGElement, unknown, unknown>): void {
  const selectedId = +selectedIce.attr("data-id");
  const initialTransform = parseTransform(this.getAttribute("transform") ?? "");
  const dx = +initialTransform[0] - event.x;
  const dy = +initialTransform[1] - event.y;

  event.on("drag", function (this: SVGElement, dragEvent: D3DragEvent<SVGElement, unknown, unknown>) {
    const x = dragEvent.x;
    const y = dragEvent.y;
    this.setAttribute("transform", `translate(${dx + x},${dy + y})`);

    // Store offset for visual positioning; actual geometry stays in points
    const iceData = pack.ice.find(el => el.i === selectedId);
    if (iceData) iceData.offset = [dx + x, dy + y];
  });
}

function closeEditor(): void {
  const wasAdding = ensureEl("iceNew").classList.contains("pressed");
  select(Layers.get("ice").find()).selectAll<SVGElement, unknown>("*").classed("draggable", false).on(".drag", null);
  StatusLine.unpin("icebergAdd");
  ensureEl("iceNew").classList.remove("pressed");
  if (wasAdding) applyDefaultViewboxEvents();
  Dialog.destroy("iceEditor");
  selectedIce = null!;
}

export const IceEditor = { open };
