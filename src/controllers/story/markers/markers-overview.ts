import { Controllers } from "@/controllers";
import { Icons } from "@/model/icons";
import type { Marker } from "@/model/story/markers-generator";
import { Markers } from "@/model/story/markers-generator";
import { Tags } from "@/model/tags";
import { setMarkersFilter } from "@/renderers/draw-markers";
import { Layers } from "@/renderers/layers";
import { Csv } from "@/services/io/csv";
import { Dialog } from "@/ui/dialog/dialog";

import { bindColumnSorting, sortDataByColumns } from "@/ui/dialog/sorting";
import { dialogState } from "@/ui/dialog/state";
import {
  type EditorColumn,
  initColumnVisibility,
  initEditorTable,
  renderEditorHeader,
  renderEditorPagination,
  type TableView
} from "@/ui/dialog/table";
import { highlightArea, highlightElement } from "@/ui/map/highlight";
import { applyDefaultViewboxEvents } from "@/ui/map/viewbox-events";
import { zoomTo } from "@/ui/map/zoom";
import { StatusLine } from "@/ui/status-line";
import { getLatitude, getLongitude } from "@/utils/common-utils";
import { sentences, t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { escapeHtml } from "@/utils/string-utils";

const dialogId = "markersOverview" as const;
const CSV_COLUMNS = [
  "Id",
  "Type",
  "Icon",
  "Name",
  "Note",
  "State",
  "Culture",
  "X",
  "Y",
  "Latitude",
  "Longitude",
  "Tags"
];
const position = { my: "right top", at: "right-10 top+10", of: "svg" };
let filterState: { search: string; state: string; culture: string; type: string };

const columns: EditorColumn<Marker>[] = [
  {
    key: "name",
    label: t("Marker"),
    width: "18em",
    permanent: true,
    sortBy: marker => marker.name || "",
    sortType: "alpha"
  },
  { key: "type", label: t("Type"), width: "10em", sortBy: marker => marker.type || "", sortType: "alpha" },
  {
    key: "tags",
    label: t("Tags"),
    width: "10em",
    hidden: true,
    sortBy: marker => Tags.format(marker.tags),
    sortType: "alpha"
  },
  { key: "pin", label: t("Pin"), width: "1.4em" },
  { key: "lock", label: t("Lock"), width: "1.4em" },
  { key: "edit", width: "1.4em" },
  { key: "locate", width: "1.4em" },
  { key: "remove", width: "1.4em", permanent: true }
];
const markersTable = initEditorTable<Marker>({ dialogId, getData: getFilteredMarkers, onUpdate: renderMarkersPage });

function open(): void {
  if (options.app.mode) return;
  filterState = dialogState.get(dialogId, "filters", () => ({ search: "", state: "", culture: "", type: "" }));
  Dialog.closeAll(`#${dialogId}, .stable`);
  Layers.show("markers");

  renderDialog();
  markersTable.reset();

  Dialog.open(dialogId, {
    title: t("Markers Overview"),
    onClose: closeMarkersOverview,
    position,
    onRefresh: markersTable.refresh
  });
}

function renderDialog(): void {
  Dialog.destroy(dialogId);

  const html = /* html */ `
    <div id="${dialogId}" class="dialog stable editorDialog">
      <style>
        #${dialogId} #markerTypeSelectorWrapper { position: relative }
        #${dialogId} #markerTypeSelectMenu { display: none }
        #${dialogId} #markerTypeSelectMenu.visible {
          display: block;
          position: absolute;
          height: 250px;
          width: 170px;
          overflow-y: scroll;
          bottom: 100%;
          left: 0;
          background: white;
        }
        #${dialogId} #markerTypeSelectMenu > button { display: block; width: 100%; border: 1px solid #ddd; margin-bottom: 1px }
        #${dialogId} #markerTypeSelectMenu > button:hover { background: #ccc }
      </style>
      ${renderEditorHeader({ dialogId, columns })}
      <div id="markersBody" class="table"></div>
      <div id="markersFilters" style="width: 100%; display:flex; gap:.2em; padding:0.5em 0; flex-direction:column; font-size:smaller">
        <select id="markersFilterState" data-tip="${t("Show only markers located in the selected state")}"></select>
        <select id="markersFilterCulture" data-tip="${t("Show only markers located in the selected culture")}"></select>
        <select id="markersFilterType" data-tip="${t("Show only markers of the selected type")}"></select>
        <label for="markersSearch" data-tip="${t("Filter by name, type, or tag")}">${t("Search")}: <input id="markersSearch" type="search" /></label>
      </div>
      <div id="markersFooter" class="totalLine">
        <div data-tip="${t("Markers number")}">
          ${t("Markers")}: ${t("{{- shown}} of {{- total}}", { shown: `<span id="markersFooterNumber">0</span>`, total: `<span id="markersFooterTotal">0</span>` })}
        </div>
      </div>
      <div id="markersBottom">
        <button id="markersOverviewRefresh" data-tip="${t("Refresh")}" class="icon-cw"></button>
        <button id="markersRegenerate" data-tip="${t("Regenerate unlocked markers")}" class="icon-shuffle"></button>
        <span id="markerTypeSelectorWrapper">
          <button id="markerTypeSelector" data-tip="${t("Select marker type for newly added markers.")}" style="font-size: 0.7em">❓</button>
          <div id="markerTypeSelectMenu"></div>
        </span>
        <button
          id="markersAddFromOverview"
          data-tip="${sentences(t("Add"), t("Hold Shift to add multiple"))}"
          class="icon-plus"
        ></button>
        <button id="markersGenerationConfig" data-tip="${t("Config markers generation options")}" class="icon-cog"></button>
        <button id="markersRemoveAll" data-tip="${t("Remove all unlocked markers")}" class="icon-trash"></button>
        <button id="markersExport" data-tip="${t("Save data as a CSV file")}" class="icon-download"></button>
        <button id="markersImport" data-tip="${t("Upload data from a CSV file")}" class="icon-upload"></button>
      </div>
  </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);
  ensureEl(`${dialogId}Header`).querySelector<HTMLElement>('[data-col="pin"]')!.innerHTML =
    `<span id="markersInverPin" style="color:#6e5e66" data-tip="${t("Click to invert pin state for all markers")}" class="icon-pin pointer"></span>`;
  ensureEl(`${dialogId}Header`).querySelector<HTMLElement>('[data-col="lock"]')!.innerHTML =
    `<span id="markersInverLock" style="color:#6e5e66" data-tip="${t("Click to invert lock state for all markers")}" class="icon-lock pointer"></span>`;
  bindColumnSorting(dialogId, markersTable.reset);
  initColumnVisibility({
    dialogId,
    columns,
    onUpdate: () => Dialog.update(dialogId, { position })
  });

  ensureEl("markersBody").addEventListener("click", handleLineClick);
  ensureEl("markersInverPin").addEventListener("click", invertPin);
  ensureEl("markersInverLock").addEventListener("click", invertLock);
  ensureEl("markersOverviewRefresh").addEventListener("click", markersTable.refresh);
  ensureEl("markersRegenerate").addEventListener("click", regenerateMarkers);
  ensureEl("markerTypeSelector").addEventListener("click", toggleMarkerTypeMenu);
  ensureEl("markersAddFromOverview").addEventListener("click", () => void Controllers.MarkerCreator.toggle());
  ensureEl("markersGenerationConfig").addEventListener("click", () => void Controllers.MarkersSettings.open());
  ensureEl("markersRemoveAll").addEventListener("click", triggerRemoveAll);
  ensureEl("markersExport").addEventListener("click", exportMarkers);
  ensureEl("markersImport").addEventListener("click", () => Csv.pick(uploadMarkersCsv));
  ensureEl("markersSearch").addEventListener("input", onFilterChange);
  ensureEl("markersFilterState").addEventListener("change", onFilterChange);
  ensureEl("markersFilterCulture").addEventListener("change", onFilterChange);
  ensureEl("markersFilterType").addEventListener("change", onFilterChange);

  populateMarkerTypeMenu();
  populateFilters();
}

// fill a <select> with a leading placeholder option, restoring `selected` when that option still exists
function fillSelect(
  select: HTMLSelectElement,
  placeholder: string,
  options: { value: string; label: string }[],
  selected = ""
): string {
  select.innerHTML = "";
  select.add(new Option(placeholder, ""));
  for (const { value, label } of options) select.add(new Option(label, value));
  const restored = selected && options.some(option => option.value === selected) ? selected : "";
  select.value = restored;
  return restored;
}

// populate the state / culture / type filter dropdowns from current pack data
function populateFilters(): void {
  const states = pack.states
    .filter(state => !state.removed)
    .map(state => ({ value: String(state.i), label: state.fullName || state.name }));
  filterState.state = fillSelect(
    ensureEl<HTMLSelectElement>("markersFilterState"),
    t("All states"),
    states,
    filterState.state
  );

  const cultures = pack.cultures
    .filter(culture => !culture.removed)
    .map(culture => ({ value: String(culture.i), label: culture.name }));
  filterState.culture = fillSelect(
    ensureEl<HTMLSelectElement>("markersFilterCulture"),
    t("All cultures"),
    cultures,
    filterState.culture
  );

  const types = [...new Set(pack.markers.map(marker => marker.type))]
    .sort()
    .map(type => ({ value: type, label: type }));
  filterState.type = fillSelect(
    ensureEl<HTMLSelectElement>("markersFilterType"),
    t("All types"),
    types,
    filterState.type
  );

  ensureEl<HTMLInputElement>("markersSearch").value = filterState.search;
  dialogState.set(dialogId, "filters", filterState);
}

function closeMarkersOverview(): void {
  findEl("addMarker")?.classList.remove("pressed");
  findEl("markerAdd")?.classList.remove("pressed");
  applyDefaultViewboxEvents();
  StatusLine.unpin("placement");

  Dialog.destroy(dialogId);
}

function regenerateMarkers(): void {
  Markers.regenerate();
  Layers.draw("markers");
  populateFilters();
  markersTable.refresh();
}

function populateMarkerTypeMenu(): void {
  const menu = ensureEl("markerTypeSelectMenu");
  menu.innerHTML = "";

  const types = [{ type: "empty", icon: Icons.glyph("❓") }, ...Markers.getConfig()];
  types.forEach(({ icon, type }) => {
    const option = document.createElement("button");
    option.innerHTML = `${iconHtml(icon)} ${type}`;
    menu.appendChild(option);

    option.addEventListener("click", () => {
      ensureEl("markerTypeSelector").innerHTML = iconHtml(icon);
      ensureEl<HTMLInputElement>("addedMarkerType").value = type;
      changeMarkerType();
      toggleMarkerTypeMenu();
    });
  });
}

function iconHtml(icon: string): string {
  return `<span style="display: inline-flex; font-size: 1.2em; vertical-align: middle">${Icons.html(icon)}</span>`;
}

function handleLineClick(ev: MouseEvent): void {
  const el = ev.target as HTMLElement;
  const i = +el.closest<HTMLElement>(".states")!.dataset.id!;

  if (el.classList.contains("icon-pencil")) return void openEditor(i);
  if (el.classList.contains("icon-target")) return void highlightMarker(i);
  if (el.classList.contains("icon-pin")) return void pinMarker(el, i);
  if (el.classList.contains("locks")) return void toggleLockStatus(el, i);
  if (el.classList.contains("icon-trash-empty")) return void triggerRemove(i);
}

function getFilteredMarkers(): Marker[] {
  let markers: Marker[] = [...pack.markers];

  const searchText = filterState.search.toLowerCase().trim();
  if (searchText) {
    markers = markers.filter(marker => Tags.matches(searchText, marker.name, marker.tags, [marker.type]));
  }

  if (filterState.state !== "") {
    const stateId = +filterState.state;
    markers = markers.filter(marker => pack.cells.state[marker.cell] === stateId);
  }

  if (filterState.culture !== "") {
    const cultureId = +filterState.culture;
    markers = markers.filter(marker => pack.cells.culture[marker.cell] === cultureId);
  }

  if (filterState.type !== "") {
    markers = markers.filter(marker => marker.type === filterState.type);
  }

  const anyFilterActive =
    Boolean(searchText) || filterState.state !== "" || filterState.culture !== "" || filterState.type !== "";
  syncMapToFilter(markers, anyFilterActive);

  return sortDataByColumns(dialogId, markers, columns);
}

function onFilterChange(): void {
  filterState.search = ensureEl<HTMLInputElement>("markersSearch").value;
  filterState.state = ensureEl<HTMLSelectElement>("markersFilterState").value;
  filterState.culture = ensureEl<HTMLSelectElement>("markersFilterCulture").value;
  filterState.type = ensureEl<HTMLSelectElement>("markersFilterType").value;
  dialogState.set(dialogId, "filters", filterState);
  markersTable.reset();
}

function renderMarkersPage(view: TableView<Marker>): void {
  const lines = view.rows
    .map(({ i, type, icon, iconFill, iconStroke, name, pinned, lock, tags }) => {
      return /* html */ `
        <div class="states" data-id=${i} data-name="${escapeHtml(name || "")}" data-type="${type}">
          <div data-col="name" data-tip="${t("Marker name")}">${escapeHtml(name || "")}</div>
          <div data-col="type">
            <span data-tip="${t("Marker icon")}" style="display: inline-flex; width: 1.2em">${Icons.html(icon, { fill: iconFill, stroke: iconStroke })}</span>
            <span data-tip="${t("Marker type")}">${type}</span>
          </div>
          <div data-col="tags">
            <input
              data-tip="${t("Tags (comma-separated)")}"
              class="markerTags"
              value="${Tags.format(tags)}"
              placeholder="${t("Tags")}"
              autocorrect="off"
              spellcheck="false"
            />
          </div>
          <span data-col="pin" data-tip="${t("Pin marker (display only pinned markers)")}" class="icon-pin ${
            pinned ? "" : "inactive"
          } pointer"></span>
          <span data-col="lock" class="locks pointer ${
            lock ? "icon-lock" : "icon-lock-open inactive"
          }" data-lock-tip></span>
          <span data-col="edit" data-tip="${t("Edit Marker")}" class="icon-pencil"></span>
          <span data-col="locate" data-tip="${t("Locate on map")}" class="icon-target"></span>
          <span data-col="remove" data-tip="${t("Remove")}" class="icon-trash-empty"></span>
        </div>`;
    })
    .join("");

  const body = ensureEl("markersBody");
  body.innerHTML = lines;
  body.querySelectorAll("input.markerTags").forEach(el => void el.addEventListener("change", markerChangeTags));
  ensureEl("markersFooterNumber").textContent = String(view.all.length);
  ensureEl("markersFooterTotal").textContent = String(pack.markers.length);
  renderEditorPagination(ensureEl("markersFooter"), view, markersTable.goto);
  Dialog.update(dialogId, { position });
}

function markerChangeTags(this: HTMLInputElement): void {
  const line = this.closest(".states") as HTMLElement;
  const markerId = Number(line.dataset.id);
  const marker = pack.markers.find(m => m.i === markerId);
  if (!marker) return;

  Tags.set(marker, this.value);
  this.value = Tags.format(marker.tags);
  if (filterState.search) markersTable.refresh();
}

// last filter set pushed to the renderer, so we only redraw the map when the visible set actually changes
let lastFilterSignature = "";

// mirror the overview filter onto the map: render only matching markers, or all markers when no filter is active
function syncMapToFilter(filteredMarkers: Marker[], anyFilterActive: boolean): void {
  const ids = anyFilterActive ? filteredMarkers.map(marker => marker.i) : null;
  const signature = ids ? ids.join(",") : "";
  if (signature === lastFilterSignature) return;
  lastFilterSignature = signature;

  setMarkersFilter(ids);
  Layers.draw("markers");
}

function invertPin(): void {
  for (const marker of pack.markers) Markers.setPinned(marker.i, !marker.pinned);
  Layers.draw("markers");
  markersTable.refresh();
}

function invertLock(): void {
  for (const marker of pack.markers) Markers.setLocked(marker.i, !marker.lock);
  markersTable.refresh();
}

function openEditor(i: number): void {
  const marker = pack.markers.find(marker => marker.i === i);
  if (!marker) return;

  const { x, y } = marker;
  zoomTo(x, y, 8, 2000);
  void Controllers.MarkersEditor.open(i);
}

function highlightMarker(i: number): void {
  const marker = pack.markers.find(marker => marker.i === i);
  if (!marker) return;

  const { x, y } = marker;
  zoomTo(x, y, 8, 2000);
  const el = findEl(`marker${i}`);
  if (el) highlightElement(el);
  else highlightArea({ x: x - 15, y: y - 15, width: 30, height: 30 });
}

function pinMarker(el: HTMLElement, i: number): void {
  const marker = pack.markers.find(marker => marker.i === i);
  if (!marker) return;

  Markers.setPinned(i, !marker.pinned);
  el.classList.toggle("inactive");
  Layers.draw("markers");
}

function toggleLockStatus(el: HTMLElement, i: number): void {
  const marker = pack.markers.find(marker => marker.i === i);
  if (!marker) return;

  Markers.setLocked(i, !marker.lock);
  el.className = marker.lock ? "locks pointer icon-lock" : "locks pointer icon-lock-open inactive";
}

function triggerRemove(i: number): void {
  Dialog.confirm({
    title: t("Remove"),
    message: sentences(t("Are you sure you want to remove this marker?"), t("This action cannot be reverted")),
    confirm: t("Remove"),
    onConfirm: () => removeMarker(i)
  });
}

function toggleMarkerTypeMenu(): void {
  ensureEl("markerTypeSelectMenu").classList.toggle("visible");
}

function toggleAddMarker(): void {
  void Controllers.MarkerCreator.toggle();
}

function changeMarkerType(): void {
  if (!ensureEl("markersAddFromOverview").classList.contains("pressed")) toggleAddMarker();
}

function removeMarker(i: number): void {
  pack.markers = pack.markers.filter(marker => marker.i !== i);
  findEl(`marker${i}`)?.remove();
  markersTable.refresh();
}

function triggerRemoveAll(): void {
  Dialog.confirm({
    title: t("Remove all markers"),
    message: sentences(
      t("Are you sure you want to remove all non-locked markers?"),
      t("This action cannot be reverted")
    ),
    confirm: t("Remove all"),
    onConfirm: removeAllMarkers
  });
}

function removeAllMarkers(): void {
  pack.markers = pack.markers.filter(({ i, lock }) => {
    if (lock) return true;

    findEl(`marker${i}`)?.remove();
    return false;
  });

  markersTable.refresh();
}

function exportMarkers(): void {
  const { coordinates } = options.map.geography;
  const rows = pack.markers.map(marker => {
    const { i, type, icon, x, y, cell } = marker;
    const state = pack.states[pack.cells.state[cell]];
    const culture = pack.cultures[pack.cells.culture[cell]];
    return [
      i,
      type,
      Icons.glyphText(icon) ?? icon,
      marker.name,
      marker.note,
      state ? state.fullName || state.name : "",
      culture?.name,
      x,
      y,
      getLatitude(y, coordinates, options.map.graph.height, 2),
      getLongitude(x, coordinates, options.map.graph.width, 2),
      Tags.format(marker.tags)
    ];
  });
  Csv.download("Markers", CSV_COLUMNS, rows);
}

/** Update existing markers from a CSV in the export format; notes are uploaded in the Notes editor */
async function uploadMarkersCsv(text: string): Promise<void> {
  const find = (id: number) => pack.markers.find(marker => marker.i === id);
  const updated = await Controllers.CsvUpload.update(
    text,
    CSV_COLUMNS,
    { find, text: ["Type", "Name", "Tags"] },
    (id, row) => {
      const marker = find(id)!;
      row.apply("Name", name => Markers.rename(marker.i, name), marker.name);
      row.apply("Type", type => Markers.setType(marker.i, type), marker.type);
      row.assign("Tags", tags => Tags.set(marker, tags), Tags.format(marker.tags));
    }
  );
  if (!updated) return;

  Layers.draw("markers");
  markersTable.refresh();
}

export const MarkersOverview = { open, exportCsv: exportMarkers };
