import { type D3DragEvent, drag, select } from "d3";
import { Controllers } from "@/controllers";
import { Icons } from "@/model/icons";
import type { Marker, MarkerAppearance } from "@/model/story/markers-generator";
import { Markers } from "@/model/story/markers-generator";
import { Tags } from "@/model/tags";
import { MarkerIcons } from "@/renderers/layers/icons/marker-icons";
import { Layers } from "@/renderers/layers/layers";
import { Dialog } from "@/ui/dialog/dialog";
import { noteButton, refreshEditors } from "@/ui/dialog/dialog-helpers";
import { stopMapPlacement } from "@/ui/map/map-placement";
import { getMapPoint, getMapTarget } from "@/ui/map/map-pointer";
import { toast } from "@/ui/toasts";
import { sentences, t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { minmax } from "@/utils/number-utils";
import { errorText } from "@/utils/string-utils";

let selectedMarker: Marker;

function open(markerI?: number, target?: Element): void {
  if (options.app.mode) return;
  Dialog.closeAll(".stable");

  const marker = getMarker(markerI ?? getMarkerId(target));
  if (!marker) return;
  selectedMarker = marker;
  MarkerIcons.setEdited(marker);
  Layers.findElement(`marker${marker.i}`)?.classList.add("draggable");

  select<SVGElement, unknown>("#viewbox").call(
    drag<SVGElement, unknown>()
      .filter(event => !event.ctrlKey && !event.button && getMarkerId(getMapTarget(event)) === selectedMarker.i) // or it pans the map
      .on("start", dragMarker)
  );

  if (findEl("notesEditor")) {
    void Controllers.NotesEditor.open({ type: "marker", id: selectedMarker.i });
  }

  renderDialog();
  ensureEl("markerEditor").dataset.entity = `marker:${selectedMarker.i}`;
  updateInputs();

  Dialog.open("markerEditor", {
    title: t("Edit Marker"),
    position: { my: "left top", at: "left+10 top+10", of: "svg" },
    onClose: closeMarkerEditor
  });
}

function renderDialog(): void {
  Dialog.destroy("markerEditor");

  const html = /* html */ `<div id="markerEditor" class="dialog">
    <style>
      #markerBody div.label { display: inline-block; width: 5.5em; padding: 0.3em 0; }
      #markerBody input:not([type]),
      #markerBody select { width: 10.3em; }
      #markerBody input[type="number"],
      #markerIconSelect { width: 5em; }
      #markerBody input[type="color"] { width: 5em; height: 1.6em; }
    </style>
    <div id="markerBody" style="padding-bottom: 0.3em">
      <div data-tip="${t("Marker name, shown in the notes editor and overviews")}">
        <div class="label">${t("Name")}:</div>
        <input id="markerName" />
      </div>
      <div data-tip="${sentences(t("Marker type"), t("Style changes will apply to all markers of the same type"), t("Leave blank if the marker is unique"))}">
        <div class="label">${t("Type")}:</div>
        <input id="markerType" />
      </div>
      <div data-tip="${t("Marker tags (comma-separated)")}">
        <div class="label">${t("Tags")}:</div>
        <input
          id="markerTags"
          placeholder="${t("Tags")}"
          autocorrect="off"
          spellcheck="false"
        />
      </div>
      <div data-tip="${t("Marker icon")}" style="display: flex; align-items: center">
        <div class="label">${t("Icon")}:</div>
        <div id="markerIcon" style="font-size: 1.5em; width: 3.7em; display: flex"></div>
        <button id="markerIconSelect">${t("Select")}</button>
      </div>
      <div data-tip="${t("Marker marker element and icon sizes in pixels")}">
        <div class="label">${t("Size")}:</div>
        <input data-tip="${t("Marker element size in pixels")}" id="markerSize" type="number" min="1" max="500" />
        <input data-tip="${t("Marker icon sizes in pixels")}" id="markerIconSize" type="number" min="1" max="50" step="0.1" />
      </div>
      <div data-tip="${t("Marker icon shift (by X and by Y axis), percent. Set to 50 to position icon in center")}">
        <div class="label">${t("Icon shift")}:</div>
        <input id="markerIconShiftX" type="number" min="0" max="100" step="1" />
        <input id="markerIconShiftY" type="number" min="0" max="100" step="1" />
      </div>
      <div data-tip="${t("Marker pin shape")}">
        <div class="label">${t("Pin shape")}:</div>
        <select id="markerPin">
          <option value="bubble">${t("Bubble")}</option>
          <option value="pin">${t("Pin")}</option>
          <option value="square">${t("Square")}</option>
          <option value="squarish">${t("Squarish")}</option>
          <option value="diamond">${t("Diamond")}</option>
          <option value="hex">${t("Hex")}</option>
          <option value="hexy">${t("Hexy")}</option>
          <option value="shieldy">${t("Shieldy")}</option>
          <option value="shield">${t("Shield")}</option>
          <option value="pentagon">${t("Pentagon")}</option>
          <option value="heptagon">${t("Heptagon")}</option>
          <option value="circle">${t("Circle")}</option>
          <option value="no">${t("No")}</option>
        </select>
      </div>
      <div data-tip="${t("Pin fill and stroke colors")}">
        <div class="label">${t("Pin colors")}:</div>
        <input id="markerFill" type="color" />
        <input id="markerStroke" type="color" />
      </div>
      <div data-tip="${t("Icon fill and stroke colors: they paint the parts the icon leaves uncolored. Emoji keep their own colors")}">
        <div class="label">${t("Icon colors")}:</div>
        <input id="markerIconFill" type="color" />
        <input id="markerIconStroke" type="color" />
        <i id="markerIconPaintReset" data-tip="${t("Reset to default")}" class="icon-ccw pointer"></i>
      </div>
    </div>
    <div id="markerBottom">
      ${noteButton("markerNotes", t("Edit free text notes (legend)"))}
      <button id="markerRadius" data-tip="${t("Show markers within a radius of this one")}" class="icon-dot-circled"></button>
      <button id="markerLock" class="icon-lock-open" data-lock-tip></button>
      <button id="markerAdd" data-tip="${t("Add additional marker of that type")}" class="icon-plus"></button>
      <button id="markerRemove" data-tip="${t("Remove")}" data-shortcut="Delete" class="icon-trash fastDelete"></button>
    </div>
  </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);

  // add listeners — dropped together with the dialog HTML on close
  ensureEl("markerName").addEventListener("change", changeMarkerName);
  ensureEl("markerType").addEventListener("change", changeMarkerType);
  ensureEl("markerTags").addEventListener("change", changeMarkerTags);
  ensureEl("markerIconSelect").addEventListener("click", changeMarkerIcon);
  ensureEl("markerIconSize").addEventListener("input", changeIconSize);
  ensureEl("markerIconShiftX").addEventListener("input", changeIconShiftX);
  ensureEl("markerIconShiftY").addEventListener("input", changeIconShiftY);
  ensureEl("markerSize").addEventListener("input", changeMarkerSize);
  ensureEl("markerPin").addEventListener("change", changeMarkerPin);
  ensureEl("markerFill").addEventListener("input", changePinFill);
  ensureEl("markerStroke").addEventListener("input", changePinStroke);
  ensureEl("markerIconFill").addEventListener("input", changeIconFill);
  ensureEl("markerIconStroke").addEventListener("input", changeIconStroke);
  ensureEl("markerIconPaintReset").addEventListener("click", resetIconPaint);
  ensureEl("markerNotes").addEventListener("click", editMarkerLegend);
  ensureEl("markerRadius").addEventListener("click", openMarkersInRadius);
  ensureEl("markerLock").addEventListener("click", toggleMarkerLock);
  ensureEl("markerAdd").addEventListener("click", toggleAddMarker);
  ensureEl("markerRemove").addEventListener("click", confirmMarkerDeletion);
}

const getMarker = (id?: number): Marker | undefined => pack.markers.find(({ i }) => i === id);

function getMarkerId(target?: Element | null): number | undefined {
  const element = target?.closest("[data-layer=markers] > svg");
  return element ? Number(element.id.slice(6)) : undefined;
}

function getSameTypeMarkers(): Marker[] {
  const currentType = selectedMarker.type;
  if (!currentType) return [selectedMarker];
  return pack.markers.filter(({ type }) => type === currentType);
}

function dragMarker(event: D3DragEvent<SVGElement, unknown, unknown>): void {
  const { i, x: markerX, y: markerY } = selectedMarker;
  const [startX, startY] = getMapPoint(event);
  const { width, height } = options.map.graph;

  event.on("drag", (dragEvent: D3DragEvent<SVGElement, unknown, unknown>) => {
    const [x, y] = getMapPoint(dragEvent);
    Markers.move(i, minmax(markerX + x - startX, 0, width), minmax(markerY + y - startY, 0, height));
    MarkerIcons.redraw();
  });
}

function updateInputs(): void {
  const marker = selectedMarker;
  updateIconPaint();

  ensureEl<HTMLInputElement>("markerName").value = marker.name || "";
  ensureEl<HTMLInputElement>("markerType").value = marker.type || "";
  ensureEl<HTMLInputElement>("markerTags").value = Tags.format(marker.tags);
  ensureEl<HTMLInputElement>("markerIconSize").value = String(marker.px || 12);
  ensureEl<HTMLInputElement>("markerIconShiftX").value = String(marker.dx || 50);
  ensureEl<HTMLInputElement>("markerIconShiftY").value = String(marker.dy || 50);
  ensureEl<HTMLInputElement>("markerSize").value = String(marker.size || 30);
  ensureEl<HTMLSelectElement>("markerPin").value = marker.pin || "bubble";
  ensureEl<HTMLInputElement>("markerFill").value = marker.fill || "#ffffff";
  ensureEl<HTMLInputElement>("markerStroke").value = marker.stroke || "#000000";

  ensureEl("markerLock").className = marker.lock ? "icon-lock" : "icon-lock-open";
}

/** the icon preview and its colors: the marker's own, else the icon's default paint */
function updateIconPaint(): void {
  const { icon, iconFill, iconStroke } = selectedMarker;
  const paint = Icons.paint(icon);
  const color = (value: string | undefined) => (value && /^#[\da-f]{6}$/i.test(value) ? value : "#000000");
  ensureEl("markerIcon").innerHTML = Icons.html(icon, { fill: iconFill, stroke: iconStroke });
  ensureEl<HTMLInputElement>("markerIconFill").value = color(iconFill ?? paint.fill);
  ensureEl<HTMLInputElement>("markerIconStroke").value = color(iconStroke ?? paint.stroke);
  ensureEl("markerIconPaintReset").style.visibility = iconFill || iconStroke ? "visible" : "hidden";
}

function changeMarkerName(this: HTMLInputElement): void {
  if (this.value.trim()) Markers.rename(selectedMarker.i, this.value);
  if (findEl("notesEditor")) void Controllers.NotesEditor.open({ type: "marker", id: selectedMarker.i });
}

function changeMarkerType(this: HTMLInputElement): void {
  if (this.value.trim()) Markers.setType(selectedMarker.i, this.value);
}

function changeMarkerTags(this: HTMLInputElement): void {
  Tags.set(selectedMarker, this.value);
  this.value = Tags.format(selectedMarker.tags);
}

function changeMarkerIcon(): void {
  Controllers.IconPicker.open({
    current: selectedMarker.icon,
    live: true,
    onPick: icon => {
      for (const marker of getSameTypeMarkers()) marker.icon = icon;
      updateIconPaint();
      MarkerIcons.redraw();
    }
  });
}

function changeIconSize(this: HTMLInputElement): void {
  setSameTypeAppearance({ px: +this.value });
}

function changeIconShiftX(this: HTMLInputElement): void {
  setSameTypeAppearance({ dx: +this.value });
}

function changeIconShiftY(this: HTMLInputElement): void {
  setSameTypeAppearance({ dy: +this.value });
}

function changeMarkerSize(this: HTMLInputElement): void {
  setSameTypeAppearance({ size: +this.value });
}

function changeMarkerPin(this: HTMLSelectElement): void {
  setSameTypeAppearance({ pin: this.value });
}

function changePinFill(this: HTMLInputElement): void {
  setSameTypeAppearance({ fill: this.value });
}

function changePinStroke(this: HTMLInputElement): void {
  setSameTypeAppearance({ stroke: this.value });
}

function changeIconFill(this: HTMLInputElement): void {
  setSameTypeAppearance({ iconFill: this.value });
  updateIconPaint();
}

function changeIconStroke(this: HTMLInputElement): void {
  setSameTypeAppearance({ iconStroke: this.value });
  updateIconPaint();
}

function resetIconPaint(): void {
  setSameTypeAppearance({ iconFill: null, iconStroke: null });
  updateIconPaint();
}

/** Markers of one type share their look, as the editor shows it */
function setSameTypeAppearance(appearance: MarkerAppearance): void {
  try {
    for (const marker of getSameTypeMarkers()) Markers.setAppearance(marker.i, appearance);
  } catch (error) {
    toast(errorText(error), "error");
  }
  MarkerIcons.redraw();
}

function editMarkerLegend(): void {
  void Controllers.NotesEditor.open({ type: "marker", id: selectedMarker.i });
}

function openMarkersInRadius(): void {
  void Controllers.MarkersInRadius.open(selectedMarker);
}

function toggleMarkerLock(): void {
  Markers.setLocked(selectedMarker.i, !selectedMarker.lock);
  const markerLock = ensureEl("markerLock");
  markerLock.classList.toggle("icon-lock-open");
  markerLock.classList.toggle("icon-lock");
}

function toggleAddMarker(): void {
  void Controllers.MarkerCreator.toggle(selectedMarker);
}

function confirmMarkerDeletion(): void {
  Dialog.confirm({
    title: t("Remove"),
    message: sentences(t("Are you sure you want to remove this marker?"), t("This action cannot be reverted")),
    confirm: t("Remove"),
    onConfirm: deleteMarker
  });
}

function deleteMarker(): void {
  Markers.remove(selectedMarker.i);
  MarkerIcons.redraw();
  Dialog.close("markerEditor");
  refreshEditors();
}

function closeMarkerEditor(): void {
  select("#viewbox").on(".drag", null);
  findEl<Element>(`marker${selectedMarker.i}`)?.classList.remove("draggable");
  MarkerIcons.setEdited(null);
  if (ensureEl("addMarker").classList.contains("pressed")) stopMapPlacement();
  Dialog.destroy("markerEditor");
  selectedMarker = null!;
}

export const MarkersEditor = { open };
