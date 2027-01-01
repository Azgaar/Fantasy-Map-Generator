// Plates editor: the tectonic plates of the Map, moved and turned on it or in the table. Nothing on the Map changes until
// the edit is applied: to the plates alone (Keep), or to the land and its data as in the Heightmap Editor (Risk, Erase)

import { type D3DragEvent, drag, select, sum } from "d3";
import { Controllers } from "@/controllers";
import { HeightmapUpdate, type HeightmapUpdateMode } from "@/controllers/physical/heightmap/heightmap-update";
import { type PlateStats, Plates } from "@/model/physical/tectonics/map-plates";
import type { BorderType } from "@/model/physical/tectonics/plate-borders";
import { PlateDraft } from "@/model/physical/tectonics/plate-draft";
import { getArea, getAreaUnit } from "@/model/units";
import { getArrowUnit, getPlateArrows, getPlateColor } from "@/renderers/layers/draw-plates";
import { Layers } from "@/renderers/layers/layers";
import { getDrift, MIN_SPEED } from "@/renderers/tectonic-plates";
import { Services } from "@/services";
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
import { toast } from "@/ui/toasts";
import { SEA_LEVEL } from "@/utils/height-utils";
import { t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { minmax, rn, si } from "@/utils/number-utils";

const DIALOG_ID = "platesEditor";
const HANDLES_ID = "plateHandles";
const MIN_LAND_CELLS = 200; // as in the Heightmap Editor
const PLATES = { min: 3, max: 20 }; // as in the Tectonics generator
const MIN_SPLIT_CELLS = 20;
const POSITION = { my: "right top", at: "right-10 top+10", of: "svg" };
const BORDER_LABELS: Record<BorderType, string> = {
  colliding: t("Colliding"),
  parting: t("Parting"),
  sliding: t("Sliding")
};
const BORDER_TYPES = Object.keys(BORDER_LABELS) as BorderType[];

type HandleDrag = D3DragEvent<SVGCircleElement, unknown, unknown>;
type Handle = { plate: number; part: "plate" | "tip"; x: number; y: number };

/** `i` is the plate's number, from 1, as in the layer's path ids */
type Row = PlateStats & { i: number };

const getBorderShare = ({ borders }: PlateStats, type: BorderType) =>
  rn((borders[type] / (sum(Object.values(borders)) || 1)) * 100);
const getLandShare = ({ landCells, cells }: PlateStats) => rn((landCells / (cells || 1)) * 100);
const getPlateArea = ({ cells }: PlateStats) => getArea(cells * grid.spacing ** 2);
const getBearing = ({ angle }: PlateStats) => (((rn((angle * 180) / Math.PI) + 90) % 360) + 360) % 360; // clockwise from north

const COLUMNS: EditorColumn<Row>[] = [
  { key: "plate", label: t("Plate"), width: "6em", permanent: true, sortBy: row => row.i },
  { key: "area", label: t("Area"), width: "7em", sortBy: getPlateArea, defaultSort: "desc" },
  { key: "land", label: t("Land"), width: "4.5em", sortBy: getLandShare },
  { key: "direction", label: t("Direction"), width: "6.5em", sortBy: getBearing },
  { key: "speed", label: t("Speed"), width: "5.8em", sortBy: row => row.speed },
  ...BORDER_TYPES.map(
    (type): EditorColumn<Row> => ({
      key: type,
      label: BORDER_LABELS[type],
      width: "6em",
      sortBy: row => getBorderShare(row, type)
    })
  ),
  { key: "split", width: "1.4em", permanent: true },
  { key: "merge", width: "1.4em", permanent: true }
];

class PlatesEditorController {
  private draft: PlateDraft | null = null;
  private highlighted = 0;
  private frame = 0; // the redraw waiting for the next one
  private unsubscribe: (() => void) | null = null;

  private readonly table = initEditorTable<Row>({
    dialogId: DIALOG_ID,
    getData: () =>
      sortDataByColumns(
        DIALOG_ID,
        Plates.getStats().map((plate, index) => ({ ...plate, i: index + 1 })),
        COLUMNS
      ),
    onUpdate: view => this.render(view)
  });

  open(): void {
    if (options.app.mode) return;
    if (findEl("canvas3d")) {
      toast(t("Switch to the 2D map first"), "warn");
      return;
    }
    if (Dialog.isOpen(DIALOG_ID) && this.draft?.isFor(grid)) {
      Layers.show("plates");
      Dialog.open(DIALOG_ID); // the edits stay
      ensureEl(DIALOG_ID).closest(".dialog-window")?.classList.remove("dialog-minimized");
      return;
    }
    Dialog.closeAll(`#${DIALOG_ID}, .stable`);
    this.close();
    Dialog.destroy(DIALOG_ID);
    ensureEl("dialogs").insertAdjacentHTML(
      "beforeend",
      /* html */ `<div id="${DIALOG_ID}" class="dialog stable editorDialog">
        <style>
          #${DIALOG_ID} .border::before {
            content: "";
            display: inline-block;
            width: 1.2em;
            height: 3px;
            margin-right: 4px;
            vertical-align: middle;
            background: var(--border-color);
          }
          #${DIALOG_ID} input[type="number"] { width: 3.6em; }
        </style>
        ${renderEditorHeader({ dialogId: DIALOG_ID, columns: COLUMNS })}
        <div id="${DIALOG_ID}Body" class="table"></div>
        <div id="${DIALOG_ID}Footer" class="totalLine"></div>
        <div style="margin: .3em 4px">${t("Drag a dot to move the plate, drag an arrow tip to change its drift")}</div>
        <div class="editorToolbar">
          <button id="${DIALOG_ID}Apply" data-tip="${t("Apply the changes")}" class="icon-check"></button>
          <button id="${DIALOG_ID}Restore" data-tip="${t("Drop the changes that are not applied yet")}" class="icon-ccw"></button>
          <button id="${DIALOG_ID}Style" data-tip="${t("Edit style in Style Editor")}" class="icon-adjust"></button>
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
    applyLineHighlighting(DIALOG_ID, ({ cellId }) => Plates.getShown().plateOf[pack.cells.g[cellId]] + 1);

    const body = ensureEl(`${DIALOG_ID}Body`);
    body.addEventListener("mouseover", event => this.highlight(getRowId(event.target as HTMLElement)));
    body.addEventListener("mouseleave", () => this.highlight(0));
    body.addEventListener("change", this.changeDrift);
    body.addEventListener("click", this.changeCount);
    ensureEl(`${DIALOG_ID}Apply`).addEventListener("click", this.askMode);
    ensureEl(`${DIALOG_ID}Restore`).addEventListener("click", this.restart);
    ensureEl(`${DIALOG_ID}Style`).addEventListener("click", () => void Controllers.StyleEditor.open("plates"));
    ensureEl(`${DIALOG_ID}Export`).addEventListener("click", this.download);

    this.startDraft();
    Layers.show("plates");
    this.table.reset();
    this.redraw();
    this.unsubscribe = Layers.subscribe(() => this.drawHandles());
    Dialog.open(DIALOG_ID, {
      title: t("Plates Editor"),
      width: "fit-content",
      position: POSITION,
      onRefresh: () => (this.draft?.isFor(grid) ? this.table.refresh() : this.restart()),
      closeOnEscape: false,
      beforeClose: this.confirmClose,
      onClose: () => {
        this.close();
        Dialog.destroy(DIALOG_ID);
      }
    });
  }

  private render(view: TableView<Row>): void {
    const unit = getAreaUnit();
    const canSplit = ({ cells }: Row) => view.all.length < PLATES.max && cells >= MIN_SPLIT_CELLS;
    const canMerge = view.all.length > PLATES.min;
    ensureEl(`${DIALOG_ID}Body`).innerHTML = view.rows
      .map(row => {
        const borders = BORDER_TYPES.map(type => `<div data-col="${type}">${getBorderShare(row, type)}%</div>`);
        return /* html */ `<div class="states" data-id="${row.i}">
          <div data-col="plate" style="gap: .3em">
            <fill-box fill="${getPlateColor(row.i - 1)}" disabled></fill-box>
            <span>${t("Plate")} ${row.i}</span>
          </div>
          <div data-col="area">${si(getPlateArea(row))} ${unit}</div>
          <div data-col="land" data-tip="${t("Share of the plate above the sea")}">${getLandShare(row)}%</div>
          <div data-col="direction" data-tip="${t("Direction of the drift in degrees, clockwise from north")}" style="gap: .4em">
            <span style="display: inline-block; font-size: 1.5em; line-height: 0.7; transform: rotate(${getBearing(row) - 90}deg)">→</span>
            <input type="number" data-field="direction" min="0" max="359" step="1" value="${getBearing(row)}" />
          </div>
          <div data-col="speed" data-tip="${t("Speed of the drift, 100 is the fastest")}">
            <input type="number" data-field="speed" min="${MIN_SPEED * 100}" max="100" step="1" value="${rn(row.speed * 100)}" />
          </div>
          ${borders.join("")}
          <span data-col="split" data-tip="${t("Split the plate in two. The halves drift alike until you change one of them")}" class="icon-layer-group ${canSplit(row) ? "pointer" : "placeholder"}"></span>
          <span data-col="merge" data-tip="${t("Merge the plate into the one it has the longest border with")}" class="icon-trash-empty ${canMerge ? "pointer" : "placeholder"}"></span>
        </div>`;
      })
      .join("");

    const totals = BORDER_TYPES.map(type => sum(view.all, row => row.borders[type]));
    const total = sum(totals) || 1;
    ensureEl(`${DIALOG_ID}Footer`).innerHTML = [
      `<div style="margin-left: 4px">${t("Plates")}:&nbsp;${view.all.length}</div>`,
      ...BORDER_TYPES.map(
        (
          type,
          i
        ) => /* html */ `<div class="border" data-tip="${t("Share of all plate borders")}" style="margin-left: 12px; --border-color: ${styles.plates.options[type]}">
          ${BORDER_LABELS[type]}:&nbsp;${rn((totals[i] / total) * 100)}%
        </div>`
      )
    ].join("");
    renderEditorPagination(ensureEl(`${DIALOG_ID}Footer`), view, this.table.goto);
    Dialog.update(DIALOG_ID, { width: "fit-content", position: POSITION });
  }

  private startDraft(): void {
    this.draft = new PlateDraft(grid, Plates.get(), grid.cells.h, options.map.seed, options.map.graph);
    this.showDraft();
  }

  /** `heights` are slow to find on a large map, so a drag shows the last ones */
  private showDraft(heights = this.draft!.getHeights()): void {
    const { plateOf, plates } = this.draft!;
    Plates.showDraft({ plateOf, plates, heights });
  }

  /** drop the changes, or take the plates of a map that has changed */
  private restart = (): void => {
    this.startDraft();
    this.redraw();
    this.table.refresh();
  };

  private commit(): void {
    this.showDraft();
    this.redraw();
    this.table.refresh();
  }

  /** closed by the user, it asks about the changes; along with other dialogs it just closes */
  private confirmClose = (byUser: boolean): boolean => {
    if (!byUser || !this.draft?.isChanged) return true;
    Dialog.confirm({
      id: `${DIALOG_ID}Discard`,
      title: t("Discard edits"),
      message: t("The edits not applied yet will be discarded. Apply them first to keep them"),
      confirm: t("Discard"),
      onConfirm: () => {
        this.draft = null;
        Dialog.close(DIALOG_ID);
      }
    });
    return false;
  };

  private close(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.highlighted = 0;
    this.draft = null;
    Plates.showDraft(null);
    findEl(HANDLES_ID)?.remove();
    if (Layers.isOn("plates")) Layers.draw("plates");
  }

  private redraw(): void {
    const { highlighted } = this;
    this.highlighted = 0;
    if (Layers.isOn("plates")) Layers.draw("plates");
    this.highlight(highlighted);
    this.drawHandles();
    for (const button of ["Apply", "Restore"])
      ensureEl<HTMLButtonElement>(`${DIALOG_ID}${button}`).disabled = !this.draft!.isChanged;
  }

  /** the dots and tips of the arrows can be taken hold of, the rest of the map is panned as always */
  private drawHandles(): void {
    if (!Layers.isOn("plates")) {
      findEl(HANDLES_ID)?.remove();
      return;
    }
    if (!findEl(HANDLES_ID)) {
      Layers.get("controls")
        .getEl()
        .insertAdjacentHTML(
          "beforeend",
          /* html */ `<g id="${HANDLES_ID}" fill="transparent" stroke="none"><style>#${HANDLES_ID} circle { r: calc(9 * var(--px)); pointer-events: all; }</style></g>`
        );
    }
    const handles = getPlateArrows().flatMap((arrow, plate): Handle[] =>
      arrow
        ? [
            { plate, part: "plate", x: arrow.x, y: arrow.y },
            { plate, part: "tip", x: arrow.tipX, y: arrow.tipY }
          ]
        : []
    );
    select(`#${HANDLES_ID}`)
      .selectAll<SVGCircleElement, Handle>("circle")
      .data(handles, ({ plate, part }) => `${part}${plate}`)
      .join(enter =>
        enter
          .append("circle")
          .attr("cursor", ({ part }) => (part === "tip" ? "crosshair" : "move"))
          .attr("data-tip", ({ part }) =>
            part === "tip" ? t("Drag to change the drift") : t("Drag to move the plate")
          )
          .call(
            drag<SVGCircleElement, Handle>()
              .container(() => ensureEl<HTMLElement>(HANDLES_ID) as unknown as SVGGElement) // steady under a moving handle
              .on("start", this.dragHandle)
          )
      )
      .attr("cx", ({ x }) => x)
      .attr("cy", ({ y }) => y);
  }

  private dragHandle = (event: HandleDrag, { plate, part }: Handle): void => {
    const draft = this.draft!;
    const arrow = getPlateArrows()[plate]!;
    const heights = Plates.getShown().heights as Uint8Array;
    let [x, y] = [event.x, event.y]; // of the last redraw
    let isMoved = false;

    const update = (toX: number, toY: number) => {
      this.frame = 0;
      if (this.draft !== draft) return; // closed in the middle of the drag
      if (part === "tip") draft.setDrift(plate, getDrift(arrow, toX, toY, getArrowUnit()));
      else draft.move(plate, toX - x, toY - y);
      [x, y] = [toX, toY];
      this.showDraft(heights);
      this.redraw();
    };
    event.on("drag", (moved: HandleDrag) => {
      isMoved = true;
      cancelAnimationFrame(this.frame);
      this.frame = requestAnimationFrame(() => update(moved.x, moved.y));
    });
    event.on("end", (moved: HandleDrag) => {
      cancelAnimationFrame(this.frame);
      if (!isMoved || this.draft !== draft) return;
      update(moved.x, moved.y);
      this.commit();
    });
  };

  /** split or merge the plate of the clicked line */
  private changeCount = (event: Event): void => {
    const button = (event.target as HTMLElement).closest(".icon-layer-group.pointer, .icon-trash-empty.pointer");
    if (!button) return;
    const plate = getRowId(button as HTMLElement) - 1;
    if (button.classList.contains("icon-layer-group")) this.draft!.split(plate);
    else this.draft!.merge(plate);
    this.commit();
  };

  private changeDrift = (event: Event): void => {
    const input = event.target as HTMLInputElement;
    const plate = getRowId(input) - 1;
    if (plate < 0 || Number.isNaN(input.valueAsNumber)) {
      this.table.refresh();
      return;
    }
    if (input.dataset.field === "speed")
      this.draft!.setDrift(plate, { speed: minmax(input.valueAsNumber / 100, MIN_SPEED, 1) });
    else this.draft!.setDrift(plate, { angle: (((input.valueAsNumber % 360) - 90) * Math.PI) / 180 });
    setTimeout(this.commitTyped); // once the focus has moved on
  };

  /** the table is rendered anew, so the focus is put back */
  private commitTyped = (): void => {
    if (!this.draft) return;
    const focused = document.activeElement as HTMLElement;
    const { field } = focused.dataset;
    const row = getRowId(focused);
    this.commit();
    if (!field || row < 0) return;
    ensureEl(`${DIALOG_ID}Body`)
      .querySelector<HTMLInputElement>(`[data-id="${row}"] [data-field="${field}"]`)
      ?.select();
  };

  private askMode = (): void => {
    Dialog.message({
      title: t("Apply Plates"),
      message: /* html */ `<p style="margin-top: 0">${t("Keep changes the plates only: the land and all the data stay as they are.")}</p>
        <p>${t("Risk reshapes the land by the plates and restores the data as much as possible, but it can cause unpredictable errors.")}</p>
        <p>${t("Erase reshapes the land by the plates and generates all the data anew.")}</p>
        <p>${t("Plates of maps made without the Tectonics generator are a guess, so their land may change in a less realistic way.")}</p>
        <p>${t("Please {{- save}} before changing the land!", {
          save: `<span id="platesSave" style="cursor: pointer; text-decoration: underline">${t("save the map")}</span>`
        })}</p>`,
      width: "28em",
      buttons: [
        { label: t("Erase"), onClick: () => this.rebuild("erase") },
        { label: t("Keep"), onClick: () => this.keep() },
        { label: t("Risk"), onClick: () => this.rebuild("risk") },
        { label: t("Cancel") }
      ]
    });
    ensureEl("platesSave").addEventListener("click", () => Services.Save.toMachine());
  };

  private keep(): void {
    if (!this.draft) return;
    Plates.set(grid, this.draft);
    this.restart();
    toast(t("Plates are changed"), "success");
  }

  private rebuild(mode: Exclude<HeightmapUpdateMode, "keep">): boolean {
    if (!this.draft) return true;
    const { plateOf, plates } = this.draft;
    const heights = this.draft.getHeights();
    if (heights.filter(height => height >= SEA_LEVEL).length < MIN_LAND_CELLS) {
      toast(t("Insufficient land area. There should be at least 200 land cells!"), "error");
      return false;
    }

    if (findEl("canvas3d")) void Controllers.View3d.enterStandard();
    const layers = Layers.state.active;
    Dialog.closeAll();
    Layers.set([]);
    HeightmapUpdate.clearDrawing(mode);
    void HeightmapUpdate.apply(mode, {
      heights,
      previousHeights: grid.cells.h,
      erosion: true,
      plates: { plateOf, plates },
      layers
    });
    return true;
  }

  /** deepen the colour of the hovered plate on the layer */
  private highlight(id: number): void {
    if (id === this.highlighted) return;
    const layer = select(Layers.get("plates").find());
    if (this.highlighted) layer.select(`#plate${this.highlighted}`).attr("fill-opacity", null);
    if (id > 0) layer.select(`#plate${id}`).attr("fill-opacity", 0.7);
    this.highlighted = Math.max(id, 0);
  }

  private download = (): void => {
    const rows = this.table
      .view()
      .all.map(row => [
        row.i,
        getPlateArea(row),
        getLandShare(row),
        getBearing(row),
        rn(row.speed * 100),
        ...BORDER_TYPES.map(type => getBorderShare(row, type))
      ]);
    const headers = ["Id", `Area (${getAreaUnit()})`, "Land %", "Direction °", "Speed"];
    Csv.download("Plates", [...headers, "Colliding %", "Parting %", "Sliding %"], rows);
  };
}

export const PlatesEditor = new PlatesEditorController();
