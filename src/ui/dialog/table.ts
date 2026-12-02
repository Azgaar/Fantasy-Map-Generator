import { isMobile } from "@/utils/environment";
import { t } from "@/utils/i18n";
import { addStyle, findEl } from "@/utils/node-utils";
import { capitalize } from "@/utils/string-utils";
import { dialogState } from "./state";

// The rows every editor and overview lists, table-built or not: .table scrolls them, .header and .states are the rows,
// .totalLine the footer; on an .editorDialog they are a grid by --table-columns. See docs/architecture/ui-style-guide.md#dialog-rows
addStyle(
  "dialog-rows",
  /* css */ `
  .table {
    max-height: 65vh;
    max-width: 75vw;
    overflow-x: hidden;
    overflow-y: auto;
    scrollbar-width: thin;
  }

  @media screen and (max-width: 600px) {
    .table {
      max-width: unset;
    }
  }

  .dialog::-webkit-scrollbar,
  .table::-webkit-scrollbar {
    width: 6px;
    height: 6px;
    background-color: transparent;
  }

  .dialog::-webkit-scrollbar-thumb,
  .table::-webkit-scrollbar-thumb {
    background-color: #aaa;
    border-radius: 6px;
  }

  .dialog::-webkit-scrollbar-thumb:hover,
  .table::-webkit-scrollbar-thumb:hover {
    background: #666;
  }

  .dialog {
    max-width: 93vw;
  }

  .dialog > div {
    width: max-content;
  }

  div.header {
    display: grid;
    width: 0;
    font-weight: bold;
    font-size: 0.9em;
  }

  .sortable {
    cursor: pointer;
  }

  .totalLine {
    color: #666666;
    font-style: italic;
    font-size: 0.9em;
    margin-bottom: 3px;
  }

  .totalLine > div {
    display: inline-block;
  }

  /* floor picked to fit a usable search input plus a couple of wrapped icon rows, shared by all six overview editors */
  .editorFilters {
    display: flex;
    flex-direction: column;
    gap: 0.3em;
    padding-block: 0.1em;
    /* width:0 + min-width:100% fills the table-driven dialog width without contributing to it, same trick as the pagination footer */
    width: 0;
    min-width: 100%;
  }

  /* fixed label column (a text node + control per label, both grid items) so controls line up across rows */
  .editorFilters label {
    display: grid;
    grid-template-columns: 5.5em 1fr;
    align-items: center;
    column-gap: 0.3em;
  }

  .editorFilters input[type="search"],
  .editorFilters select {
    width: 100%;
    min-width: 3em;
  }

  .editorToolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.2em;
    width: 0;
    min-width: 100%;
    /* max-content of a wrapping flex row ignores the wrap, so cap it to force real wrapping instead of setting the dialog's fit-content width */
    max-width: 20em;
  }

  .editorToolbar > .editorToolbarPanel {
    flex-basis: 100%;
  }

  .editorDialog .header,
  .editorDialog .states {
    display: grid;
    grid-template-columns: var(--table-columns, auto);
    align-items: center;
  }

  .editorDialog .header {
    position: sticky;
    top: 0;
    z-index: 1;
    width: auto;
    line-height: 0;
    background: #f3f4f7;
    border: 1px solid transparent;
    padding: 0 0.2em;
  }

  /* a long label is cut with an ellipsis instead of spilling over the next column; the sort icon stays visible */
  .editorDialog .header > [data-col] {
    display: flex;
    align-items: center;
    min-width: 0;
    white-space: nowrap;
  }

  .editorDialog .header > [data-col] > span {
    overflow: hidden;
    text-overflow: ellipsis;
    line-height: normal;
  }

  .editorDialog .header > [data-col] > span[class*="icon-"] {
    overflow: visible;
    flex-shrink: 0;
  }

  /* cells size to their grid track, not their own content, so long values shrink instead of widening the row */
  .editorDialog .states > * {
    display: flex;
    align-items: center;
    gap: 0.3em;
    width: auto;
    min-width: 0;
    /* resolves against the column track, so no cell can overflow into its neighbour */
    max-width: 100%;
    white-space: nowrap;
  }

  .editorDialog > .table {
    width: auto;
  }

  /* flex items default to min-width:auto, so an <input>'s UA-default content width would otherwise ignore the cell's cap */
  .editorDialog .states [data-col] input:not([type="checkbox"]),
  .editorDialog .states [data-col] select {
    min-width: 0;
    flex: 1;
    padding: 0;
    border: none;
    background: none;
  }

  .editorDialog .states [data-col] select {
    appearance: none;
  }

  .editorDialog .states [data-col] > div {
    width: auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  div.states {
    border: 1px solid #d4d4d4;
    background-image: linear-gradient(to right, #fafafa80 0%, #f0f0f080 50%, #c8c8c880 100%);
    margin: 0.1em 0;
    padding: 0 0.2em;
    font-size: 0.9em;
    line-height: 1.5em;
  }

  div.states:hover,
  div.states.hovered {
    border: 1px solid #c4c4c4;
    background-image: linear-gradient(to right, #dedede 100%, #f2f2f2 50%, #fcfcfc 0%);
  }

  div.states > *,
  div.states sup,
  div.totalLine > div {
    display: inline-block;
  }

  div.states > input:not([type="checkbox"]) {
    background: none;
    border: 0;
  }

  /* the fixed 7em only applies outside the migrated grid editors, where .editorDialog .states > * already sets width from the column track */
  div.states > input:not([type="checkbox"]):not(.editorDialog *) {
    width: 7em;
  }

  div.states div {
    width: 3.2em;
  }

  div.states:hover .hiddenIcon {
    visibility: visible !important;
  }

  div.states .icon-pencil,
  div.states .icon-trash-empty,
  div.states .icon-eye,
  div.states .icon-pin,
  div.states .icon-flag-empty,
  div.states .icon-cw,
  div.states .icon-lock,
  div.states .icon-lock-open,
  div.states .icon-target {
    cursor: pointer;
  }

  div.states .icon-resize-vertical {
    cursor: row-resize;
    font-size: 0.9em;
    touch-action: none; /* a drag, not a scroll */
  }

  div.states > [class^="icon-"] {
    color: #6e5e66;
    padding: 0;
  }

  div.states > .icon-arrows-cw {
    color: #67575c;
    font-size: 0.9em;
    cursor: pointer;
  }

  div.states > .before {
    color: #6e5e66;
    padding: 0 1px 0 0;
  }

  div.states > .small {
    font-size: 0.9em;
  }

  div.states > select {
    width: 7em;
    cursor: pointer;
    border: 0;
    background-color: transparent;
    -webkit-appearance: none;
    -moz-appearance: none;
    appearance: none;
  }

  div.states span.inactive {
    color: #c6c2c2;
  }

  div.states span.inactive:hover {
    color: #abaaaa;
  }

  .coaIcon {
    stroke-width: 3;
    width: 1.4em;
    height: 1.4em;
    margin: -0.3em 0;
  }

  .coaIcon > use {
    pointer-events: none;
  }

  .placeholder {
    opacity: 0;
    cursor: default;
    pointer-events: none;
  }

  div.states.selected {
    border-color: #b28585;
    background-image: linear-gradient(to right, #f2f2f2 0%, #ebe7e7 50%, #e5dadb 100%);
  }

  div.states.active {
    border: 1px solid #c4c4c4;
    background-image: linear-gradient(to right, #dedede 100%, #f2f2f2 50%, #fcfcfc 0%);
  }

  div.states.Self {
    margin-bottom: 0.2em;
    cursor: default !important;
    padding: 0.2em 0 0 0.5em;
    font-weight: bold;
  }

  /* money gained and paid out, ECONOMY_COLORS in ui/economy-view.ts */
  .dialog-window .positive {
    color: #1b7a43;
  }

  .dialog-window .negative {
    color: #a34a14;
  }

  div.editorLine {
    margin: 0.2em 0;
    padding: 0 0.2em;
    font-size: 0.9em;
  }
`
);

