import "@/ui/elements/fill-box";
import { Pack } from "@/model/graph/pack-generator";
import {
  openPaintOverlay,
  type PaintOverlayCell,
  removePaintOverlay,
  removePaintOverlayCells,
  updatePaintOverlay
} from "@/renderers/overlays/paint-overlay";
import type { Point } from "@/types/global";
import { Dialog } from "@/ui/dialog/dialog";

import type { FillBoxElement } from "@/ui/elements/fill-box";
import { MapBrush } from "@/ui/map/map-brush";
import { clearMainTip, tip } from "@/ui/tooltips";
import { t } from "@/utils/i18n";
import { ensureEl } from "@/utils/node-utils";

interface PaintEditorItem {
  id: number;
  name: string;
  color: string;
  lock?: boolean;
}

interface CommonPaintEditorOptions {
  title: string;
  parentDialogId: string;
  onClose: () => void;
  items: readonly PaintEditorItem[];
  controls?: HTMLElement;
  preview?: (changes: ReadonlyMap<number, readonly number[]>) => void;
  canApply?: () => boolean;
  dontOverrideControl?: boolean;
  landOnlyControl?: boolean;
  keepOrder?: boolean; // list the items as given, not by name
}

export interface PaintEditorOptions extends CommonPaintEditorOptions {
  mode?: "single";
  getValue: (cell: number) => number;
  filterCell?: (cell: number, currentValue: number, nextValue: number) => boolean;
  onApply: (changes: ReadonlyMap<number, number>) => void;
}

interface MultiplePaintEditorOptions extends CommonPaintEditorOptions {
  mode: "multiple";
  getValue: (cell: number) => readonly number[];
  filterCell?: (cell: number, currentValues: readonly number[], nextValue: number) => boolean;
  onApply: (changes: ReadonlyMap<number, readonly number[]>) => void;
}

type OpenPaintEditorOptions = PaintEditorOptions | MultiplePaintEditorOptions;
type PaintChanges = Map<number, readonly number[]>;
type PaintHistoryEntry = Map<number, readonly number[] | undefined>;

interface PaintEditorState {
  options: OpenPaintEditorOptions;
  itemsById: ReadonlyMap<number, PaintEditorItem>;
  changes: PaintChanges;
  history: PaintHistoryEntry[];
  selectedId: number | undefined;
  finalized: boolean;
}

const dialogId = "paintEditor" as const;
const historyLimit = 100;
const defaultBrushRadius = 12;
const eraseAllValue = -1;

let state: PaintEditorState | null = null;
let brush: MapBrush | null = null;

function open(config: OpenPaintEditorOptions): void {
  if (options.app.mode) return;

  Dialog.close(config.parentDialogId);
  options.app.mode = "paint";

  brush = new MapBrush({
    id: "paintEditorBrush",
    label: `${t("Brush size")}:`,
    radius: defaultBrushRadius,
    onStart: startPainting,
    stampOnStart: false, // a plain click selects the painted item instead
    stampOnMove: true,
    onClick: selectPaintedItem,
    onMove: showCellTip
  });

  const items = config.keepOrder ? [...config.items] : sortItems(config.items);
  state = {
    options: config,
    itemsById: new Map(items.map(item => [item.id, item])),
    changes: new Map(),
    history: [],
    selectedId: items[0]?.id,
    finalized: false
  };

  try {
    renderDialog(config, items);
    renderItems(items);
    if (config.controls) ensureEl("paintEditorControls").append(config.controls);
    openPaintOverlay();
    addListeners();

    Dialog.open(dialogId, {
      title: config.title,
      position: config.controls ? {my:"left top", at:"left+10 top+10", of:"svg"} : { my: "right top", at: "right-10 top+10", of: "svg" },
      onClose: cancel
    });

    tip(t("Click to select, drag to paint. Shift + drag resizes the brush, Space + drag pans the map"), true);
  } catch (error) {
    close(config.onClose);
    throw error;
  }
}

function sortItems(items: readonly PaintEditorItem[]): PaintEditorItem[] {
  const pinned = items[0]?.id <= 0 ? items.slice(0, 1) : [];
  const sortable = items.slice(pinned.length).sort((a, b) => a.name.localeCompare(b.name));
  return [...pinned, ...sortable];
}

