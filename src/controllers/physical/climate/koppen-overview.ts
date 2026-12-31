// Köppen classes overview: the standard classes with the land and people each has on the Map. Nothing here is edited

import { select, sum } from "d3";
import { Controllers } from "@/controllers";
import { KOPPEN_CLASSES, KOPPEN_CODES, type KoppenClass } from "@/data/koppen";
import { Koppen } from "@/model/physical/climate/koppen";
import { getArea, getAreaUnit } from "@/model/units";
import { Layers } from "@/renderers/layers/layers";
import { LegendBoxes } from "@/renderers/layers/legend/legend-boxes";
import { Csv } from "@/services/io/csv";
import { Dialog } from "@/ui/dialog/dialog";
import { applyLineHighlighting } from "@/ui/dialog/highlighting";
import { bindColumnSorting, sortDataByColumns } from "@/ui/dialog/sorting";
import {
  type EditorColumn,
  getRowId,
  initColumnVisibility,
  initEditorTable,
  renderEditorHeader,
  renderEditorPagination,
  type TableView
} from "@/ui/dialog/table";
import { openURL } from "@/utils/common-utils";
import { SEA_LEVEL } from "@/utils/height-utils";
import { t } from "@/utils/i18n";
import { ensureEl } from "@/utils/node-utils";
import { rn, si } from "@/utils/number-utils";

const DIALOG_ID = "koppenOverview";
const POSITION = { my: "right top", at: "right-10 top+10", of: "svg" };
const CSV_COLUMNS = ["Class", "Name", "Color", "Cells", "Area", "Population"];

/** a class with what it has on the Map; `i` is its place in the standard list, from 1, as in the layer's path ids */
interface Row {
  i: number;
  code: KoppenClass;
  cells: number;
  area: number;
  population: number;
}

const COLUMNS: EditorColumn<Row>[] = [
  { key: "class", label: t("Climate"), width: "26em", permanent: true, sortBy: row => row.i },
  { key: "cells", label: t("Cells"), width: "5em", sortBy: row => row.cells },
  { key: "area", label: t("Area"), width: "7em", sortBy: row => row.area, defaultSort: "desc" },
  { key: "population", label: t("Population"), width: "6.2em", sortBy: row => row.population },
  { key: "wiki", width: "1.4em", permanent: true }
];

// the article of each class, by the start of its code
const WIKI_PAGES: [RegExp, string][] = [
  [/^Af/, "Tropical_rainforest_climate"],
  [/^Am/, "Tropical_monsoon_climate"],
  [/^Aw/, "Tropical_savanna_climate"],
  [/^BW/, "Desert_climate"],
  [/^BS/, "Semi-arid_climate"],
  [/^Cs/, "Mediterranean_climate"],
  [/^C[wf]a/, "Humid_subtropical_climate"],
  [/^Cw/, "Subtropical_highland_climate"],
  [/^Cf/, "Oceanic_climate"],
  [/^D.[ab]/, "Humid_continental_climate"],
  [/^D/, "Subarctic_climate"],
  [/^ET/, "Tundra_climate"],
  [/^EF/, "Ice_cap_climate"]
];

class KoppenOverviewController {
  private isPercentage = false;

  private readonly table = initEditorTable<Row>({
    dialogId: DIALOG_ID,
    getData: () => sortDataByColumns(DIALOG_ID, this.collect(), COLUMNS),
    onUpdate: view => this.render(view)
  });