const EDITOR_PAGE_SIZE = 100;
const EDITOR_PAGE_SIZE_MOBILE = 20;

const defaultPageSize = () => (isMobile() ? EDITOR_PAGE_SIZE_MOBILE : EDITOR_PAGE_SIZE);

export type TableView<T> = { rows: T[]; all: T[]; page: number; totalPages: number; total: number };

type EditorTable<T> = {
  view: () => TableView<T>;
  goto: (page: number) => void;
  refresh: () => void;
  reset: () => void;
  reveal(item: T): void; // refresh on the page that holds the item
};

/** A table holds its data for the dialog `dialogId` and forgets it when the dialog closes */
export function initEditorTable<T>({
  dialogId,
  getData,
  onUpdate,
  pageSize
}: {
  dialogId: string;
  getData: () => T[];
  onUpdate: (view: TableView<T>) => void;
  pageSize?: number;
}): EditorTable<T> {
  let page = 1;
  const empty = (): TableView<T> => ({ rows: [], all: [], page: 1, totalPages: 1, total: 0 });
  let current = empty();
  let watched: HTMLElement | null = null;

  const forget = () => {
    current = empty();
    watched = null;
  };

  const refresh = (reveal?: T) => {
    const size = pageSize ?? defaultPageSize();
    const all = getData();
    const total = all.length;
    const revealed = reveal === undefined ? -1 : all.indexOf(reveal);
    if (revealed !== -1) page = Math.floor(revealed / size) + 1;
    const totalPages = Math.max(1, Math.ceil(total / size));
    page = Math.min(Math.max(1, page), totalPages);
    const start = (page - 1) * size;
    current = { rows: all.slice(start, start + size), all, page, totalPages, total };
    onUpdate(current);
    const dialog = findEl(dialogId);
    if (dialog && dialog !== watched) {
      watched = dialog;
      dialog.addEventListener("dialog:close", forget, { once: true });
    }
  };

  return {
    view: () => current,
    goto: (p: number) => {
      page = p;
      refresh();
    },
    refresh: () => refresh(),
    reset: () => {
      page = 1;
      refresh();
    },
    reveal: (item: T) => refresh(item)
  };
}