function renderDialog(options: OpenPaintEditorOptions, items: readonly PaintEditorItem[]): void {
  Dialog.destroy(dialogId);

  const selectedColor = items[0]?.color ?? "#ffffff";

  const dontOverrideControl = options.dontOverrideControl
    ? `<label data-tip="${t("Only paint cells whose current value is 0 (neutral)")}" style="display: flex; align-items: center"><input id="paintEditorDontOverride" class="checkbox native" type="checkbox">${t("Do not override existing")}</label>`
    : "";
  const landOnlyControl = options.landOnlyControl
    ? `<label style="display: flex; align-items: center"><input id="paintEditorLandOnly" class="checkbox native" type="checkbox" checked> ${t("Change land only")}</label>`
    : "";
  const html = /* html */ `<div id="${dialogId}" class="dialog" style="display: flex; flex-direction: column; gap: 0.6em">
    <div style="display: grid; gap: 0.5em;">
      <label style="display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 0.4em">${t("Paint")}: <select id="paintEditorSelect"></select><fill-box id="paintEditorFill" fill="${selectedColor}" size="1.4em" data-tip="${t("Selected paint color")}" disabled></fill-box></label>
      ${brush?.markup ?? ""}
    </div>
    <div id="paintEditorControls" style="display: flex; flex-direction: column; align-items: center; gap: 0.4em;">${dontOverrideControl}${landOnlyControl}</div>
    <div style="display: flex; gap: 0.4em;">
      <button id="paintEditorUndo" aria-label="${t("Undo")}" data-tip="${t("Undo the latest action")}" class="icon-ccw" disabled></button>
      <button id="paintEditorApply" aria-label="${t("Apply")}" data-tip="${t("Apply painted changes")}" class="icon-check"></button>
      <button id="paintEditorCancel" aria-label="${t("Cancel")}" data-tip="${t("Cancel painted changes")}" class="icon-cancel"></button>
    </div>
  </div>`;

  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);
}

function renderItems(items: readonly PaintEditorItem[]): void {
  const itemSelect = ensureEl<HTMLSelectElement>("paintEditorSelect");
  for (const item of items) {
    const option = document.createElement("option");
    option.value = String(item.id);
    option.textContent = item.name;
    itemSelect.appendChild(option);
  }
}

function updatePreview(cells: readonly number[]): void {
  const { changes, itemsById } = getState();
  const updates: PaintOverlayCell[] = [];
  const revertedCells: number[] = [];

  for (const cell of cells) {
    const values = changes.get(cell);
    if (values === undefined) revertedCells.push(cell);
    else updates.push({ cell, values: values.map(id => ({ id, color: itemsById.get(id)?.color ?? "#ffffff" })) });
  }

  updatePaintOverlay(pack, updates);
  removePaintOverlayCells(revertedCells);
  getState().options.preview?.(changes);
}

function addListeners(): void {
  ensureEl<HTMLSelectElement>("paintEditorSelect").addEventListener("change", handleItemChange);
  ensureEl("paintEditorUndo").addEventListener("click", undo);
  ensureEl("paintEditorApply").addEventListener("click", apply);
  ensureEl("paintEditorCancel").addEventListener("click", cancel);
  brush?.attach();
}

function handleItemChange(event: Event): void {
  selectItem(+(event.currentTarget as HTMLSelectElement).value);
}

function selectPaintedItem([x, y]: Point): void {
  const cell = Pack.findCell(x, y);
  if (cell === undefined) return;

  const value = getCurrentValues(cell).at(-1);
  if (value !== undefined) selectItem(value);
}

function startPainting(_point: Point, radius: number) {
  const historyEntry: PaintHistoryEntry = new Map();
  let recorded = false;

  return ([x, y]: Point) => {
    const found = radius > 5 ? Pack.findAll(x, y, radius) : [Pack.findCell(x, y)];
    const cells = found.filter((cell): cell is number => cell !== undefined);
    const selectedId = getState().selectedId;
    if (!cells.length || selectedId === undefined || !paintCells(cells, selectedId, historyEntry) || recorded) return;

    recordHistory(historyEntry);
    recorded = true;
  };
}

function showCellTip([x, y]: Point): void {
  const cell = Pack.findCell(x, y);
  if (cell === undefined) return;

  const { itemsById } = getState();
  const names = getCurrentValues(cell)
    .map(value => {
      const item = itemsById.get(value);
      if (!item) return undefined;
      return item.lock ? `${item.name} (${t("locked")})` : item.name;
    })
    .filter((name): name is string => Boolean(name));
  tip(names.join(", ") || t("No assignment"));
}

