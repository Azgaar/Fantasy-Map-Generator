import { interpolateString, select } from "d3";
import { Controllers } from "@/controllers";
import { isRelation, RELATIONS } from "@/data/diplomacy";
import { Pack } from "@/model/graph/pack-generator";
import type { State } from "@/model/political/states-generator";
import { States } from "@/model/political/states-generator";
import { EmblemRenderer } from "@/renderers/emblems/renderer";
import { Layers } from "@/renderers/layers";
import { removeRelationsMark, showRelations } from "@/renderers/overlays/diplomacy";
import { Csv } from "@/services/io/csv";
import { Dialog } from "@/ui/dialog/dialog";
import { refreshEditors } from "@/ui/dialog/dialog-helpers";
import { applyLineHighlighting } from "@/ui/dialog/highlighting";
import { bindColumnSorting, sortDataByColumns } from "@/ui/dialog/sorting";
import {
  type EditorColumn,
  initColumnVisibility,
  initEditorTable,
  renderEditorHeader,
  renderEditorPagination,
  type TableView
} from "@/ui/dialog/table";
import { checkbox } from "@/ui/elements/checkbox";
import { getMapPoint } from "@/ui/map/map-pointer";
import { applyDefaultViewboxEvents } from "@/ui/map/viewbox-events";
import { StatusLine } from "@/ui/status-line";
import { toast } from "@/ui/toasts";
import { t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";

const dialogId = "diplomacyOverview" as const;
const settingsDialogId = "diplomacySettingsDialog" as const;
const position = { my: "right top", at: "right-10 top+10", of: "svg" };

let stickyLabels = true;
let abbreviationsOnly = false;

const columns: EditorColumn<State>[] = [
  {
    key: "name",
    label: t("State"),
    width: "15em",
    permanent: true,
    sortBy: state => state.fullName || state.name,
    sortType: "alpha"
  },
  {
    key: "relations",
    label: t("Relations"),
    width: "7.5em",
    permanent: true,
    sortBy: state => state.diplomacy?.[selectedDiplomacyId] ?? "",
    sortType: "alpha"
  },
  { key: "actions", width: "1.4em", permanent: true }
];

const diplomacyTable = initEditorTable<State>({
  dialogId,
  getData: () =>
    sortDataByColumns(
      dialogId,
      pack.states.filter(state => state.i && !state.removed && state.i !== selectedDiplomacyId),
      columns
    ),
  onUpdate: renderDiplomacyPage
});

let selectedDiplomacyId = 0;
const isEditing = (): boolean => Boolean(findEl("diplomacyEditor"));

/** Open with the relations of the state, or of the one shown last */
function open(stateId?: number): void {
  if (options.app.mode) return;
  if (stateId) selectedDiplomacyId = stateId;
  if (pack.states.filter(s => s.i && !s.removed).length < 2) {
    toast(t("There should be at least 2 states to edit the diplomacy"), "error");
    return;
  }
  if (!selectedDiplomacyId || !pack.states[selectedDiplomacyId] || pack.states[selectedDiplomacyId].removed) {
    selectedDiplomacyId = pack.states.find(state => state.i && !state.removed)!.i;
  }

  Dialog.closeAll(`#${dialogId}, .stable`);
  Layers.show("states", "borders");
  Layers.hide("provinces", "cultures", "biomes", "religions");

  renderDialog();
  refreshDiplomacyOverview();
  attachMapSelection();

  Dialog.open(dialogId, {
    title: t("Diplomacy Overview"),
    width: "fit-content",
    onClose: closeDiplomacyOverview,
    position,
    onRefresh: refreshDiplomacyOverview
  });
}

function renderDialog(): void {
  Dialog.destroy(dialogId);
  const editorHtml = /* html */ `<div id="${dialogId}" class="dialog stable editorDialog">
      ${renderEditorHeader({ dialogId, columns })}
      <div id="diplomacyBodySection" class="table"></div>
      <div id="diplomacyFooter" class="totalLine"><div>${t("States")}: <span id="diplomacyFooterStates">0</span></div></div>
      <div id="diplomacyBottom" class="editorToolbar">
        <button id="diplomacyOverviewRefresh" data-tip="${t("Refresh")}" class="icon-cw"></button>
        <button
          id="diplomacyEditRelations"
          data-tip="${t("Change relations: click or drag over states on the map")}"
          class="icon-brush"
        ></button>
        <button id="diplomacyRegenerate" data-tip="${t("Regenerate diplomatical relations")}" class="icon-retweet"></button>
        <button id="diplomacyHistory" data-tip="${t("Chronicle")}" class="icon-hourglass-1"></button>
        <button id="diplomacyShowMatrix" data-tip="${t("Show relations matrix")}" class="icon-list-bullet"></button>
        <button id="diplomacySettings" data-tip="${t("Diplomacy settings")}" class="icon-cog"></button>
        <button
          id="diplomacyExport"
          data-tip="${t("Save data as a CSV file")}"
          class="icon-download"
        ></button>
      </div>
  </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", editorHtml);
  bindColumnSorting(dialogId, diplomacyTable.reset);
  applyLineHighlighting(dialogId, ({ cellId }) => pack.cells.state[cellId]);
  initColumnVisibility({
    dialogId,
    columns,
    onUpdate: () => Dialog.update(dialogId, { width: "fit-content", position })
  });

  ensureEl("diplomacyOverviewRefresh").addEventListener("click", refreshDiplomacyOverview);
  ensureEl("diplomacyRegenerate").addEventListener("click", regenerateRelations);
  ensureEl("diplomacyShowMatrix").addEventListener("click", showMatrix);
  ensureEl("diplomacyHistory").addEventListener("click", () => void Controllers.Chronicle.open());
  ensureEl("diplomacyEditRelations").addEventListener("click", editRelations);
  ensureEl("diplomacySettings").addEventListener("click", openSettings);
  ensureEl("diplomacyExport").addEventListener("click", exportCsv);

  ensureEl("diplomacyBodySection").addEventListener("click", ev => {
    const el = ev.target as HTMLElement;
    const line = el.closest<HTMLElement>(".states");
    if (line && !line.classList.contains("Self")) selectState(+line.dataset.id!);
  });
}

function refreshDiplomacyOverview(): void {
  diplomacyTable.reset();
  Layers.show("states");
  showRelations(selectedDiplomacyId);
  if (findEl("diplomacyMatrix")) showMatrix();
}

function attachMapSelection(): void {
  select<SVGElement, unknown>("#viewbox").style("cursor", "crosshair").on("click", selectStateOnMapClick);
}

function editRelations(): void {
  void Controllers.DiplomacyEditor.open(selectedDiplomacyId, {
    onSelect: selectState,
    onClose: () => {
      if (!findEl(dialogId)) return;
      attachMapSelection();
      refreshDiplomacyOverview();
    }
  });
}

// add line for each state
function renderDiplomacyPage(view: TableView<State>): void {
  const body = ensureEl("diplomacyBodySection");
  const states = pack.states;
  const selectedId = selectedDiplomacyId;
  const selectedName = states[selectedId].name;

  EmblemRenderer.trigger(`stateCOA${selectedId}`, states[selectedId].coa);
  let lines = /* html */ `<div class="states Self" data-id=${selectedId} data-tip="${t("List below shows relations to {{state}}", { state: selectedName })}">
    <div data-col="name"><svg class="coaIcon" viewBox="0 0 200 200"><use href="#stateCOA${selectedId}"></use></svg><span>${states[selectedId].fullName}</span></div>
    <div data-col="relations"></div>
  </div>`;

  for (const state of view.rows) {
    const storedRelation = state.diplomacy?.[selectedId] ?? "x";
    const relation = isRelation(storedRelation) ? storedRelation : "Invalid";
    const known = RELATIONS[relation];
    const color = known?.color ?? "#a9a9a9";
    const label = known?.label ?? t("Invalid");
    const tipText = known
      ? known.describe(state.name, selectedName)
      : t("{{subject}} has an invalid relation to {{object}}", { subject: state.name, object: selectedName });
    const tipSelect = t("{{- relation}}. Click to see relations to {{state}}", {
      relation: tipText,
      state: state.name
    });

    const name = state.fullName!.length < 23 ? state.fullName : state.name;
    EmblemRenderer.trigger(`stateCOA${state.i}`, state.coa);

    lines += /* html */ `<div class="states" data-id=${state.i} data-name="${name}" data-relations="${relation}" style="cursor: pointer">
      <div data-col="name" data-tip="${tipSelect}"><svg class="coaIcon" viewBox="0 0 200 200"><use href="#stateCOA${state.i}"></use></svg><span>${name}</span></div>
      <div data-col="relations" data-tip="${tipText}">
        <fill-box fill="${color}" size=".9em"></fill-box>
        ${label}
      </div>
    </div>`;
  }
  body.innerHTML = lines;

  // add listeners
  body.querySelectorAll("div.states").forEach(el => {
    el.addEventListener("mouseenter", stateHighlightOn);
  });
  body.querySelectorAll("div.states").forEach(el => {
    el.addEventListener("mouseleave", stateHighlightOff);
  });

  ensureEl("diplomacyFooterStates").textContent = String(view.all.length + 1);
  renderEditorPagination(ensureEl("diplomacyFooter"), view, diplomacyTable.goto);
  Dialog.update(dialogId, { width: "fit-content", position });
}

function stateHighlightOn(event: Event): void {
  if (!Layers.isOn("states")) return;
  const state = +(event.target as HTMLElement).dataset.id!;
  if (options.app.mode || !state) return;
  const d = select(Layers.get("states").find()).select(`#state${state}`).attr("d");

  const path = select(Layers.get("controls").find())
    .append("path")
    .attr("class", "highlight")
    .attr("d", d)
    .attr("fill", "none")
    .attr("stroke", "red")
    .attr("stroke-width", 1)
    .attr("opacity", 1)
    .attr("filter", "url(#blur1)");

  const l = (path.node() as SVGPathElement).getTotalLength();
  const dur = (l + 5000) / 2;
  const i = interpolateString(`0,${l}`, `${l},${l}`);
  path
    .transition()
    .duration(dur)
    .attrTween("stroke-dasharray", () => t => i(t));
}

function stateHighlightOff(): void {
  select(Layers.get("controls").find())
    .selectAll<SVGElement, unknown>(".highlight")
    .each(function () {
      select(this).transition().duration(1000).attr("opacity", 0).remove();
    });
}

function selectStateOnMapClick(this: SVGElement, event: MouseEvent): void {
  const [x, y] = getMapPoint(event);
  const cell = Pack.findCell(x, y);
  const stateId = cell === undefined ? 0 : pack.cells.state[cell];
  if (pack.states[stateId] && !pack.states[stateId].removed) selectState(stateId);
}

function selectState(stateId: number): void {
  if (!stateId || stateId === selectedDiplomacyId) return;
  selectedDiplomacyId = stateId;
  refreshDiplomacyOverview();
  if (isEditing()) void Controllers.DiplomacyEditor.open(stateId);
}

function regenerateRelations(): void {
  Dialog.confirm({
    title: t("Regenerate relations"),
    message: `${t("Are you sure you want to regenerate relations of all states?")}<br>${t("This action cannot be reverted")}`,
    confirm: t("Regenerate"),
    onConfirm: async () => {
      if (isEditing()) await Controllers.DiplomacyEditor.close();
      States.generateDiplomacy();
      refreshDiplomacyOverview();
      refreshEditors(); // the Chronicle, whose wars and alliances changed
    }
  });
}

function showMatrix(): void {
  renderMatrix();
  refreshMatrixSettings();
  Dialog.open("diplomacyMatrix", {
    title: t("Relations matrix"),
    position: { my: "center", at: "center", of: "svg" },
    onClose: closeDiplomacyMatrix,
    buttons: []
  });
}

function renderMatrixTable(): void {
  const states = pack.states.filter(s => s.i && !s.removed);
  const diplomacyMatrixBody = ensureEl("diplomacyMatrixBody");

  let table = `<table><thead><tr><th data-tip='&#8205;'></th>`;
  table += `${states.map(state => `<th data-tip="${t("Relations to {{state}}", { state: state.fullName })}">${formatMatrixLabel(state.name)}</th>`).join("")}</tr>`;
  table += `<tbody>`;

  states.forEach(state => {
    table += `<tr data-id=${state.i}><th data-tip="${t("Relations of {{state}}", { state: state.fullName })}">${state.name}</th>${states
      .map(objectState => {
        if (state.i === objectState.i) return `<td class="x">x</td>`;
        const relation = state.diplomacy?.[objectState.i] ?? "x";
        if (!isRelation(relation)) {
          return `<td data-tip="${t("Invalid relation")}" class="Unknown">${formatMatrixLabel(t("Invalid"))}</td>`;
        }
        const { describe, label } = RELATIONS[relation];
        return `<td data-tip="${describe(state.fullName!, objectState.fullName!)}" class="${relation}">${formatMatrixLabel(label)}</td>`;
      })
      .join("")}</tr>`;
  });

  table += `</tbody></table>`;
  diplomacyMatrixBody.innerHTML = table;
}

function formatMatrixLabel(label: string): string {
  return abbreviationsOnly ? (Array.from(label)[0] ?? "") : label;
}

function refreshMatrixSettings(): void {
  const matrix = findEl("diplomacyMatrix");
  if (!matrix) return;
  matrix.classList.toggle("stickyLabels", stickyLabels);
  renderMatrixTable();
}

function openSettings(): void {
  Dialog.destroy(settingsDialogId);
  ensureEl("dialogs").insertAdjacentHTML(
    "beforeend",
    `<div id="${settingsDialogId}" class="dialog">
      <div>${checkbox("diplomacyStickyLabels", t("Sticky state labels"), stickyLabels ? "checked" : "", `data-tip="${t("Keep row and column state labels visible while scrolling")}"`)}</div>
      <div>${checkbox("diplomacyAbbreviationsOnly", t("Show abbreviations only"), abbreviationsOnly ? "checked" : "")}</div>
    </div>`
  );
  ensureEl<HTMLInputElement>("diplomacyStickyLabels").addEventListener("change", event => {
    stickyLabels = (event.currentTarget as HTMLInputElement).checked;
    refreshMatrixSettings();
  });
  ensureEl<HTMLInputElement>("diplomacyAbbreviationsOnly").addEventListener("change", event => {
    abbreviationsOnly = (event.currentTarget as HTMLInputElement).checked;
    refreshMatrixSettings();
  });
  Dialog.open(settingsDialogId, {
    title: t("Diplomacy settings"),
    position: { my: "center", at: "center", of: "svg" },
    buttons: [{ label: t("Close"), onClick: () => Dialog.close(settingsDialogId) }]
  });
}

function renderMatrix(): void {
  Dialog.destroy("diplomacyMatrix");
  const matrixHtml = /* html */ `<div id="diplomacyMatrix" class="dialog">
      <style>
        #diplomacyMatrixBody::-webkit-scrollbar { width: 6px; height: 6px; background-color: transparent }
        #diplomacyMatrixBody::-webkit-scrollbar-thumb { background-color: #aaa; border-radius: 6px }
        #diplomacyMatrixBody::-webkit-scrollbar-thumb:hover { background: #666 }
        #diplomacyMatrixBody > table { text-align: center; border-collapse: collapse; font-size: smaller }
        #diplomacyMatrixBody > table th,
        #diplomacyMatrixBody > table td { border: 1px solid var(--dark-solid); height: 2em; padding: 0.2em; position: relative }
        #diplomacyMatrixBody > table th { background-color: #302a2a; color: #ffffff }
        #diplomacyMatrix.stickyLabels #diplomacyMatrixBody > table thead th { position: sticky; top: 0; z-index: 2 }
        #diplomacyMatrix.stickyLabels #diplomacyMatrixBody > table tbody th { position: sticky; left: 0; z-index: 1 }
        #diplomacyMatrix.stickyLabels #diplomacyMatrixBody > table thead th:first-child { left: 0; z-index: 3 }
        #diplomacyMatrixBody > table td:hover { outline: 2px solid var(--dark-solid); outline-offset: -1px; z-index: 1 }
        #diplomacyMatrixBody > table td.Ally { background-color: #73ec73; color: #000000 }
        #diplomacyMatrixBody > table td.Friendly { background-color: #d4f8aa }
        #diplomacyMatrixBody > table td.Neutral { background-color: #d8d9d3 }
        #diplomacyMatrixBody > table td.Suspicion { background-color: #eeafaa }
        #diplomacyMatrixBody > table td.Enemy { background-color: #ffa39c; color: #af0d23 }
        #diplomacyMatrixBody > table td.Unknown { background-color: #c1bfbf }
        #diplomacyMatrixBody > table td.Rival { background-color: #bd845c }
        #diplomacyMatrixBody > table td.Vassal { background-color: #87cefa }
        #diplomacyMatrixBody > table td.Suzerain { background-color: #8f8fe1 }
        #diplomacyMatrixBody > table td.x { background-color: #d4ca94 }
      </style>
      <div id="diplomacyMatrixBody" style="max-height: 80vh; max-width: 85vw; scrollbar-width: thin; overflow: auto"></div>
    </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", matrixHtml);
}

function closeDiplomacyMatrix(): void {
  Dialog.destroy("diplomacyMatrix");
}

function exportCsv(): void {
  const states = pack.states.filter(s => s.i && !s.removed);
  const valid = states.map(s => s.i);

  const rows = states.map(s => [s.name, ...s.diplomacy!.filter((_v, i) => valid.includes(i))]);
  Csv.download("Relations", ["", ...states.map(s => s.name)], rows);
}

function closeDiplomacyOverview(): void {
  if (isEditing()) void Controllers.DiplomacyEditor.close();
  Dialog.destroy(settingsDialogId);
  applyDefaultViewboxEvents();
  StatusLine.unpin("diplomacy");
  const selected = ensureEl("diplomacyBodySection").querySelector("div.Self");
  if (selected) selected.classList.remove("Self");
  select(Layers.get("controls").find()).selectAll(".highlight").remove();
  removeRelationsMark();
  Layers.draw("states");
  Dialog.destroy(dialogId);
}

export const DiplomacyOverview = { open, exportCsv };