export const getRowId = (el: HTMLElement): number => +(el.closest<HTMLElement>("[data-id]")?.dataset.id ?? "-1");

export function renderEditorPagination(
  footer: HTMLElement,
  view: { page: number; totalPages: number },
  onGoto: (page: number) => void
): void {
  let nav = footer.querySelector<HTMLElement>(":scope > .editorPagination");
  if (!nav) {
    footer.style.display = "flex";
    footer.style.flexWrap = "wrap";
    footer.style.alignItems = "center";
    footer.style.width = "0";
    footer.style.minWidth = "100%";
    nav = document.createElement("div");
    nav.className = "editorPagination";
    nav.style.cssText = "margin-left: auto; display: inline-flex; gap: 0.3em; align-items: center;";
    footer.appendChild(nav);
  }

  if (view.totalPages <= 1) {
    nav.style.display = "none";
    nav.innerHTML = "";
    return;
  }
  nav.style.display = "inline-flex";
  nav.innerHTML = /* html */ `
    <button class="icon-left-open editorPagePrev" data-tip="${t("Previous page")}" style="padding: 0 4px;" ${view.page <= 1 ? "disabled" : ""}></button>
    <span>${t("Page {{- page}} of {{total}}", { page: `<input class="editorPageInput" type="number" min="1" max="${view.totalPages}" value="${view.page}" style="width: 3.5em" data-tip="${t("Jump to page")}" />`, total: view.totalPages })}</span>
    <button class="icon-right-open editorPageNext" data-tip="${t("Next page")}" style="padding: 0 4px;" ${view.page >= view.totalPages ? "disabled" : ""}></button>`;
  nav.querySelector<HTMLElement>(".editorPagePrev")?.addEventListener("click", () => onGoto(view.page - 1));
  nav.querySelector<HTMLElement>(".editorPageNext")?.addEventListener("click", () => onGoto(view.page + 1));
  nav.querySelector<HTMLInputElement>(".editorPageInput")?.addEventListener("change", event => {
    onGoto(Number((event.target as HTMLInputElement).value));
  });
}