  open(): void {
    if (options.app.mode) return;
    Dialog.closeAll(`#${DIALOG_ID}, .stable`);
    Layers.show("koppen");
    Layers.hide("biomes", "states", "cultures", "religions", "provinces");

    Dialog.destroy(DIALOG_ID);
    ensureEl("dialogs").insertAdjacentHTML(
      "beforeend",
      /* html */ `<div id="${DIALOG_ID}" class="dialog stable editorDialog">
        ${renderEditorHeader({ dialogId: DIALOG_ID, columns: COLUMNS })}
        <div id="${DIALOG_ID}Body" class="table"></div>
        <div id="${DIALOG_ID}Footer" class="totalLine">
          <div style="margin-left: 12px">
            ${t("Köppen classes")}:&nbsp;<span id="${DIALOG_ID}Classes">0</span>
          </div>
          <div data-col="cells" data-tip="${t("Number of land cells")}" style="margin-left: 12px">
            ${t("Cells")}:&nbsp;<span id="${DIALOG_ID}Cells">0</span>
          </div>
          <div data-col="area" data-tip="${t("Total land area")}" style="margin-left: 12px">
            ${t("Land area")}:&nbsp;<span id="${DIALOG_ID}Area">0</span>
          </div>
          <div data-col="population" data-tip="${t("Total population")}" style="margin-left: 12px">
            ${t("Population")}:&nbsp;<span id="${DIALOG_ID}Population">0</span>
          </div>
        </div>
        <div class="editorToolbar">
          <button id="${DIALOG_ID}Refresh" data-tip="${t("Refresh")}" class="icon-cw"></button>
          <button id="${DIALOG_ID}Style" data-tip="${t("Edit style in Style Editor")}" class="icon-adjust"></button>
          <button id="${DIALOG_ID}Legend" data-tip="${t("Toggle Legend box")}" class="icon-list-bullet"></button>
          <button id="${DIALOG_ID}Percentage" data-tip="${t("Toggle percentage / absolute values views")}" class="icon-percent"></button>
          <button id="${DIALOG_ID}Export" data-tip="${t("Save data as a CSV file")}" class="icon-download"></button>
        </div>
      </div>`
    );
    initColumnVisibility({
      dialogId: DIALOG_ID,
      columns: COLUMNS,
      onUpdate: () => Dialog.update(DIALOG_ID, { width: "fit-content", position: POSITION })
    });
    bindColumnSorting(DIALOG_ID, this.table.reset);
    applyLineHighlighting(DIALOG_ID, ({ cellId }) =>
      pack.cells.h[cellId] < SEA_LEVEL ? undefined : KOPPEN_CODES.indexOf(Koppen.getClass(cellId)) + 1
    );

    const body = ensureEl(`${DIALOG_ID}Body`);
    body.addEventListener("click", this.click);
    body.addEventListener("mouseover", this.highlight);
    body.addEventListener("mouseleave", this.unhighlight);
    ensureEl(`${DIALOG_ID}Refresh`).addEventListener("click", this.table.refresh);
    ensureEl(`${DIALOG_ID}Style`).addEventListener("click", () => void Controllers.StyleEditor.open("koppen"));
    ensureEl(`${DIALOG_ID}Legend`).addEventListener("click", this.toggleLegend);
    ensureEl(`${DIALOG_ID}Percentage`).addEventListener("click", this.togglePercentage);
    ensureEl(`${DIALOG_ID}Export`).addEventListener("click", this.download);

    this.table.reset();
    Dialog.open(DIALOG_ID, {
      title: t("Köppen Classes Overview"),
      width: "fit-content",
      position: POSITION,
      onRefresh: this.table.refresh,
      onClose: () => {
        this.unhighlight();
        Dialog.destroy(DIALOG_ID);
      }
    });
  }

  private render(view: TableView<Row>): void {
    const unit = ` ${getAreaUnit()}`;
    const total = this.getTotal(view.all);
    const share = (value: number, of: number) => `${of ? rn((value / of) * 100) : 0}%`;
    const shown = (value: number, of: number, text: string) => (this.isPercentage ? share(value, of) : text);

    ensureEl(`${DIALOG_ID}Body`).innerHTML = view.rows
      .map(({ i, code, cells, area, population }) => {
        const { name, color } = KOPPEN_CLASSES[code];
        return /* html */ `<div class="states" data-id="${i}">
          <div data-col="class" style="gap: .3em">
            <fill-box fill="${color}" disabled></fill-box>
            <b style="width: 2.4em">${code}</b>
            <span>${name}</span>
          </div>
          <div data-col="cells" class="hide"><span data-tip="${t("Number of cells")}" class="icon-check-empty"></span>${shown(cells, total.cells, String(cells))}</div>
          <div data-col="area" class="hide"><span data-tip="${t("Area")}" class="icon-map-o" style="padding-right: 2px"></span>${shown(area, total.area, si(area) + unit)}</div>
          <div data-col="population" class="hide"><span data-tip="${t("Total population")}" class="icon-male"></span>${shown(population, total.population, si(population))}</div>
          <span data-col="wiki" data-tip="${t("Open Wikipedia article about the climate")}" class="icon-info-circled pointer"></span>
        </div>`;
      })
      .join("");

    const mapArea = getArea(sum(pack.cells.area));
    ensureEl(`${DIALOG_ID}Classes`).textContent = t("{{shown}} of {{total}}", {
      shown: view.all.filter(row => row.cells).length,
      total: view.all.length
    });
    ensureEl(`${DIALOG_ID}Cells`).textContent = String(total.cells);
    ensureEl(`${DIALOG_ID}Area`).textContent = shown(total.area, mapArea, si(total.area) + unit);
    ensureEl(`${DIALOG_ID}Population`).textContent = si(total.population);
    renderEditorPagination(ensureEl(`${DIALOG_ID}Footer`), view, this.table.goto);
    Dialog.update(DIALOG_ID, { width: "fit-content", position: POSITION });
  }