function selectItem(id: number): boolean {
  const activeState = getState();
  const item = activeState.itemsById.get(id);
  if (!item) return false;

  activeState.selectedId = id;
  ensureEl<HTMLSelectElement>("paintEditorSelect").value = String(id);
  ensureEl<FillBoxElement>("paintEditorFill").fill = item.color;
  return true;
}

function getBaseValues(cell: number): readonly number[] {
  const { options } = getState();
  return options.mode === "multiple" ? options.getValue(cell) : [options.getValue(cell)];
}

function getCurrentValues(cell: number): readonly number[] {
  return getState().changes.get(cell) ?? getBaseValues(cell);
}

function paintCells(cells: readonly number[], nextValue: number, historyEntry: PaintHistoryEntry): boolean {
  const { options, changes, itemsById } = getState();
  const isErase = options.mode === "multiple" && nextValue === eraseAllValue;
  const landOnly = options.landOnlyControl && ensureEl<HTMLInputElement>("paintEditorLandOnly").checked;
  const dontOverride =
    options.dontOverrideControl && ensureEl<HTMLInputElement>("paintEditorDontOverride").checked && !isErase;
  let changed = false;
  const changedCells: number[] = [];

  for (const cell of cells) {
    const currentValues = getCurrentValues(cell);
    if (landOnly && pack.cells.h[cell] < 20) continue;
    if (dontOverride && currentValues.some(value => value !== 0)) continue;
    if (currentValues.some(value => value !== nextValue && itemsById.get(value)?.lock)) continue;

    const nextValues = getNextValues(options, cell, currentValues, nextValue);
    if (!nextValues || arraysEqual(nextValues, currentValues)) continue;

    if (!historyEntry.has(cell)) historyEntry.set(cell, changes.get(cell));
    if (arraysEqual(nextValues, getBaseValues(cell))) changes.delete(cell);
    else changes.set(cell, nextValues);
    changed = true;
    changedCells.push(cell);
  }

  if (changed) updatePreview(changedCells);
  return changed;
}

function getNextValues(
  options: OpenPaintEditorOptions,
  cell: number,
  currentValues: readonly number[],
  nextValue: number
): readonly number[] | null {
  if (options.mode === "multiple") {
    if (options.filterCell && !options.filterCell(cell, currentValues, nextValue)) return null;
    if (nextValue === eraseAllValue) return [];
    return currentValues.includes(nextValue) ? currentValues : [...currentValues, nextValue];
  }

  if (options.filterCell && !options.filterCell(cell, currentValues[0], nextValue)) return null;
  return [nextValue];
}

function arraysEqual(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function recordHistory(entry: PaintHistoryEntry): void {
  const activeState = getState();
  activeState.history.push(entry);
  if (activeState.history.length > historyLimit) activeState.history.shift();
  ensureEl<HTMLButtonElement>("paintEditorUndo").disabled = false;
}

function undo(): void {
  const activeState = getState();
  const entry = activeState.history.pop();
  if (!entry) return;

  for (const [cell, values] of entry) {
    if (values === undefined) activeState.changes.delete(cell);
    else activeState.changes.set(cell, values);
  }
  updatePreview([...entry.keys()]);
  ensureEl<HTMLButtonElement>("paintEditorUndo").disabled = !activeState.history.length;
}

function apply(): void {
  if (state?.options.canApply && !state.options.canApply()) return;
  finish(true);
}

function cancel(): void {
  finish(false);
}

function finish(shouldApply: boolean): void {
  const activeState = state;
  if (!activeState || activeState.finalized) return;
  activeState.finalized = true;

  try {
    if (shouldApply) {
      const { options, changes } = activeState;
      if (options.mode === "multiple") options.onApply(new Map(changes));
      else options.onApply(new Map([...changes].map(([cell, values]) => [cell, values[0]])));
    }
  } finally {
    close(activeState.options.onClose);
  }
}

function cleanup(): void {
  state = null;
  Dialog.destroy(dialogId);
  removePaintOverlay();
  brush?.detach();
  brush = null;
  clearMainTip();
  if (options.app.mode === "paint") options.app.mode = null;
}

function close(onClose: () => void): void {
  try {
    cleanup();
  } finally {
    onClose();
  }
}

function getState(): PaintEditorState {
  if (!state) throw new Error("Paint editor is not open");
  return state;
}

export const PaintEditor = { open };