export type EditorColumn<T = never> = {
  key: string;
  label?: string;
  icon?: string;
  width?: string;
  tip?: string;
  sortBy?: (item: T) => string | number;
  sortType?: "alpha" | "number";
  defaultSort?: "asc" | "desc";
  permanent?: boolean;
  hidden?: boolean;
  mobileHidden?: boolean;
  align?: "left" | "right";
  marginLeft?: string;
};

export function buildTracks(columns: EditorColumn[], hidden: Set<string>): string {
  return columns
    .filter(column => !hidden.has(column.key))
    .map(column => column.width ?? "auto")
    .join(" ");
}

export function getLastVisibleIndex(columns: EditorColumn[], hidden: Set<string>): number {
  return columns.findLastIndex(column => !hidden.has(column.key));
}

export function renderEditorHeader({ dialogId, columns }: { dialogId: string; columns: EditorColumn[] }) {
  const defaultHidden = new Set(columns.filter(column => column.hidden).map(column => column.key));
  const lastVisibleIndex = getLastVisibleIndex(columns, defaultHidden);
  const cells = columns.map((column, index) => {
    const classes: string[] = [];
    if (column.sortBy) {
      classes.push("sortable");
      if (column.sortType === "alpha") classes.push("alphabetically");
      if (column.defaultSort) {
        const type = column.sortType === "alpha" ? "name" : "number";
        classes.push(`icon-sort-${type}-${column.defaultSort === "desc" ? "down" : "up"}`);
      }
    }
    const tip =
      column.tip ?? (column.sortBy && column.label ? t("Click to sort by {{column}}", { column: column.label }) : "");
    const attributes = [
      `data-col="${column.key}"`,
      classes.length ? `class="${classes.join(" ")}"` : "",
      column.sortBy ? `data-sortby="${column.key}"` : "",
      tip ? `data-tip="${tip}"` : ""
    ]
      .filter(Boolean)
      .join(" ");

    const style = [
      column.align === "right" ? "justify-content:flex-end" : "",
      column.marginLeft ? `margin-left:${column.marginLeft}` : ""
    ]
      .filter(Boolean)
      .join("; ");

    const button =
      index === lastVisibleIndex
        ? `<button id="${dialogId}ColumnsButton" data-tip="${t("Show or hide columns")}" class="icon-sliders" style="line-height: 0;padding: 0 .2em;"></button>`
        : "";
    const label = column.icon
      ? `<span class="${column.icon}"></span>`
      : column.label
        ? `<span>${column.label}</span>`
        : "";
    return `<div ${attributes}${style ? ` style="${style}"` : ""}>${label}${button}</div>`;
  });
  return `<div id="${dialogId}Header" class="header">${cells.join("")}</div>`;
}

type ColumnVisibilityState = { hidden: string[]; shown: string[] };

export function loadHiddenColumns(dialogId: string, columns: EditorColumn[]): Set<string> {
  const configurable = new Set(columns.filter(column => !column.permanent).map(column => column.key));
  const defaults = columns.filter(column => column.hidden).map(column => column.key);
  const saved = dialogState.get<ColumnVisibilityState | null>(dialogId, "columns", () => null);
  if (saved === null) {
    if (isMobile()) defaults.push(...columns.filter(column => column.mobileHidden).map(column => column.key));
  }

  const hidden = new Set(defaults.filter(key => configurable.has(key)));
  for (const key of saved?.hidden ?? []) if (configurable.has(key)) hidden.add(key);
  for (const key of saved?.shown ?? []) hidden.delete(key);
  return hidden;
}