  /** every class of the standard with its land cells, area and people */
  private collect(): Row[] {
    const { cells, burgs } = pack;
    const { scale, urbanization } = options.map.units.population;
    const rows = KOPPEN_CODES.map((code, index): Row => ({ i: index + 1, code, cells: 0, area: 0, population: 0 }));

    for (const cellId of cells.i) {
      if (cells.h[cellId] < SEA_LEVEL) continue;
      const row = rows[KOPPEN_CODES.indexOf(Koppen.getClass(cellId))];
      row.cells++;
      row.area += cells.area[cellId];
      const urban = cells.burg[cellId] ? (burgs[cells.burg[cellId]].population ?? 0) * urbanization.rate : 0;
      row.population += (cells.pop[cellId] + urban) * scale;
    }

    for (const row of rows) {
      row.area = getArea(row.area);
      row.population = rn(row.population);
    }
    return rows;
  }

  private getTotal(rows: Row[]): Pick<Row, "cells" | "area" | "population"> {
    const total = { cells: 0, area: 0, population: 0 };
    for (const row of rows) {
      total.cells += row.cells;
      total.area += row.area;
      total.population += row.population;
    }
    return total;
  }

  private click = (event: Event): void => {
    const target = event.target as HTMLElement;
    if (!target.classList.contains("icon-info-circled")) return;
    const code = KOPPEN_CODES[getRowId(target) - 1];
    const page = WIKI_PAGES.find(([pattern]) => pattern.test(code))?.[1];
    if (page) openURL(`https://en.wikipedia.org/wiki/${page}`);
  };

  private highlighted = 0;

  // outline the class of the hovered line on the layer
  private highlight = (event: Event): void => {
    const id = getRowId(event.target as HTMLElement);
    if (id === this.highlighted) return;
    this.unhighlight();
    if (id < 1) return;
    this.highlighted = id;
    select(Layers.get("koppen").find())
      .select(`#koppen${id}`)
      .raise()
      .attr("stroke", "#cd4c11")
      .attr("stroke-width", 2);
  };

  private unhighlight = (): void => {
    if (!this.highlighted) return;
    select(Layers.get("koppen").find())
      .select(`#koppen${this.highlighted}`)
      .attr("stroke", null)
      .attr("stroke-width", null);
    this.highlighted = 0;
  };

  private toggleLegend = (): void => {
    LegendBoxes.toggleKoppen();
  };

  private togglePercentage = (): void => {
    this.isPercentage = !this.isPercentage;
    this.table.refresh();
  };

  private download = (): void => {
    const unit =
      options.map.units.area.unit === "square" ? `${options.map.units.distance.unit}2` : options.map.units.area.unit;
    const rows = this.collect().map(({ code, cells, area, population }) => {
      const { name, color } = KOPPEN_CLASSES[code];
      return [code, name, color, cells, area, population];
    });
    Csv.download(
      "Koppen classes",
      CSV_COLUMNS.map(column => (column === "Area" ? `Area ${unit}` : column)),
      rows
    );
  };
}

export const KoppenOverview = new KoppenOverviewController();
