import { easeSinIn, select, sum, transition } from "d3";
import { Controllers } from "@/controllers";
import { BiomeRules } from "@/controllers/physical/biome-rules-editor";
import { ReliefPoolEditor } from "@/controllers/physical/relief/relief-pool-editor";
import { fitReliefArt, poolPreviewHtml } from "@/controllers/physical/relief/relief-previews";
import { BIOME_TYPES } from "@/data/biomes";
import { Options } from "@/model/options/options-model";
import type { Biome, BiomeType } from "@/model/physical/biomes-generator";
import { Biomes } from "@/model/physical/biomes-generator";
import { States } from "@/model/political/states-generator";
import { Population } from "@/model/society/population-generator";
import { getArea, getAreaUnit } from "@/model/units";
import { Layers } from "@/renderers/layers/layers";
import { LegendBoxes } from "@/renderers/layers/legend/legend-boxes";
import { Csv } from "@/services/io/csv";
import type { LegendItem } from "@/types/legend";
import type { PackedGraph } from "@/types/packed-graph";
import { Dialog } from "@/ui/dialog/dialog";
import { noteIcon } from "@/ui/dialog/dialog-helpers";
import { applyLineHighlighting } from "@/ui/dialog/highlighting";
import { pickLimitation } from "@/ui/dialog/limitation-picker";
import { bindColumnSorting, sortDataByColumns } from "@/ui/dialog/sorting";
import {
  type EditorColumn,
  initColumnVisibility,
  initEditorTable,
  renderEditorHeader,
  renderEditorPagination,
  type TableView
} from "@/ui/dialog/table";
import type { FillBoxElement } from "@/ui/elements/fill-box";
import { toast } from "@/ui/toasts";
import { groupByValue } from "@/utils/array-utils";
import { getRandomColor } from "@/utils/color-utils";
import { openURL } from "@/utils/common-utils";
import { isLand } from "@/utils/height-utils";
import { sentences, t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { rn, si } from "@/utils/number-utils";

const dialogId = "biomesEditor" as const;
const CSV_COLUMNS = ["Id", "Biome", "Color", "Types", "Habitability", "Development", "Cells", "Area", "Population"];
const LEGEND_NAME = "Biomes"; // the legend box this editor toggles
const position = { my: "right top", at: "right-10 top+10", of: "svg" };
let currentBiomeStatistics: BiomeStatistics[] = [];
const columns: EditorColumn<Biome>[] = [
  {
    key: "name",
    label: t("Biome"),
    width: "15em",
    permanent: true,
    sortBy: biome => biome.name,
    sortType: "alpha"
  },
  {
    key: "types",
    label: t("Types"),
    width: "8em",
    tip: t(
      "What the biome is to those who live, travel and fight there. A water biome is given to cells under the sea level"
    ),
    sortBy: biome => biome.types?.join() ?? "",
    sortType: "alpha"
  },
  {
    key: "habitability",
    label: t("Habitability"),
    width: "6.5em",
    sortBy: biome => biome.habitability
  },
  {
    key: "development",
    label: t("Development"),
    width: "7em",
    hidden: true,
    tip: t("What the biome adds to its people's development, in points"),
    sortBy: biome => biome.development ?? 0
  },
  {
    key: "relief",
    label: t("Relief"),
    width: "6.5em",
    sortBy: biome => biome.iconsDensity
  },
  {
    key: "cells",
    label: t("Cells"),
    width: "5em",
    sortBy: biome => currentBiomeStatistics[biome.i]?.cells ?? 0,
    defaultSort: "desc"
  },
  {
    key: "area",
    label: t("Area"),
    width: "7em",
    mobileHidden: true,
    sortBy: biome => currentBiomeStatistics[biome.i]?.area ?? 0
  },
  {
    key: "population",
    label: t("Population"),
    width: "6.2em",
    mobileHidden: true,
    sortBy: biome => {
      const statistics = currentBiomeStatistics[biome.i];
      return statistics ? statistics.rural + statistics.urban : 0;
    }
  },
  { key: "note", width: "1.1em" },
  { key: "wiki", width: "1.1em" },
  { key: "remove", width: "1.4em", permanent: true }
];

const biomesTable = initEditorTable<Biome>({
  dialogId,
  getData: () =>
    sortDataByColumns(
      dialogId,
      options.map.biomes.filter(biome => !biome.removed),
      columns
    ),
  onUpdate: view => biomesEditorAddLines(view, currentBiomeStatistics)
});

function open(): void {
  if (options.app.mode) return;
  Dialog.closeAll(`#${dialogId}, .stable`);
  Layers.show("biomes");
  Layers.hide("states", "cultures");
  Layers.hide("religions", "provinces");

  renderDialog();
  currentBiomeStatistics = biomesCollectStatistics();
  biomesTable.reset();

  Dialog.open(dialogId, {
    title: t("Biomes Editor"),
    onClose: closeBiomesEditor,
    position,
    onRefresh: refreshBiomesEditor
  });
}

function renderDialog(): void {
  Dialog.destroy(dialogId);
  const html = /* html */ `<div id="${dialogId}" class="dialog stable editorDialog">
      <style>
        #${dialogId} .biomeRelief { display: inline-flex; align-items: center; gap: 0.15em; font-size: 1.2em; }
        #${dialogId} .biomeRelief svg { width: 1em; height: 1em; overflow: visible; pointer-events: none; }
        #${dialogId} .biomeRelief small { font-size: 0.6em; opacity: 0.7; }
      </style>
      ${renderEditorHeader({ dialogId, columns })}
      <div id="biomesBody" class="table" data-type="absolute"></div>
      <div id="biomesFooter" class="totalLine">
        <div data-tip="${t("Number of land biomes")}" style="margin-left: 12px">
          ${t("Biomes")}:&nbsp;<span id="biomesFooterBiomes">0</span>
        </div>
        <div data-col="cells" data-tip="${t("Number of land cells")}" style="margin-left: 12px">
          ${t("Cells")}:&nbsp;<span id="biomesFooterCells">0</span>
        </div>
        <div data-col="area" data-tip="${t("Total land area")}" style="margin-left: 12px">
          ${t("Land area")}:&nbsp;<span id="biomesFooterArea">0</span>
        </div>
        <div data-col="population" data-tip="${t("Total population")}" style="margin-left: 12px">
          ${t("Population")}:&nbsp;<span id="biomesFooterPopulation">0</span>
        </div>
      </div>
      <div id="biomesBottom">
        <button id="biomesEditorRefresh" data-tip="${t("Refresh")}" class="icon-cw"></button>
        <button id="biomesEditStyle" data-tip="${t("Edit style in Style Editor")}" class="icon-adjust"></button>
        <button id="biomesLegend" data-tip="${t("Toggle Legend box")}" class="icon-list-bullet"></button>
        <button
          id="biomesPercentage"
          data-tip="${t("Toggle percentage / absolute values views")}"
          class="icon-percent"
        ></button>
        <button
          id="biomesManually"
          data-tip="${t("Manually re-assign biomes to not follow the rules")}"
          class="icon-brush"
        ></button>
        <button id="biomesRulesOpen" data-tip="${t("Biome Rules")}" class="icon-layer-group"></button>
        <button id="biomesReliefRules" data-tip="${t("Edit the relief rules: hills, mountains and other relief placed by elevation")}" class="icon-mountain"></button>
        <button id="biomesAdd" data-tip="${t("Add")}" class="icon-plus"></button>
        <button
          id="biomesRestore"
          data-tip="${t("Restore the default biomes and rules, and re-define biomes by them")}"
          class="icon-history"
        ></button>
        <button
          id="biomesExport"
          data-tip="${t("Save data as a CSV file")}"
          class="icon-download"
        ></button>
        <button id="biomesImport" data-tip="${t("Upload data from a CSV file")}" class="icon-upload"></button>
      </div>
    </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);
  initColumnVisibility({
    dialogId,
    columns,
    onUpdate: () => Dialog.update(dialogId, { width: "fit-content", position })
  });

  ensureEl("biomesEditorRefresh").addEventListener("click", refreshBiomesEditor);
  ensureEl("biomesEditStyle").addEventListener("click", () => void Controllers.StyleEditor.open("biomes"));
  ensureEl("biomesLegend").addEventListener("click", toggleLegend);
  ensureEl("biomesPercentage").addEventListener("click", togglePercentageMode);
  ensureEl("biomesManually").addEventListener("click", openPaintEditor);
  ensureEl("biomesRestore").addEventListener("click", restoreInitialBiomes);
  ensureEl("biomesReliefRules").addEventListener("click", () => void Controllers.ReliefRulesEditor.open());
  ensureEl("biomesRulesOpen").addEventListener("click", () => BiomeRules.open(redefineBiomes));
  ensureEl("biomesAdd").addEventListener("click", addCustomBiome);
  ensureEl("biomesExport").addEventListener("click", downloadBiomesData);
  ensureEl("biomesImport").addEventListener("click", () => Csv.pick(uploadBiomesCsv));

  bindColumnSorting(dialogId, biomesTable.reset);
  applyLineHighlighting(dialogId, ({ cellId }) => (cellId === undefined ? undefined : pack.cells.biome[cellId]));

  ensureEl("biomesBody").addEventListener("click", ev => {
    const el = ev.target as HTMLElement;
    const cl = el.classList;
    if (el.tagName === "FILL-BOX") biomeChangeColor(el as FillBoxElement);
    else if (cl.contains("icon-book")) editBiomeNote(el);
    else if (cl.contains("icon-info-circled")) openWiki(el);
    else if (cl.contains("icon-trash-empty")) promptBiomeRemoval(el);
    else if (el.closest(".biomeRelief")) editReliefPool(el);
    else if (el.closest(".biomeTypes")) editBiomeTypes(el);
  });

  ensureEl("biomesBody").addEventListener("change", ev => {
    const el = ev.target as HTMLInputElement;
    const cl = el.classList;
    if (cl.contains("biomeName")) biomeChangeName(el);
    else if (cl.contains("biomeHabitability")) biomeChangeHabitability(el);
    else if (cl.contains("biomeDevelopment")) biomeChangeDevelopment(el);
  });
}

function refreshBiomesEditor(): void {
  currentBiomeStatistics = biomesCollectStatistics();
  biomesTable.refresh();
}

type BiomeStatistics = { cells: number; area: number; rural: number; urban: number };

type BiomeStatisticsSource = {
  cells: Pick<PackedGraph["cells"], "i" | "biome" | "area" | "pop" | "burg">;
  burgs: Array<{ population?: number }>;
};

export function collectBiomeStatistics(
  source: BiomeStatisticsSource = pack,
  biomes: Biome[] = options.map.biomes
): BiomeStatistics[] {
  const { cells } = source;
  const statistics = biomes.map(() => ({ cells: 0, area: 0, rural: 0, urban: 0 }));

  for (const i of cells.i) {
    const biomeStatistics = statistics[cells.biome[i]];
    biomeStatistics.cells++;
    biomeStatistics.area += cells.area[i];
    biomeStatistics.rural += cells.pop[i];
    const burg = cells.burg[i] ? source.burgs[cells.burg[i]] : null;
    if (burg) biomeStatistics.urban += burg.population ?? 0;
  }

  return statistics;
}

function biomesCollectStatistics(): BiomeStatistics[] {
  return collectBiomeStatistics(pack);
}

function biomesEditorAddLines(view: TableView<Biome>, statistics: BiomeStatistics[]): void {
  const unit = ` ${getAreaUnit()}`;
  let lines = "";
  let totalArea = 0;
  let totalPopulation = 0;

  for (const biome of view.rows) {
    const { i, name, color, habitability } = biome;
    const { cells, area: rawArea, rural: rawRural, urban: rawUrban } = statistics[i];
    const area = getArea(rawArea);
    const rural = rawRural * options.map.units.population.scale;
    const urban = rawUrban * options.map.units.population.scale * options.map.units.population.urbanization.rate;
    const population = rn(rural + urban);
    const populationTip = sentences(
      `${t("Total population")}: ${si(population)}`,
      `${t("Rural population")}: ${si(rural)}`,
      `${t("Urban population")}: ${si(urban)}`
    );
    lines += /* html */ `
      <div
        class="states biomes"
        data-id="${i}"
        data-name="${name}"
        ${Biomes.is(i, "water") ? "data-water" : ""}
        data-habitability="${habitability}"
        data-cells=${cells}
        data-area=${area}
        data-population=${population}
        data-color=${color}
      >
        <div data-col="name">
          <fill-box fill="${color}"></fill-box>
          <input data-tip="${sentences(t("Name"), t("Click and type to change"))}" class="biomeName" value="${name}" autocorrect="off" spellcheck="false" />
        </div>
        <div data-col="types" class="biomeTypes pointer" data-tip="${t("Click to change")}">${biome.types?.join(", ") ?? `<span style="color: #999999">${t("none")}</span>`}</div>
        <div data-col="habitability" class="hide">
          <span data-tip="${t("Biome habitability percent")}">%</span>
          <input data-tip="${sentences(t("Biome habitability percent"), t("Click and type to change"))}" type="number" min="0" max="9999" class="biomeHabitability" value=${habitability} style="width: 4em; -moz-appearance: textfield" />
        </div>
        <div data-col="development" class="hide">
          <input data-tip="${sentences(t("What the biome adds to its people's development, in points, negative for harsh lands"), t("Regenerate development in the Development Editor to apply"))}" type="number" min="-50" max="50" step="1" class="biomeDevelopment" value=${biome.development ?? 0} />
        </div>
        <div data-col="relief" class="hide">${reliefPoolHtml(biome)}</div>
        <div data-col="cells" class="hide"><span data-tip="${t("Number of cells")}" class="icon-check-empty"></span><span data-tip="${t("Number of cells")}" class="biomeCells">${cells}</span></div>
        <div data-col="area" class="hide"><span data-tip="${t("Biome area")}" class="icon-map-o" style="padding-right: 2px"></span><span data-tip="${t("Biome area")}" class="biomeArea">${si(area) + unit}</span></div>
        <div data-col="population" class="hide"><span data-tip="${populationTip}" class="icon-male"></span><span data-tip="${populationTip}" class="biomePopulation">${si(population)}</span></div>
        ${noteIcon(t("Edit free text notes (legend)"))}
        <span data-col="wiki" data-tip="${t("Open Wikipedia article about the biome")}" class="icon-info-circled pointer"></span>
        <span data-col="remove" ${Biomes.isOnly(i) ? "" : `data-tip="${t("Remove")}" class="icon-trash-empty"`}></span>
      </div>
    `;
  }
  const body = ensureEl("biomesBody");
  body.innerHTML = lines;
  void fitReliefArt(body, styles.relief.options.set);

  // the footer counts the land
  const land = view.all.filter(biome => !Biomes.is(biome.i, "water"));
  for (const biome of land) {
    const statistic = statistics[biome.i];
    totalArea += getArea(statistic.area);
    totalPopulation += rn(
      statistic.rural * options.map.units.population.scale +
        statistic.urban * options.map.units.population.scale * options.map.units.population.urbanization.rate
    );
  }
  const totalMapArea = getArea(sum(pack.cells.area));
  ensureEl("biomesFooterBiomes").innerHTML = String(land.length);
  ensureEl("biomesFooterCells").innerHTML = String(pack.cells.h.filter(h => h >= 20).length);
  const footerArea = ensureEl("biomesFooterArea");
  footerArea.innerHTML = si(totalArea) + unit;
  ensureEl("biomesFooterPopulation").innerHTML = si(totalPopulation);
  footerArea.dataset.area = String(totalArea);
  footerArea.dataset.mapArea = String(totalMapArea);
  ensureEl("biomesFooterPopulation").dataset.population = String(totalPopulation);
  renderEditorPagination(ensureEl("biomesFooter"), view, biomesTable.goto);

  // add listeners
  body.querySelectorAll("div.biomes").forEach(el => {
    el.addEventListener("mouseenter", biomeHighlightOn);
  });
  body.querySelectorAll("div.biomes").forEach(el => {
    el.addEventListener("mouseleave", biomeHighlightOff);
  });

  if (body.dataset.type === "percentage") {
    body.dataset.type = "absolute";
    togglePercentageMode();
  }
  Dialog.update(dialogId, { width: "fit-content", position });
}

function reliefPoolHtml({ icons, iconsDensity }: Biome): string {
  return poolPreviewHtml(icons, iconsDensity, "biomeRelief");
}

function editBiomeTypes(el: HTMLElement): void {
  const biome = options.map.biomes[Number(el.closest<HTMLElement>(".biomes")!.dataset.id)];
  pickLimitation({
    title: t("Types"),
    heading: biome.name,
    items: BIOME_TYPES.map((name, index) => ({ i: index + 1, name })),
    allowed: biome.types?.map(type => BIOME_TYPES.indexOf(type) + 1),
    exact: true,
    badge: () => "",
    onApply: picked => {
      try {
        Biomes.setTypes(
          biome.i,
          picked.map(i => BIOME_TYPES[i - 1])
        );
      } catch {
        return void toast(t("The land and the water each need a biome"), "error");
      }
      Layers.draw("biomes");
      refreshBiomesEditor();
    }
  });
}

function editReliefPool(el: HTMLElement): void {
  const biome = Number(el.closest<HTMLElement>(".biomes")!.dataset.id);
  ReliefPoolEditor.open({ biome, onApply: refreshBiomesEditor });
}

function biomeHighlightOn(event: Event): void {
  const biome = +(event.target as HTMLElement).dataset.id!;
  const animate = transition().duration(2000).ease(easeSinIn);
  select(Layers.get("biomes").find())
    .select(`:scope > #biome${biome}`)
    .raise()
    .transition(animate)
    .attr("stroke-width", 2)
    .attr("stroke", "#cd4c11");
}

function biomeHighlightOff(event: Event): void {
  const biome = +(event.target as HTMLElement).dataset.id!;
  const color = options.map.biomes[biome].color;
  select(Layers.get("biomes").find())
    .select(`:scope > #biome${biome}`)
    .transition()
    .attr("stroke-width", 0.7)
    .attr("stroke", color);
}

function biomeChangeColor(fillBox: FillBoxElement): void {
  const currentFill = fillBox.getAttribute("fill")!;
  const biomeId = +fillBox.closest<HTMLElement>(".biomes")!.dataset.id!;

  const callback = (newFill: string): void => {
    fillBox.fill = newFill;
    options.map.biomes[biomeId].color = newFill; // a hatch too, which the model's recolor refuses
    Options.save();
    Layers.draw("biomes");
  };

  void Controllers.ColorPicker.open(currentFill, callback);
}

function biomeChangeName(el: HTMLInputElement): void {
  const line = el.closest<HTMLElement>(".biomes")!;
  const biome = +line.dataset.id!;
  if (!el.value.trim()) {
    el.value = options.map.biomes[biome].name;
    return;
  }
  Biomes.rename(biome, el.value);
  line.dataset.name = options.map.biomes[biome].name;
}

function biomeChangeHabitability(el: HTMLInputElement): void {
  const line = el.closest<HTMLElement>(".biomes")!;
  const biome = +line.dataset.id!;
  const failed = Number.isNaN(+el.value) || +el.value < 0 || +el.value > 9999;
  if (failed) {
    el.value = String(options.map.biomes[biome].habitability);
    toast(t("Please provide a valid number in range 0-9999"), "error");
    return;
  }
  Biomes.setHabitability(biome, +el.value);
  line.dataset.habitability = el.value;
  regeneratePopulation();
  refreshBiomesEditor();
}

function editBiomeNote(el: HTMLElement): void {
  const id = +(el.closest<HTMLElement>(".biomes")?.dataset.id || 0);
  void Controllers.NotesEditor.open({ type: "biome", id });
}

function openWiki(el: HTMLElement): void {
  const biomeName = el.closest<HTMLElement>(".biomes")?.dataset.name;
  if (biomeName === "Custom" || !biomeName) {
    toast(t("Please fill in the biome name"), "error");
    return;
  }

  openURL(`https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(biomeName)}`);
}

function toggleLegend(): void {
  const getItems = () => {
    const statistics = biomesCollectStatistics();
    return options.map.biomes
      .filter(({ i }) => statistics[i].cells)
      .sort((a, b) => statistics[b.i].area - statistics[a.i].area)
      .map(({ i, color, name }): LegendItem => [i, color, name]);
  };
  LegendBoxes.toggle(LEGEND_NAME, getItems, t("No biomes to show"));
}

function togglePercentageMode(): void {
  const body = ensureEl("biomesBody");
  if (body.dataset.type === "absolute") {
    body.dataset.type = "percentage";
    const totalCells = +ensureEl("biomesFooterCells").innerHTML;
    const footerArea = ensureEl("biomesFooterArea");
    const totalArea = +footerArea.dataset.area!;
    const totalMapArea = +footerArea.dataset.mapArea!;
    const totalPopulation = +ensureEl("biomesFooterPopulation").dataset.population!;

    body.querySelectorAll<HTMLElement>(":scope > div:not([data-water])").forEach(el => {
      el.querySelector(".biomeCells")!.innerHTML = `${rn((+el.dataset.cells! / totalCells) * 100)}%`;
      el.querySelector(".biomeArea")!.innerHTML = `${rn((+el.dataset.area! / totalArea) * 100)}%`;
      el.querySelector(".biomePopulation")!.innerHTML = `${rn((+el.dataset.population! / totalPopulation) * 100)}%`;
    });

    // update footer to show land percentage of total map
    footerArea.innerHTML = `${rn((totalArea / totalMapArea) * 100)}%`;
  } else {
    body.dataset.type = "absolute";
    biomesTable.refresh();
  }
}

function addCustomBiome(): void {
  try {
    Biomes.add("Custom", getRandomColor(), 50);
  } catch {
    toast(t("Maximum number of biomes reached (255), data cleansing is required"), "error");
    return;
  }

  currentBiomeStatistics = biomesCollectStatistics();
  biomesTable.refresh();
}

function promptBiomeRemoval(el: HTMLElement): void {
  const biome = +el.closest<HTMLElement>(".biomes")!.dataset.id!;
  const cells = biomesCollectStatistics()[biome].cells;
  if (!cells) {
    Biomes.remove(biome);
    refreshBiomesEditor();
    return;
  }

  Dialog.confirm({
    title: t("Remove"),
    message: [
      t("Are you sure you want to remove the biome?"),
      t("Its cells ({{cells}}) will get other biomes by the biome rules", { cells }),
      t("This action cannot be reverted")
    ].join("<br>"),
    confirm: t("Remove"),
    onConfirm: () => {
      Biomes.remove(biome);
      Layers.draw("biomes");
      regeneratePopulation();
      if (findEl(dialogId)) refreshBiomesEditor();
    }
  });
}

function downloadBiomesData(): void {
  const unit =
    options.map.units.area.unit === "square" ? `${options.map.units.distance.unit}2` : options.map.units.area.unit;
  const { scale, urbanization } = options.map.units.population;
  const statistics = biomesCollectStatistics();
  const rows = options.map.biomes
    .filter(biome => !biome.removed)
    .map(biome => {
      const { cells, area, rural, urban } = statistics[biome.i];
      const population = rn(rural * scale + urban * scale * urbanization.rate);
      return [
        biome.i,
        biome.name,
        biome.color,
        biome.types?.join(" ") ?? "",
        `${biome.habitability}%`,
        biome.development ?? 0,
        cells,
        getArea(area),
        population
      ];
    });
  Csv.download(
    "Biomes",
    CSV_COLUMNS.map(column => (column === "Area" ? `Area ${unit}` : column)),
    rows
  );
}

function openPaintEditor(): void {
  Layers.show("biomes");
  void Controllers.PaintEditor.open({
    title: t("Paint Biomes"),
    parentDialogId: dialogId,
    onClose: open,
    items: options.map.biomes
      .filter(biome => !biome.removed && !Biomes.is(biome.i, "water"))
      .map(biome => ({ id: biome.i, name: biome.name, color: biome.color })),
    getValue: cell => pack.cells.biome[cell],
    filterCell: cell => isLand(cell, pack),
    onApply: applyBiomesChange
  });
}

function applyBiomesChange(changes: ReadonlyMap<number, number>): void {
  for (const [biome, cells] of groupByValue(changes)) Biomes.setCells(biome, cells);
  if (changes.size) {
    Layers.draw("biomes");
    if (findEl(dialogId)) refreshBiomesEditor();
  }
}

function restoreInitialBiomes(): void {
  Biomes.restore();
  Layers.draw("biomes");
  regeneratePopulation();
  refreshBiomesEditor();
}

function redefineBiomes(): void {
  Biomes.define();
  Layers.draw("biomes");
  regeneratePopulation();
  if (findEl(dialogId)) refreshBiomesEditor();
}

function closeBiomesEditor(): void {
  currentBiomeStatistics = [];
  Dialog.destroy("biomesEditor");
  Dialog.close("biomeRulesEditor");
}

function regeneratePopulation(): void {
  Population.regenerate();
  States.collectStatistics();
  Layers.draw("population", "goods");
}

function biomeChangeDevelopment(el: HTMLInputElement): void {
  const biome = options.map.biomes[+el.closest<HTMLElement>(".biomes")!.dataset.id!];
  const points = Math.round(+el.value);
  if (points >= -50 && points <= 50) Biomes.setDevelopment(biome.i, points);
  el.value = String(biome.development ?? 0); // an invalid value goes back
}

/** Update existing biomes from a CSV in the export format */
async function uploadBiomesCsv(text: string): Promise<void> {
  const find = (id: number) =>
    options.map.biomes[id] && !options.map.biomes[id].removed ? options.map.biomes[id] : undefined;
  const updated = await Controllers.CsvUpload.update(
    text,
    CSV_COLUMNS,
    { find, units: ["Area"], text: ["Biome"] },
    (id, row) => {
      const biome = find(id)!;
      row.apply("Biome", name => Biomes.rename(biome.i, name), biome.name);
      row.apply("Color", color => Biomes.recolor(biome.i, color), biome.color);
      row.apply(
        "Types",
        types => Biomes.setTypes(biome.i, types.split(" ").filter(Boolean) as BiomeType[]),
        biome.types?.join(" ") ?? ""
      );
      row.apply(
        "Habitability",
        value => Biomes.setHabitability(biome.i, Number.parseFloat(value)),
        `${biome.habitability}%`
      );
      row.apply("Development", value => Biomes.setDevelopment(biome.i, +value), biome.development ?? 0);
    }
  );
  if (!updated) return;

  Layers.draw("biomes");
  refreshBiomesEditor();
}

export const BiomesEditor = { open, exportCsv: downloadBiomesData };