export function saveHiddenColumns(dialogId: string, hidden: Set<string>, columns: EditorColumn[]): void {
  const configurable = columns.filter(column => !column.permanent).map(column => column.key);
  const saved = {
    hidden: configurable.filter(key => hidden.has(key)),
    shown: configurable.filter(key => !hidden.has(key))
  };
  dialogState.set(dialogId, "columns", saved);
}

export function restoreDefaultColumnVisibility(dialogId: string, columns: EditorColumn[]): Set<string> {
  dialogState.remove(dialogId, "columns");
  return loadHiddenColumns(dialogId, columns);
}

export function invertColumnVisibility(dialogId: string, columns: EditorColumn[]): Set<string> {
  const hidden = loadHiddenColumns(dialogId, columns);
  const inverted = new Set(
    columns.filter(column => !column.permanent && !hidden.has(column.key)).map(column => column.key)
  );
  saveHiddenColumns(dialogId, inverted, columns);
  return inverted;
}

const dialogColumnsRegistry = new Map<string, { columns: EditorColumn[]; modeHidden: Set<string> }>();

function effectiveHidden(dialogId: string): Set<string> {
  const entry = dialogColumnsRegistry.get(dialogId);
  if (!entry) return new Set();
  const hidden = loadHiddenColumns(dialogId, entry.columns);
  for (const key of entry.modeHidden) hidden.add(key);
  return hidden;
}

function applyColumnVisibility(dialogId: string, hidden: Set<string>): void {
  const dialog = findEl(dialogId);
  const styleId = `${dialogId}ColumnsStyle`;
  let style = findEl<HTMLStyleElement>(styleId);
  if (!style) {
    style = document.createElement("style");
    style.id = styleId;
    document.head.appendChild(style);
  }
  style.textContent = Array.from(hidden)
    .map(key => `#${dialogId} [data-col="${key}"] {display: none}`)
    .join("\n");
  if (!dialog) return;

  const entry = dialogColumnsRegistry.get(dialogId);
  if (!entry) return;

  dialog.style.setProperty("--table-columns", buildTracks(entry.columns, hidden));

  const lastVisibleIndex = getLastVisibleIndex(entry.columns, hidden);
  const header = findEl(`${dialogId}Header`);
  const lastVisibleCell = header?.querySelectorAll<HTMLElement>(":scope > [data-col]")[lastVisibleIndex];
  const button = findEl(`${dialogId}ColumnsButton`);
  if (!lastVisibleCell || !button) return;

  lastVisibleCell.appendChild(button);
  const popup = findEl(`${dialogId}ColumnsPicker`);
  if (popup) button.insertAdjacentElement("afterend", popup);
}

export function setModeHiddenColumns(dialogId: string, keys: string[]): void {
  const entry = dialogColumnsRegistry.get(dialogId);
  if (!entry) return;
  entry.modeHidden = new Set(keys);
  applyColumnVisibility(dialogId, effectiveHidden(dialogId));
}

