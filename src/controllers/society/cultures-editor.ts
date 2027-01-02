import { type D3DragEvent, drag, easeSinIn, select, transition } from "d3";
import { Controllers } from "@/controllers";
import { offerNamesIn } from "@/controllers/society/named-places";
import { CULTURE_TYPES } from "@/data/culture-types";
import { DEFAULT_DEVELOPMENT } from "@/data/development";
import { CULTURE_TYPE_LABELS, SHIELD_LABELS } from "@/data/id-labels";
import { Pack } from "@/model/graph/pack-generator";
import { Burgs } from "@/model/political/burgs-generator";
import { Emblems } from "@/model/political/emblems-generator";
import { type Culture, Cultures } from "@/model/society/cultures-generator";
import { Development } from "@/model/society/development-generator";
import { NameBases } from "@/model/society/names/name-bases";
import { Names } from "@/model/society/names/names-generator";
import { Toponyms } from "@/model/society/names/toponyms-generator";
import { Tags } from "@/model/tags";
import { getArea, getAreaUnit } from "@/model/units";
import { EmblemRenderer } from "@/renderers/emblems/renderer";
import { Layers } from "@/renderers/layers/layers";
import { LegendBoxes } from "@/renderers/layers/legend/legend-boxes";
import { Csv } from "@/services/io/csv";
import type { Emblem } from "@/types/emblems";
import type { LegendItem } from "@/types/legend";
import { eraLabel } from "@/ui/development-view";
import { Dialog } from "@/ui/dialog/dialog";
import { noteIcon } from "@/ui/dialog/dialog-helpers";
import { applyLineHighlighting } from "@/ui/dialog/highlighting";
import { bindColumnSorting, sortDataByColumns } from "@/ui/dialog/sorting";
import { dialogState } from "@/ui/dialog/state";
import {
  type EditorColumn,
  initColumnVisibility,
  initEditorTable,
  renderEditorHeader,
  renderEditorPagination,
  setModeHiddenColumns,
  type TableView
} from "@/ui/dialog/table";
import { checkbox } from "@/ui/elements/checkbox";
import type { FillBoxElement } from "@/ui/elements/fill-box";
import { highlightElement } from "@/ui/map/highlight";
import { getMapPoint } from "@/ui/map/map-pointer";
import { applyDefaultViewboxEvents } from "@/ui/map/viewbox-events";
import { StatusLine } from "@/ui/status-line";
import { toast } from "@/ui/toasts";
import { groupByValue } from "@/utils/array-utils";
import { debounce } from "@/utils/common-utils";
import { isLand } from "@/utils/height-utils";
import { sentences, t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { rn, si } from "@/utils/number-utils";
import { errorText, parseTransform } from "@/utils/string-utils";

const dialogId = "culturesEditor" as const;

/** The culture's own level to edit, the wildlands' average; heartland and average in the tip */
function renderDevelopmentCell(culture: Culture): string {
  const average = development[culture.i];
  const heartland = Development.ofCulture(culture);
  const tips = [
    t("Heartland: {{level}}, {{era}}", { level: rn(heartland), era: eraLabel(heartland) }),
    average === undefined
      ? ""
      : t("People's average: {{level}}, {{era}}", { level: rn(average), era: eraLabel(average) })
  ];
  if (!culture.i) {
    if (average === undefined) return `<div class="placeholder" data-col="development"></div>`;
    return `<div data-tip="${sentences(...tips)}" data-col="development">${rn(average)}</div>`;
  }
  const tip = sentences(
    t("Development at the culture's center, 1–100"),
    ...tips,
    t("Regenerate development in the Development Editor to apply")
  );
  return `<div data-col="development">
    <input data-tip="${tip}" class="cultureDevelopment" type="number" min="1" max="100" step="1" value="${culture.development ?? DEFAULT_DEVELOPMENT}" />
  </div>`;
}
const LEGEND_NAME = "Cultures"; // the legend box this editor toggles
const position = { my: "right top", at: "right-10 top+10", of: "svg" };
let filterState: { search: string };
let development: (number | undefined)[] = []; // the people's average by culture, as the table was last built
const CSV_COLUMNS = [
  "Id",
  "Name",
  "Ancestry",
  "Color",
  "Cells",
  "Expansionism",
  "Development",
  "Population Factor",
  "Type",
  "Area",
  "Population",
  "Namesbase",
  "Emblems Shape",
  "Origins",
  "Tags"
];

const columns: EditorColumn<Culture>[] = [
  { key: "color", width: "1.2em", permanent: true },
  {
    key: "name",
    label: t("Culture"),
    width: "10em",
    permanent: true,
    sortBy: culture => culture.name || "",
    sortType: "alpha"
  },
  {
    key: "ancestry",
    label: t("Ancestry"),
    width: "7.5em",
    mobileHidden: true,
    sortBy: culture => culture.ancestry || "",
    sortType: "alpha"
  },
  {
    key: "type",
    label: t("Type"),
    width: "7.5em",
    mobileHidden: true,
    sortBy: culture => culture.type || "",
    sortType: "alpha"
  },
  {
    key: "base",
    label: t("Namesbase"),
    width: "9em",
    mobileHidden: true,
    sortBy: culture => NameBases.all.find(({ id }) => id === culture.base)?.name ?? "",
    sortType: "alpha"
  },
  {
    key: "cells",
    label: t("Cells"),
    width: "5em",
    hidden: true,
    sortBy: culture => culture.cells || 0
  },
  {
    key: "expansionism",
    label: t("Expansion"),
    width: "5em",
    hidden: true,
    mobileHidden: true,
    sortBy: culture => culture.expansionism || 0
  },
  {
    key: "area",
    label: t("Area"),
    width: "7em",
    mobileHidden: true,
    sortBy: culture => culture.area || 0
  },
  {
    key: "population",
    label: t("Population"),
    width: "6em",
    defaultSort: "desc",
    sortBy: culture =>
      (culture.rural || 0) * options.map.units.population.scale +
      (culture.urban || 0) * options.map.units.population.scale * options.map.units.population.urbanization.rate
  },
  {
    key: "development",
    label: t("Development"),
    width: "7.5em",
    hidden: true,
    mobileHidden: true,
    tip: t("Development at the culture's center, 1–100; the heartland and the people's average in the tip"),
    sortBy: culture => (culture.i ? (culture.development ?? DEFAULT_DEVELOPMENT) : (development[0] ?? -1))
  },
  {
    key: "popFactor",
    label: t("Pop. Factor"),
    width: "7.5em",
    hidden: true,
    mobileHidden: true,
    tip: t("Population scaling factor"),
    sortBy: culture => (culture.i ? (culture.popFactor ?? 1.0) : 1.0)
  },
  {
    key: "emblems",
    label: t("Emblems"),
    width: "7em",
    hidden: true,
    mobileHidden: true,
    sortBy: culture => culture.shield || "",
    sortType: "alpha"
  },
  {
    key: "tags",
    label: t("Tags"),
    width: "9em",
    hidden: true,
    sortBy: culture => Tags.format(culture.tags),
    sortType: "alpha"
  },
  { key: "note", width: "1.1em" },
  { key: "locate", width: "1.1em" },
  { key: "lock", width: "1.1em" },
  { key: "remove", width: "1.4em", permanent: true }
];

function getFilteredCultures(): Culture[] {
  const searchText = filterState?.search?.toLowerCase().trim();
  const cultures = pack.cultures.filter(c => !c.removed);
  if (!searchText) return cultures;
  return cultures.filter(c => Tags.matches(searchText, c.name, c.tags, [c.ancestry, c.type]));
}

const culturesTable = initEditorTable<Culture>({
  dialogId,
  getData: () => {
    development = Development.getAverages(pack.cells.culture);
    return sortDataByColumns(dialogId, getFilteredCultures(), columns);
  },
  onUpdate: culturesEditorAddLines
});

function open(): void {
  if (options.app.mode) return;
  filterState = dialogState.get(dialogId, "filters", () => ({ search: "" }));
  Dialog.closeAll(`#${dialogId}, .stable`);
  Layers.show("cultures");
  Layers.hide("states", "biomes");
  Layers.hide("religions", "provinces");

  renderDialog();
  culturesCollectStatistics();
  drawCultureCenters();
  culturesTable.reset();

  Dialog.open(dialogId, {
    title: t("Cultures Editor"),
    width: "fit-content",
    onClose: closeCulturesEditor,
    position,
    onRefresh: refreshCulturesEditor
  });
}

function onSearchInput(): void {
  filterState.search = ensureEl<HTMLInputElement>("culturesSearch").value;
  dialogState.set(dialogId, "filters", filterState);
  culturesTable.reset();
}

function renderDialog(): void {
  const hasAncestry = pack.cultures.some(c => c.i && !c.removed && Boolean(c.ancestry?.trim()));
  const ancestryCol = columns.find(c => c.key === "ancestry");
  if (ancestryCol) ancestryCol.hidden = !hasAncestry;

  Dialog.destroy("culturesEditor");
  const editorHtml = /* html */ `<div id="culturesEditor" class="dialog stable editorDialog">
    <style>
      #culturesEditor .totalLine > div {
        margin-left: 12px;
      }
    </style>
    <div id="culturesBody" class="table" data-type="absolute">${renderEditorHeader({ dialogId, columns })}</div>
    <div id="culturesFilters" data-tip="${t("Apply a filter")}" class="editorFilters">
      <label for="culturesSearch" data-tip="${t("Filter by name, ancestry, type, or tag")}">
        ${t("Search")}: <input id="culturesSearch" type="search" />
      </label>
    </div>

    <div id="culturesFooter" class="totalLine">
      <div data-tip="${t("Cultures number")}">${t("Cultures")}:&nbsp;<span id="culturesFooterCultures">0</span></div>
      <div data-tip="${t("Number of land cells")}" data-col="cells">${t("Cells")}:&nbsp;<span id="culturesFooterCells">0</span></div>
      <div data-tip="${t("Total land area")}" data-col="area">${t("Land area")}:&nbsp;<span id="culturesFooterArea">0</span></div>
      <div data-tip="${t("Total population")}" data-col="population">${t("Population")}:&nbsp;<span id="culturesFooterPopulation">0</span></div>
    </div>

    <div id="culturesBottom" class="editorToolbar">
      <button id="culturesEditorRefresh" data-tip="${t("Refresh")}" class="icon-cw"></button>
      <button id="culturesEditStyle" data-tip="${t("Edit style in Style Editor")}" class="icon-adjust"></button>
      <button id="culturesLegend" data-tip="${t("Toggle Legend box")}" class="icon-list-bullet"></button>
      <button id="culturesPercentage" data-tip="${t("Toggle percentage / absolute values views")}" class="icon-percent"></button>
      <button id="culturesHeirarchy" data-tip="${t("Cultures tree")}" class="icon-sitemap"></button>
      <button id="culturesManually" data-tip="${t("Manually re-assign cultures")}" class="icon-brush"></button>
      <button id="culturesEditNamesBase" data-tip="${t("Edit a database used for names generation")}" class="icon-font"></button>
      <button id="culturesAdd" data-tip="${sentences(t("Add"), t("Hold Shift to add multiple"))}" class="icon-plus"></button>
      <button id="culturesExport" data-tip="${t("Save data as a CSV file")}" class="icon-download"></button>
      <button id="culturesImport" data-tip="${t("Upload data from a CSV file")}" class="icon-upload"></button>
      <button id="culturesRecalculate" data-tip="${t("Recalculate cultures based on current values of growth-related attributes")}" class="icon-retweet"></button>
      <span
        data-tip="${t("Allow culture centers, expansion and type changes to take an immediate effect")}"
        class="editorToolbarPanel"
        style="display: inline-flex"
      >
        ${checkbox("culturesAutoChange", `<i>${t("auto-apply changes")}</i>`)}
      </span>
    </div>
  </div>`;

  ensureEl("dialogs").insertAdjacentHTML("beforeend", editorHtml);
  ensureEl<HTMLInputElement>("culturesSearch").value = filterState.search;
  ensureEl("culturesSearch").addEventListener("input", onSearchInput);
  bindColumnSorting(dialogId, culturesTable.reset);
  applyLineHighlighting(dialogId, ({ cellId }) => pack.cells.culture[cellId]);

  ensureEl("culturesEditorRefresh").addEventListener("click", refreshCulturesEditor);
  initColumnVisibility({
    dialogId,
    columns,
    onUpdate: () => Dialog.update(dialogId, { width: "fit-content", position })
  });
  ensureEl("culturesEditStyle").addEventListener("click", () => void Controllers.StyleEditor.open("cultures"));
  ensureEl("culturesLegend").addEventListener("click", toggleLegend);
  ensureEl("culturesPercentage").addEventListener("click", togglePercentageMode);
  ensureEl("culturesHeirarchy").addEventListener("click", showHierarchy);
  ensureEl("culturesRecalculate").addEventListener("click", () => recalculateCultures(true));
  ensureEl("culturesManually").addEventListener("click", openPaintEditor);
  ensureEl("culturesEditNamesBase").addEventListener("click", () => Controllers.NamesbasesOverview.open());
  ensureEl("culturesAdd").addEventListener("click", enterAddCulturesMode);
  ensureEl("culturesExport").addEventListener("click", downloadCulturesCsv);
  ensureEl("culturesImport").addEventListener("click", () => Csv.pick(uploadCulturesCsv));
}

function refreshCulturesEditor(): void {
  culturesCollectStatistics();
  culturesTable.refresh();
  drawCultureCenters();
}

function culturesCollectStatistics(): void {
  const { cells, cultures, burgs } = pack;
  cultures.forEach(c => {
    c.cells = c.area = c.rural = c.urban = 0;
  });

  for (const i of cells.i) {
    if (cells.h[i] < 20) continue;
    const cultureId = cells.culture[i];
    cultures[cultureId].cells! += 1;
    cultures[cultureId].area! += cells.area[i];
    cultures[cultureId].rural! += cells.pop[i];
    const burgId = cells.burg[i];
    if (burgId) cultures[cultureId].urban! += burgs[burgId].population!;
  }
}

function culturesEditorAddLines(view: TableView<Culture>): void {
  const unit = getAreaUnit();
  let lines = "";
  let totalArea = 0;
  let totalPopulation = 0;

  // totals span the full filtered set, not just the current page
  for (const c of view.all) {
    totalArea += getArea(c.area ?? 0);
    totalPopulation += rn(
      (c.rural ?? 0) * options.map.units.population.scale +
        (c.urban ?? 0) * options.map.units.population.scale * options.map.units.population.urbanization.rate
    );
  }

  for (const c of view.rows) {
    const area = getArea(c.area ?? 0);
    const rural = (c.rural ?? 0) * options.map.units.population.scale;
    const urban = (c.urban ?? 0) * options.map.units.population.scale * options.map.units.population.urbanization.rate;
    const population = rn(rural + urban);
    const populationTip = sentences(
      `${t("Total population")}: ${si(population)}`,
      `${t("Rural population")}: ${si(rural)}`,
      `${t("Urban population")}: ${si(urban)}`,
      t("Click to edit")
    );

    if (!c.i) {
      // Uncultured (neutral) line
      lines += /* html */ `<div
          class="states"
          data-id="${c.i}"
          data-name="${c.name}"
          data-color=""
          data-cells="${c.cells}"
          data-area="${area}"
          data-population="${population}"
          data-base="${c.base}"
          data-type=""
          data-expansionism=""
          data-pop-factor="${c.popFactor}"
          data-emblems="${c.shield}"
        >
          <svg width="11" height="11" class="placeholder" data-col="color"></svg>
          <div data-col="name">
            <input data-tip="${sentences(t("Neutral culture name"), t("Click and type to change"))}" class="cultureName italic"
              value="${c.name}" autocorrect="off" spellcheck="false" />
            <span class="icon-cw placeholder"></span>
          </div>
          <div data-col="ancestry"></div>
          <select class="cultureType placeholder" data-col="type">${getTypeOptions(c.type)}</select>
          <div data-col="base">
            <span data-tip="${t("Click to re-generate names for burgs with this culture assigned")}" class="icon-arrows-cw"></span>
            <select data-tip="${sentences(t("Culture namesbase"), t("Click to change"), t("Click on arrows to re-generate names"))}"
              class="cultureBase">${getBaseOptions(c.base)}</select>
          </div>
          <div data-col="cells">
            <span data-tip="${t("Number of cells")}" class="icon-check-empty"></span>
            <div data-tip="${t("Number of cells")}" class="cultureCells">${c.cells}</div>
          </div>
          <div data-col="expansionism">
            <span class="icon-resize-full placeholder"></span>
            <input class="cultureExpan placeholder" type="number" />
          </div>
          <div data-col="area">
            <span data-tip="${t("Culture area")}" class="icon-map-o"></span>
            <div data-tip="${t("Culture area")}" class="cultureArea">${si(area)} ${unit}</div>
          </div>
          <div data-col="population">
            <span data-tip="${populationTip}" class="icon-male"></span>
            <div data-tip="${populationTip}" class="culturePopulation pointer">${si(population)}</div>
          </div>
          ${renderDevelopmentCell(c)}
          <div data-col="popFactor">
            <input data-tip="${sentences(t("Population factor"), t("Changed factors apply once population is regenerated"))}" class="culturePopFactor" type="number" min="0" value="${rn(c.popFactor ?? 1.0, 3)}" />
          </div>
          <div data-col="emblems">${getShapeOptions(Emblems.isDiversiform, c.shield)}</div>
          <div data-col="tags"></div>
          <div data-col="note"></div>
          <div data-col="locate"></div>
          <div data-col="lock"></div>
          <div data-col="remove"></div>
        </div>`;
      continue;
    }

    lines += /* html */ `<div
        class="states"
        data-id="${c.i}"
        data-name="${c.name}"
        data-ancestry="${c.ancestry || ""}"
        data-color="${c.color}"
        data-cells="${c.cells}"
        data-area="${area}"
        data-population="${population}"
        data-base="${c.base}"
        data-type="${c.type}"
        data-expansionism="${c.expansionism}"
        data-pop-factor="${c.popFactor}"
        data-emblems="${c.shield}"
      >
        <fill-box fill="${c.color}" data-col="color"></fill-box>
        <div data-col="name">
          <input data-tip="${sentences(t("Name"), t("Click and type to change"))}" class="cultureName"
            value="${c.name}" autocorrect="off" spellcheck="false" />
          <span data-tip="${t("Regenerate culture name")}" class="icon-cw hiddenIcon" style="visibility: hidden"></span>
        </div>
        <div data-col="ancestry">
          <input data-tip="${sentences(t("Ancestry"), t("Culture ancestry or race"), t("Click and type to change"))}" class="cultureAncestry"
            value="${c.ancestry || ""}" autocorrect="off" spellcheck="false" />
        </div>
        <select data-tip="${sentences(t("Culture type"), t("Defines growth model"), t("Click to change"))}"
          class="cultureType" data-col="type">${getTypeOptions(c.type)}</select>
        <div data-col="base">
          <span data-tip="${t("Click to re-generate names for burgs with this culture assigned")}" class="icon-arrows-cw"></span>
          <select data-tip="${sentences(t("Culture namesbase"), t("Click to change"), t("Click on arrows to re-generate names"))}"
            class="cultureBase">${getBaseOptions(c.base)}</select>
        </div>
        <div data-col="cells">
          <span data-tip="${t("Number of cells")}" class="icon-check-empty"></span>
          <div data-tip="${t("Number of cells")}" class="cultureCells">${c.cells}</div>
        </div>
        <div data-col="expansionism">
          <span data-tip="${sentences(t("Culture expansionism"), t("Defines competitive size"))}" class="icon-resize-full"></span>
          <input
            data-tip="${sentences(t("Culture expansionism"), t("Defines competitive size"), t("Click to change, then click Recalculate to apply"))}"
            class="cultureExpan"
            type="number"
            min="0"
            max="99"
            step=".1"
            value=${c.expansionism}
          />
        </div>
        <div data-col="area">
          <span data-tip="${t("Culture area")}" class="icon-map-o"></span>
          <div data-tip="${t("Culture area")}" class="cultureArea">${si(area)} ${unit}</div>
        </div>
        <div data-col="population">
          <span data-tip="${populationTip}" class="icon-male"></span>
          <div data-tip="${populationTip}" class="culturePopulation pointer">${si(population)}</div>
        </div>
        ${renderDevelopmentCell(c)}
        <div data-col="popFactor">
          <input data-tip="${sentences(t("Population factor"), t("Changed factors apply once population is regenerated"))}" class="culturePopFactor" type="number" min="0" value="${rn(c.popFactor ?? 1.0, 3)}" />
        </div>
        <div data-col="emblems">${getShapeOptions(Emblems.isDiversiform, c.shield)}</div>
        <div data-col="tags">
          <input data-tip="${sentences(t("Culture tags"), t("Click and type to change"))}" class="cultureTags"
            value="${Tags.format(c.tags)}" autocorrect="off" spellcheck="false" />
        </div>
        ${noteIcon(t("Edit free text notes (legend)"))}
        <span data-col="locate" data-tip="${t("Locate on map")}" class="icon-target"></span>
        <span data-col="lock" data-tip="${t("Lock")}" class="icon-lock${c.lock ? "" : "-open"}"></span>
        <span data-col="remove" data-tip="${t("Remove")}" class="icon-trash-empty"></span>
      </div>`;
  }
  const body = ensureEl("culturesBody");
  body.querySelectorAll(":scope > .states").forEach(row => {
    row.remove();
  });
  body.insertAdjacentHTML("beforeend", lines);
  // update footer
  ensureEl("culturesFooterCultures").innerHTML = String(pack.cultures.filter(c => c.i && !c.removed).length);
  ensureEl("culturesFooterCells").innerHTML = String((pack.cells.h as unknown as number[]).filter(h => h >= 20).length);
  ensureEl("culturesFooterArea").innerHTML = `${si(totalArea)} ${unit}`;
  ensureEl("culturesFooterPopulation").innerHTML = si(totalPopulation);
  ensureEl("culturesFooterArea").dataset.area = String(totalArea);
  ensureEl("culturesFooterPopulation").dataset.population = String(totalPopulation);

  renderEditorPagination(ensureEl("culturesFooter"), view, culturesTable.goto);

  // add listeners
  ensureEl("culturesBody")
    .querySelectorAll(":scope > div.states")
    .forEach($line => {
      $line.addEventListener("mouseenter", cultureHighlightOn);
      $line.addEventListener("mouseleave", cultureHighlightOff);
    });
  ensureEl("culturesBody")
    .querySelectorAll("fill-box")
    .forEach($el => void $el.addEventListener("click", cultureChangeColor));
  ensureEl("culturesBody")
    .querySelectorAll("div > input.cultureName")
    .forEach($el => void $el.addEventListener("input", cultureChangeName));
  ensureEl("culturesBody")
    .querySelectorAll("div > input.cultureAncestry")
    .forEach($el => void $el.addEventListener("input", cultureChangeAncestry));
  ensureEl("culturesBody")
    .querySelectorAll("div > input.cultureTags")
    .forEach($el => void $el.addEventListener("change", cultureChangeTags));
  ensureEl("culturesBody")
    .querySelectorAll("div > span.icon-cw")
    .forEach($el => void $el.addEventListener("click", cultureRegenerateName));
  ensureEl("culturesBody")
    .querySelectorAll("div > input.cultureExpan")
    .forEach($el => void $el.addEventListener("change", cultureChangeExpansionism));
  ensureEl("culturesBody")
    .querySelectorAll("div > input.cultureDevelopment")
    .forEach($el => void $el.addEventListener("change", cultureChangeDevelopment));
  ensureEl("culturesBody")
    .querySelectorAll("div > input.culturePopFactor")
    .forEach($el => void $el.addEventListener("change", cultureChangePopFactor));
  ensureEl("culturesBody")
    .querySelectorAll("div > select.cultureType")
    .forEach($el => void $el.addEventListener("change", cultureChangeType));
  ensureEl("culturesBody")
    .querySelectorAll("div > select.cultureBase")
    .forEach($el => void $el.addEventListener("change", cultureChangeBase));
  ensureEl("culturesBody")
    .querySelectorAll("div > select.cultureEmblems")
    .forEach($el => void $el.addEventListener("change", cultureChangeEmblemsShape));
  ensureEl("culturesBody")
    .querySelectorAll("div > div.culturePopulation")
    .forEach($el => void $el.addEventListener("click", changePopulation));
  ensureEl("culturesBody")
    .querySelectorAll("div > span.icon-arrows-cw")
    .forEach($el => void $el.addEventListener("click", cultureRegenerateBurgs));
  ensureEl("culturesBody")
    .querySelectorAll("div > span.icon-book")
    .forEach($el => void $el.addEventListener("click", editCultureNote));
  ensureEl("culturesBody")
    .querySelectorAll("div > span.icon-target")
    .forEach($el => void $el.addEventListener("click", cultureHighlightElement));
  ensureEl("culturesBody")
    .querySelectorAll("div > span.icon-trash-empty")
    .forEach($el => void $el.addEventListener("click", cultureRemovePrompt));
  ensureEl("culturesBody")
    .querySelectorAll("div > span.icon-lock")
    .forEach($el => void $el.addEventListener("click", updateLockStatus));
  ensureEl("culturesBody")
    .querySelectorAll("div > span.icon-lock-open")
    .forEach($el => void $el.addEventListener("click", updateLockStatus));

  setModeHiddenColumns(dialogId, Emblems.isDiversiform ? [] : ["emblems"]);

  if (ensureEl("culturesBody").dataset.type === "percentage") {
    ensureEl("culturesBody").dataset.type = "absolute";
    togglePercentageMode();
  }
  Dialog.update(dialogId, { width: "fit-content", position });
}

function getTypeOptions(type: string): string {
  let options = "";
  CULTURE_TYPES.forEach(t => {
    options += `<option ${type === t ? "selected" : ""} value="${t}">${CULTURE_TYPE_LABELS[t] ?? t}</option>`;
  });
  return options;
}

function getBaseOptions(base: string): string {
  let options = "";
  for (const { id, name } of NameBases.sorted(NameBases.all)) {
    options += `<option ${base === id ? "selected" : ""} value="${id}">${name}</option>`;
  }
  if (!NameBases.has(base)) options += `<option selected value="${base}">${t("removed")}</option>`; // in case namesbase was removed
  return options;
}

function getShapeOptions(isDiversiform: boolean, selected: string): string {
  if (!isDiversiform) return "";

  const shapes = Object.keys(Emblems.shields.types).flatMap(type => Object.keys(Emblems.shields[type]));
  const options = shapes.map(
    shape =>
      `<option ${shape === selected ? "selected" : ""} value="${shape}">${SHIELD_LABELS[shape] ?? shape}</option>`
  );
  return `<select data-tip="${sentences(t("Emblem shape associated with culture"), t("Click to change"))}" class="cultureEmblems">${options}</select>`;
}

// a table row or center circle event, or a hierarchy tree node
type HighlightSource = Event | { id?: string; data: { name: string; shadow?: boolean } };
const highlightedId = (source: HighlightSource) =>
  Number("data" in source ? source.id : (source.target as HTMLElement | null)?.dataset.id);
const shadowAncestry = (source: HighlightSource) => ("data" in source && source.data.shadow ? source.data.name : null);

const cultureHighlightOn = debounce((event: HighlightSource) => {
  if (!Layers.isOn("cultures")) return;
  if (options.app.mode) return;

  const animate = transition().duration(2000).ease(easeSinIn);

  const ancestry = shadowAncestry(event);
  if (ancestry !== null) {
    const matching = pack.cultures.filter(c => c.i && !c.removed && c.ancestry?.trim() === ancestry);
    for (const c of matching) {
      select(Layers.get("cultures").find())
        .select(`#culture${c.i}`)
        .raise()
        .transition(animate)
        .attr("stroke-width", 2.5)
        .attr("stroke", "#d0240f");
      select(Layers.get("controls").find())
        .select(`#cultureCenter${c.i}`)
        .raise()
        .transition(animate)
        .attr("r", "6em")
        .attr("stroke", "#d0240f");
    }
    return;
  }

  const cultureId = highlightedId(event);
  select(Layers.get("cultures").find())
    .select(`#culture${cultureId}`)
    .raise()
    .transition(animate)
    .attr("stroke-width", 2.5)
    .attr("stroke", "#d0240f");
  select(Layers.get("controls").find())
    .select(`#cultureCenter${cultureId}`)
    .raise()
    .transition(animate)
    .attr("r", "6em")
    .attr("stroke", "#d0240f");
}, 200);

function cultureHighlightOff(event: HighlightSource): void {
  if (!Layers.isOn("cultures")) return;

  const ancestry = shadowAncestry(event);
  if (ancestry !== null) {
    const matching = pack.cultures.filter(c => c.i && !c.removed && c.ancestry?.trim() === ancestry);
    for (const c of matching) {
      select(Layers.get("cultures").find())
        .select(`#culture${c.i}`)
        .transition()
        .attr("stroke-width", null)
        .attr("stroke", null);
      select(Layers.get("controls").find())
        .select(`#cultureCenter${c.i}`)
        .transition()
        .attr("r", "4em")
        .attr("stroke", null);
    }
    return;
  }

  const cultureId = highlightedId(event);
  select(Layers.get("cultures").find())
    .select(`#culture${cultureId}`)
    .transition()
    .attr("stroke-width", null)
    .attr("stroke", null);
  select(Layers.get("controls").find())
    .select(`#cultureCenter${cultureId}`)
    .transition()
    .attr("r", "4em")
    .attr("stroke", null);
}

function cultureChangeColor(this: FillBoxElement): void {
  const currentFill = this.getAttribute("fill") || "#ffffff";
  const cultureId = +(this.parentNode as HTMLElement).dataset.id!;

  const callback = (newFill: string) => {
    this.fill = newFill;
    pack.cultures[cultureId].color = newFill;
    select(Layers.get("cultures").find()).select(`#culture${cultureId}`).attr("fill", newFill);
    select(Layers.get("controls").find()).select(`#cultureCenter${cultureId}`).attr("fill", newFill);
  };

  void Controllers.ColorPicker.open(currentFill, callback);
}

function cultureChangeName(this: HTMLInputElement): void {
  const row = this.closest(".states") as HTMLElement;
  const culture = +row.dataset.id!;
  row.dataset.name = this.value;
  if (this.value.trim()) Cultures.rename(culture, this.value);
}

function cultureChangeAncestry(this: HTMLInputElement): void {
  const row = this.closest(".states") as HTMLElement;
  const culture = +row.dataset.id!;
  row.dataset.ancestry = this.value.trim();
  Cultures.setAncestry(culture, this.value);
}

function cultureChangeTags(this: HTMLInputElement): void {
  const row = this.closest(".states") as HTMLElement;
  const culture = +row.dataset.id!;
  Tags.set(pack.cultures[culture], this.value);
  this.value = Tags.format(pack.cultures[culture].tags);
  if (filterState.search) culturesTable.refresh();
}

function cultureRegenerateName(this: HTMLElement): void {
  const cultureId = +(this.closest(".states") as HTMLElement).dataset.id!;
  if (!NameBases.has(pack.cultures[cultureId].base)) {
    toast(t("Namesbase is not defined, please select a valid namesbase"), "error");
    return;
  }

  const name = Names.getPeople(pack.cultures[cultureId].base);
  (this.parentNode as HTMLElement).querySelector<HTMLInputElement>("input.cultureName")!.value = name;
  Cultures.rename(cultureId, name);
}

function cultureChangeExpansionism(this: HTMLInputElement): void {
  const row = this.closest(".states") as HTMLElement;
  const culture = +row.dataset.id!;
  row.dataset.expansionism = this.value;
  if (!(+this.value >= 0 && +this.value <= 99)) return;
  Cultures.setExpansionism(culture, +this.value);
  recalculateCultures();
}

function cultureChangeDevelopment(this: HTMLInputElement): void {
  const culture = pack.cultures[+(this.closest(".states") as HTMLElement).dataset.id!];
  const level = Math.round(+this.value);
  if (level >= 1 && level <= 100) Cultures.setDevelopment(culture.i, level);
  this.value = String(culture.development ?? DEFAULT_DEVELOPMENT); // an invalid value goes back
}

function cultureChangePopFactor(this: HTMLInputElement): void {
  const culture = pack.cultures[+(this.closest(".states") as HTMLElement).dataset.id!];
  const popFactor = +this.value;
  if (!Number.isFinite(popFactor) || popFactor <= +0) {
    this.value = rn(culture.popFactor ?? 1.0, 3).toString();
    toast(t("Population scaling factor must be positive"), "error");
    return;
  }
  Cultures.setPopFactor(culture.i, popFactor);
  this.value = String(rn(culture.popFactor ?? 1.0, 3));
}

function cultureChangeType(this: HTMLSelectElement): void {
  const culture = +(this.parentNode as HTMLElement).dataset.id!;
  (this.parentNode as HTMLElement).dataset.type = this.value;
  const type = this.value as (typeof pack.cultures)[number]["type"];
  pack.cultures[culture].type = type;
  recalculateCultures();
}

async function cultureChangeBase(this: HTMLSelectElement): Promise<void> {
  const row = this.closest(".states") as HTMLElement;
  const culture = +row.dataset.id!;
  const saidIn = row.dataset.base!;
  Cultures.setBase(culture, this.value);
  await NameBases.loadUsed();
  row.dataset.base = this.value;

  // the new base may say the names another way
  offerNamesIn(Toponyms.placesOf(culture), saidIn, () => Layers.draw("labels"));
}

function cultureChangeEmblemsShape(this: HTMLSelectElement): void {
  const row = this.closest(".states") as HTMLElement;
  const culture = +row.dataset.id!;
  Cultures.setEmblemShape(culture, this.value);
  row.dataset.emblems = pack.cultures[culture].shield;

  const rerenderCOA = (id: string, coa: Emblem | undefined) => {
    const $coa = findEl(id);
    if (!$coa || !coa) return; // not rendered
    $coa.remove();
    EmblemRenderer.trigger(id, coa);
  };
  for (const state of pack.states)
    if (state.i && state.culture === culture) rerenderCOA(`stateCOA${state.i}`, state.coa);
  for (const province of pack.provinces)
    if (province.i && pack.cells.culture[province.center] === culture)
      rerenderCOA(`provinceCOA${province.i}`, province.coa);
  for (const burg of pack.burgs) if (burg?.i && burg.culture === culture) rerenderCOA(`burgCOA${burg.i}`, burg.coa);
}

function changePopulation(this: HTMLElement): void {
  const cultureId = +(this.closest(".states") as HTMLElement).dataset.id!;
  const culture = pack.cultures[cultureId];
  if (!culture.cells) {
    toast(t("No cells, cannot change population"), "error");
    return;
  }

  const rural = rn((culture.rural ?? 0) * options.map.units.population.scale);
  const urban = rn(
    (culture.urban ?? 0) * options.map.units.population.scale * options.map.units.population.urbanization.rate
  );
  const total = rural + urban;
  const format = (n: number) => Number(n).toLocaleString();
  const burgs = pack.burgs.filter(b => !b.removed && b.culture === cultureId);

  Dialog.message({
    message: /* html */ `<div>
    <i>${t("Change population of all cells assigned to the culture")}</i>
    <div style="margin: 0.5em 0">
      ${t("Rural")}: <input type="number" min="0" step="1" id="ruralPop" value=${rural} style="width:6em" />
      ${t("Urban")}: <input type="number" min="0" step="1" id="urbanPop" value=${urban} style="width:6em"
        ${burgs.length ? "" : "disabled"} />
    </div>
    <div>${t("Total population")}: ${format(total)} ⇒ <span id="totalPop">${format(total)}</span>
      (<span id="totalPopPerc">100</span>%)
    </div>
  </div>`,
    title: t("Change culture population"),
    width: "24em",
    buttons: [
      {
        label: t("Apply"),
        onClick: () => {
          try {
            Cultures.setPopulation(cultureId, +ruralPop.value || 0, +urbanPop.value || 0);
          } catch (error) {
            toast(errorText(error), "error");
            return false;
          }
          Layers.draw("population");
          refreshCulturesEditor();
        }
      },
      { label: t("Cancel") }
    ]
  });

  const ruralPop = ensureEl<HTMLInputElement>("ruralPop");
  const urbanPop = ensureEl<HTMLInputElement>("urbanPop");
  const totalPop = ensureEl("totalPop");
  const totalPopPerc = ensureEl("totalPopPerc");

  const update = () => {
    const totalNew = ruralPop.valueAsNumber + urbanPop.valueAsNumber;
    if (Number.isNaN(totalNew)) return;
    totalPop.innerHTML = format(totalNew);
    totalPopPerc.innerHTML = String(rn((totalNew / total) * 100));
  };

  ruralPop.oninput = () => update();
  urbanPop.oninput = () => update();
}

function cultureRegenerateBurgs(this: HTMLElement): void {
  const cultureId = +(this.closest(".states") as HTMLElement).dataset.id!;
  if (!NameBases.has(pack.cultures[cultureId].base)) {
    toast(t("Namesbase is not defined, please select a valid namesbase"), "error");
    return;
  }

  const cultureBurgs = pack.burgs.filter(b => b.i && b.culture === cultureId && !b.removed && !b.lock);
  Burgs.regenerateNames(cultureBurgs);
  Layers.draw("labels");
  toast(t("Burg names regenerated: {{burgs}}", { burgs: cultureBurgs.length }), "success");
}

function removeCulture(cultureId: number): void {
  select(Layers.get("cultures").find()).select(`#culture${cultureId}`).remove();
  select(Layers.get("controls").find()).select(`#cultureCenter${cultureId}`).remove();

  Cultures.remove(cultureId);
  refreshCulturesEditor();
}

function editCultureNote(this: HTMLElement): void {
  const id = +(this.closest(".states") as HTMLElement).dataset.id!;
  void Controllers.NotesEditor.open({ type: "culture", id });
}

function cultureHighlightElement(this: HTMLElement): void {
  const cultureId = +(this.closest(".states") as HTMLElement).dataset.id!;
  highlightElement(select(Layers.get("cultures").find()).select(`#culture${cultureId}`).node() as Element, 4);
}

function cultureRemovePrompt(this: HTMLElement): void {
  if (options.app.mode) return;

  const cultureId = +(this.closest(".states") as HTMLElement).dataset.id!;
  Dialog.confirm({
    title: t("Remove"),
    message: `${t("Are you sure you want to remove the culture?")}<br>${t("This action cannot be reverted")}`,
    confirm: t("Remove"),
    onConfirm: () => removeCulture(cultureId)
  });
}

function drawCultureCenters(): void {
  const tooltip = t("Drag to move the culture center (ancestral home)");
  const controlsLayer = select(Layers.get("controls").find());
  controlsLayer.select("#cultureCenters").remove();
  const cultureCenters = controlsLayer
    .append("g")
    .attr("id", "cultureCenters")
    .attr("stroke", "#444444")
    .html(
      /* html */ `<style>
    #cultureCenters {
      font-size: var(--px);
      stroke-width: calc(1.5 * var(--px));
      cursor: move;
    }
    </style>`
    );

  const data = pack.cultures.filter(c => c.i && !c.removed);
  cultureCenters
    .selectAll("circle")
    .data(data)
    .enter()
    .append("circle")
    .attr("id", d => `cultureCenter${d.i}`)
    .attr("data-id", d => d.i)
    .attr("r", "4em")
    .attr("fill", d => d.color ?? null)
    .attr("cx", d => pack.cells.p[d.center!][0])
    .attr("cy", d => pack.cells.p[d.center!][1])
    .attr("data-tip", tooltip)
    .on("mouseenter", (event: MouseEvent, d) => {
      ensureEl("culturesBody").querySelector(`div[data-id='${d.i}']`)?.classList.add("selected");
      cultureHighlightOn(event);
    })
    .on("mouseleave", (event: MouseEvent, d) => {
      ensureEl("culturesBody").querySelector(`div[data-id='${d.i}']`)?.classList.remove("selected");
      cultureHighlightOff(event);
    })
    .call(drag<SVGCircleElement, Culture>().on("start", cultureCenterDrag));
}

function cultureCenterDrag(this: SVGCircleElement, event: D3DragEvent<SVGCircleElement, Culture, Culture>): void {
  const cultureId = +this.id.slice(13);
  const tr = parseTransform(this.getAttribute("transform"));
  const x0 = +tr[0] - event.x;
  const y0 = +tr[1] - event.y;

  function handleDrag(this: SVGCircleElement, dragEvent: D3DragEvent<SVGCircleElement, Culture, Culture>) {
    const { x, y } = dragEvent;
    this.setAttribute("transform", `translate(${x0 + x},${y0 + y})`);
    const cell = Pack.findCell(x, y);
    if (cell == null || pack.cells.h[cell] < 20) return; // ignore dragging on water

    try {
      Cultures.moveCenter(cultureId, x, y);
    } catch (error) {
      toast(errorText(error), "error"); // another center is there
      return;
    }
    recalculateCultures();
  }

  const dragDebounced = debounce(handleDrag, 50);
  event.on("drag", dragDebounced);
}

function toggleLegend(): void {
  const getItems = () =>
    pack.cultures
      .filter(c => c.i && !c.removed && c.cells)
      .sort((a, b) => (b.area ?? 0) - (a.area ?? 0))
      .map((c): LegendItem => [c.i, c.color ?? "", c.name]);
  LegendBoxes.toggle(LEGEND_NAME, getItems, t("No cultures to show"));
}

function togglePercentageMode(): void {
  if (ensureEl("culturesBody").dataset.type === "absolute") {
    ensureEl("culturesBody").dataset.type = "percentage";
    const totalCells = +ensureEl("culturesFooterCells").textContent;
    const totalArea = +ensureEl("culturesFooterArea").dataset.area!;
    const totalPopulation = +ensureEl("culturesFooterPopulation").dataset.population!;

    ensureEl("culturesBody")
      .querySelectorAll<HTMLElement>(":scope > div.states")
      .forEach(el => {
        const { cells, area, population } = el.dataset;
        el.querySelector<HTMLElement>(".cultureCells")!.textContent = `${rn((+cells! / totalCells) * 100)}%`;
        el.querySelector<HTMLElement>(".cultureArea")!.textContent = `${rn((+area! / totalArea) * 100)}%`;
        el.querySelector<HTMLElement>(".culturePopulation")!.textContent =
          `${rn((+population! / totalPopulation) * 100)}%`;
      });
  } else {
    ensureEl("culturesBody").dataset.type = "absolute";
    culturesTable.refresh();
  }
}

async function showHierarchy(): Promise<void> {
  if (options.app.mode) return;

  const getDescription = (culture: Culture & { shadow?: boolean }) => {
    if (culture.shadow) return t("{{- ancestry}} ancestry", { ancestry: culture.name });
    const { name, type, rural, urban } = culture;

    const population =
      (rural ?? 0) * options.map.units.population.scale +
      (urban ?? 0) * options.map.units.population.scale * options.map.units.population.urbanization.rate;
    const populationText =
      population > 0 ? t("{{- population}} people", { population: si(rn(population)) }) : t("Extinct");
    return sentences(t("{{- culture}} culture", { culture: name }), CULTURE_TYPE_LABELS[type] ?? type, populationText);
  };

  const getShape = ({ type, shadow }: Culture & { shadow?: boolean }) => {
    if (shadow) return "circle";
    if (type === "Generic") return "circle";
    if (type === "River") return "diamond";
    if (type === "Lake") return "hexagon";
    if (type === "Naval") return "square";
    if (type === "Highland") return "concave";
    if (type === "Nomadic") return "octagon";
    if (type === "Hunting") return "pentagon";
  };

  Controllers.HierarchyTree.open({
    type: "cultures",
    data: pack.cultures,
    onNodeEnter: cultureHighlightOn,
    onNodeLeave: cultureHighlightOff,
    getDescription,
    getShape
  });
}

function recalculateCultures(force?: boolean): void {
  if (force || ensureEl<HTMLInputElement>("culturesAutoChange").checked) {
    Cultures.recalculate();
    Layers.draw("cultures");
    refreshCulturesEditor();
  }
}

function openPaintEditor(): void {
  Layers.show("cultures");

  void Controllers.PaintEditor.open({
    title: t("Paint Cultures"),
    parentDialogId: dialogId,
    onClose: open,
    items: pack.cultures
      .filter(culture => !culture.removed)
      .map(culture => ({
        id: culture.i,
        name: culture.name,
        color: culture.color || "#ffffff",
        lock: Boolean(culture.lock)
      })),
    dontOverrideControl: true,
    getValue: cell => pack.cells.culture[cell],
    filterCell: cell => isLand(cell, pack),
    onApply: applyCulturePaint
  });
}

function applyCulturePaint(changes: ReadonlyMap<number, number>): void {
  for (const [culture, cells] of groupByValue(changes)) Cultures.setCells(culture, cells);
  if (changes.size) {
    Layers.draw("cultures");
    if (findEl(dialogId)) refreshCulturesEditor();
  }
}

function enterAddCulturesMode(this: HTMLElement): void {
  if (this.classList.contains("pressed")) {
    exitAddCultureMode();
    return;
  }

  options.app.mode = "addCulture";
  this.classList.add("pressed");
  StatusLine.pin("cultureAdd", t("Click on the map to add a new culture"));
  select<SVGElement, unknown>("#viewbox").style("cursor", "crosshair").on("click", addCulture);
  ensureEl("culturesBody")
    .querySelectorAll<HTMLElement>("div > input, select, span, svg")
    .forEach(e => {
      e.style.pointerEvents = "none";
    });
}

function exitAddCultureMode(): void {
  options.app.mode = null;
  applyDefaultViewboxEvents();
  StatusLine.unpin("cultureAdd");
  ensureEl("culturesBody")
    .querySelectorAll<HTMLElement>("div > input, select, span, svg")
    .forEach(e => {
      e.style.removeProperty("pointer-events");
    });
  const culturesAdd = ensureEl("culturesAdd");
  if (culturesAdd.classList.contains("pressed")) culturesAdd.classList.remove("pressed");
}

async function addCulture(this: SVGElement, event: MouseEvent): Promise<void> {
  const [x, y] = getMapPoint(event);
  try {
    Cultures.add(x, y);
  } catch (error) {
    toast(errorText(error), "error");
    return;
  }
  if (event.shiftKey === false) exitAddCultureMode();

  await NameBases.loadUsed();
  drawCultureCenters();
  culturesTable.refresh();
}

function downloadCulturesCsv(): void {
  const unit = getAreaUnit("2");
  const headers = CSV_COLUMNS.map(column => (column === "Area" ? `Area ${unit}` : column));
  // export the full filtered set (all pages), not just the visible page
  const data = culturesTable.view().all.map(c => {
    const area = getArea(c.area ?? 0);
    const population = rn(
      (c.rural ?? 0) * options.map.units.population.scale +
        (c.urban ?? 0) * options.map.units.population.scale * options.map.units.population.urbanization.rate
    );
    const namesbase = NameBases.all.find(({ id }) => id === c.base)?.name ?? "";
    const originList = (c.origins ?? [])
      .filter((origin): origin is number => Boolean(origin))
      .map(origin => pack.cultures[origin].name);
    return [
      c.i,
      c.name,
      c.i ? c.ancestry || "" : "",
      c.i ? c.color || "" : "",
      c.cells || 0,
      c.i ? c.expansionism || 0 : "",
      c.i ? (c.development ?? DEFAULT_DEVELOPMENT) : "",
      c.i ? (c.popFactor ?? 1.0) : 1.0,
      c.i ? c.type : "",
      area,
      population,
      namesbase,
      c.shield,
      originList.join(", "),
      Tags.format(c.tags)
    ];
  });

  Csv.download("Cultures", headers, data);
}

function closeCulturesEditor(): void {
  select(Layers.get("controls").find()).select("#cultureCenters").remove();
  if (options.app.mode === "addCulture") exitAddCultureMode();
  development = [];
  Dialog.destroy("culturesEditor");
}

const originNames = (culture: Culture) =>
  (culture.origins ?? [])
    .filter((origin): origin is number => Boolean(origin))
    .map(origin => pack.cultures[origin].name)
    .join(", ");

/** Update existing cultures from a CSV in the export format */
async function uploadCulturesCsv(text: string): Promise<void> {
  const { scale, urbanization } = options.map.units.population;
  const find = (id: number) => (pack.cultures[id]?.removed ? undefined : pack.cultures[id]);
  // a renamed culture keeps its old name in other rows' origins, so they are read by the names as downloaded
  const living = pack.cultures.filter(culture => !culture.removed);
  const origins = new Map(living.map(culture => [culture.i, originNames(culture)]));
  const ids = new Map(living.map(culture => [culture.name, culture.i]));
  const originId = (name: string) => ids.get(name) ?? Csv.byName(pack.cultures, name).i;
  const updated = await Controllers.CsvUpload.update(
    text,
    CSV_COLUMNS,
    { find, units: ["Area"], text: ["Name", "Ancestry", "Tags"] },
    (id, row) => {
      const culture = find(id)!;
      row.apply("Name", name => Cultures.rename(id, name), culture.name);
      row.apply("Ancestry", ancestry => Cultures.setAncestry(id, ancestry), culture.ancestry);
      row.apply("Color", color => Cultures.recolor(id, color), culture.color);
      row.apply("Expansionism", value => Cultures.setExpansionism(id, +value), culture.expansionism);
      row.apply("Development", value => Cultures.setDevelopment(id, +value), culture.development);
      row.apply("Population Factor", value => Cultures.setPopFactor(id, +value), culture.popFactor);
      row.apply("Type", type => Cultures.setType(id, type), culture.type);
      row.apply(
        "Namesbase",
        name => Cultures.setBase(id, Csv.byName(NameBases.all, name).id),
        NameBases.all.find(({ id }) => id === culture.base)?.name
      );
      row.apply("Emblems Shape", shape => Cultures.setEmblemShape(id, shape), culture.shield);
      row.assign(
        "Origins",
        names => Cultures.setOrigins(id, names ? names.split(",").map(name => originId(name.trim())) : [0]), // empty is the top level
        origins.get(id)
      );
      row.assign("Tags", tags => Tags.set(culture, tags), Tags.format(culture.tags));
      row.population(
        [(culture.rural ?? 0) * scale, (culture.urban ?? 0) * scale * urbanization.rate],
        (rural, urban) => Cultures.setPopulation(id, rural, urban),
        ["Population"]
      );
    }
  );
  if (!updated) return;

  await NameBases.loadUsed();
  Layers.draw("cultures", "emblems");
  refreshCulturesEditor();
}

function updateLockStatus(this: HTMLElement): void {
  if (options.app.mode) return;

  const cultureId = +(this.closest(".states") as HTMLElement).dataset.id!;
  const classList = this.classList;
  Cultures.setLocked(cultureId, !pack.cultures[cultureId].lock);

  classList.toggle("icon-lock-open");
  classList.toggle("icon-lock");
}

export const CulturesEditor = { open, showHierarchy };