function bindColumnsPicker({
  dialogId,
  columns,
  onChange
}: {
  dialogId: string;
  columns: EditorColumn[];
  onChange: (hidden: Set<string>) => void;
}): void {
  const popupId = `${dialogId}ColumnsPicker`;
  const dialog = findEl(dialogId);
  let detachPopup: (() => void) | null = null;

  const cleanup = () => {
    detachPopup?.();
    detachPopup = null;
  };

  const button = findEl(`${dialogId}ColumnsButton`);
  if (!button) return;
  // a Dialog.destroy() close fires no dialog:close, so the mousedown handler below also cleans up
  dialog?.addEventListener("dialog:close", cleanup, { once: true });
  button.addEventListener("click", () => {
    const existing = findEl(popupId);
    if (existing) {
      cleanup();
      return;
    }
    cleanup();
    const hidden = loadHiddenColumns(dialogId, columns);
    const popup = document.createElement("div");
    popup.id = popupId;
    popup.style.cssText = /*css*/ `
      position: fixed;
      z-index: 100;
      width: max-content;
      min-width: 100px;
      max-height: 40vh;
      overflow-y: auto;
      white-space: nowrap;
      padding: 0.6em 0.4em;
      background: #eee;
      border: 1px solid #bbb;
    `;

    const getOption = (
      column: EditorColumn
    ) => /* html */ `<label style="display: flex; align-items: center; cursor: pointer;">
      <input class="native" type="checkbox" data-key="${column.key}" ${hidden.has(column.key) ? "" : "checked"} />
      ${column.label || capitalize(column.key)}
    </label>`;
    const options = columns
      .filter(column => !column.permanent)
      .map(getOption)
      .join("");
    popup.innerHTML = `${options}
      <div style="display: flex; justify-content: flex-end; gap: 0.2em; margin-top: 0.5em;">
        <button id="${popupId}Invert" type="button" class="icon-exchange" data-tip="${t("Invert columns visibility")}" aria-label="${t("Invert columns visibility")}"></button>
        <button id="${popupId}RestoreDefaults" type="button" class="icon-ccw" data-tip="${t("Restore default columns visibility")}" aria-label="${t("Restore default columns visibility")}"></button>
      </div>`;

    const updateCheckboxes = (updated: Set<string>) => {
      popup.querySelectorAll<HTMLInputElement>("input[data-key]").forEach(checkbox => {
        checkbox.checked = !updated.has(checkbox.dataset.key as string);
      });
    };

    popup.addEventListener("change", event => {
      const checkbox = event.target as HTMLInputElement;
      const updated = loadHiddenColumns(dialogId, columns);
      const key = checkbox.dataset.key as string;
      if (checkbox.checked) updated.delete(key);
      else updated.add(key);
      saveHiddenColumns(dialogId, updated, columns);
      onChange(updated);
    });

    popup.querySelector(`#${popupId}Invert`)?.addEventListener("click", () => {
      const inverted = invertColumnVisibility(dialogId, columns);
      updateCheckboxes(inverted);
      onChange(inverted);
    });

    popup.querySelector(`#${popupId}RestoreDefaults`)?.addEventListener("click", () => {
      const restored = restoreDefaultColumnVisibility(dialogId, columns);
      updateCheckboxes(restored);
      onChange(restored);
    });

    button.insertAdjacentElement("afterend", popup);
    const positionPopup = () => {
      const rect = button.getBoundingClientRect();
      const margin = 4;
      const { width: popupWidth, height: popupHeight } = popup.getBoundingClientRect();
      const fitsBelow = rect.bottom + 2 + popupHeight <= window.innerHeight - margin;
      const fitsAbove = rect.top - 2 - popupHeight >= margin;
      const top = fitsBelow || !fitsAbove ? rect.bottom + 2 : rect.top - popupHeight - 2;
      popup.style.top = `${Math.max(margin, Math.min(top, window.innerHeight - popupHeight - margin))}px`;
      popup.style.left = `${Math.max(margin, Math.min(rect.left, window.innerWidth - popupWidth - margin))}px`;
    };
    positionPopup();

    detachPopup = () => {
      popup.remove();
      document.removeEventListener("mousedown", close);
    };

    const close = (event: MouseEvent) => {
      // the owning dialog may be gone (Dialog.destroy fires no dialog:close); drop the stale handler
      if (!button.isConnected || (!popup.contains(event.target as Node) && event.target !== button)) cleanup();
    };
    document.addEventListener("mousedown", close);
  });
}

export function initColumnVisibility({
  dialogId,
  columns,
  onUpdate
}: {
  dialogId: string;
  columns: EditorColumn[];
  onUpdate: VoidFunction;
}): void {
  dialogColumnsRegistry.set(dialogId, { columns, modeHidden: new Set() });
  applyColumnVisibility(dialogId, effectiveHidden(dialogId));

  const onChange = () => {
    applyColumnVisibility(dialogId, effectiveHidden(dialogId));
    onUpdate();
  };
  bindColumnsPicker({ dialogId, columns, onChange });
  dialogState.onReset(dialogId, "columns", onChange);
}
