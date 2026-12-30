import { Controllers } from "@/controllers";
import type { Era } from "@/data/development";
import { DEFAULT_ERAS } from "@/data/development";
import { eraName } from "@/data/id-labels";
import { Options } from "@/model/options/options-model";
import { Development } from "@/model/society/development-generator";
import { getEraColor } from "@/renderers/overlays/development-overlay";
import { Dialog } from "@/ui/dialog/dialog";
import { type EditorColumn, getRowId, initColumnVisibility, renderEditorHeader } from "@/ui/dialog/table";
import { toast } from "@/ui/toasts";
import { t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { rn } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";

const dialogId = "erasEditor" as const;
const position = { my: "center", at: "center", of: "svg" };

const columns: EditorColumn<Era>[] = [
  { key: "name", label: t("Era"), width: "14em", permanent: true },
  { key: "levels", label: t("Levels"), width: "5em" },
  { key: "popfactor", label: t("Pop. Factor"), width: "7em" },
  { key: "actions", width: "1.4em", permanent: true }
];

function open(): void {
  if (options.app.mode) return;
  Dialog.closeAll(`#${dialogId}, .stable`);

  renderDialog();
  renderEras();

  Dialog.open(dialogId, { title: t("Eras"), position, onClose: () => Dialog.destroy(dialogId) });
}

function renderDialog(): void {
  Dialog.destroy(dialogId);

  const html = /* html */ `<div id="${dialogId}" class="dialog stable editorDialog">
    <div id="erasBody" class="table">${renderEditorHeader({ dialogId, columns })}</div>
    <div id="erasBottom" class="editorToolbar">
      <button id="erasRestore" data-tip="${t("Restore default era names")}" class="icon-ccw"></button>
      <button id="erasPopIncreases" data-tip="${t("Population increases by development")}" class="icon-arrow-trend-up"></button>
      <button id="erasPopFlat" data-tip="${t("Population unaffected by development")}" class="icon-arrows-left-right"></button>
    </div>
  </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);

  initColumnVisibility({
    dialogId,
    columns,
    onUpdate: () => Dialog.update(dialogId, { width: "fit-content", position })
  });
  ensureEl("erasRestore").addEventListener("click", confirmRestore);
  ensureEl("erasPopIncreases").addEventListener("click", confirmPopIncreases);
  ensureEl("erasPopFlat").addEventListener("click", confirmPopFlat);
}

function renderEras(): void {
  const { eras } = Development;
  const body = ensureEl("erasBody");
  body.querySelectorAll(":scope > .states").forEach(row => {
    row.remove();
  });

  const lines = eras.map(({ level, name, popfactor }, i) => {
    const to = (eras[i + 1]?.level ?? 101) - 1;
    return /* html */ `<div class="states" data-id="${i}">
      <div data-col="name">
        <fill-box fill="${getEraColor(i)}" disabled></fill-box>
        <input class="eraName" value="${escapeHtml(eraName(name))}" data-tip="${t("Name")}" />
      </div>
      <div data-col="levels" data-tip="${t("Development levels of the era")}">${level === to ? level : `${level}-${to}`}</div>
      <div data-col="popfactor">
          <input class="popFactor" type="number" min="0" value="${rn(popfactor, 3)}" data-tip="${t("Population scaling factor for the era")}">
      </div>
      </div>`;
  });
  body.insertAdjacentHTML("beforeend", lines.join(""));

  body.querySelectorAll<HTMLInputElement>(".eraName").forEach(input => {
    input.addEventListener("change", onNameChange);
  });
  body.querySelectorAll<HTMLInputElement>(".popFactor").forEach(input => {
    input.addEventListener("change", onPopFactorChange);
  });
}

function onNameChange(this: HTMLInputElement): void {
  const era = Development.eras[getRowId(this)];
  const name = this.value.trim();
  if (!name) {
    this.value = eraName(era.name);
    toast(t("Name cannot be empty"), "error");
    return;
  }

  era.name = name;
  saved();
}

function onPopFactorChange(this: HTMLInputElement): void {
  const era = Development.eras[getRowId(this)];
  const popFactor = +this.value;
  if (!Number.isFinite(popFactor) || popFactor <= +0) {
    this.value = rn(era.popfactor, 3).toString();
    toast(t("Population scaling factor must be positive"), "error");
    return;
  }

  era.popfactor = popFactor;
  saved();
}

function confirmRestore(): void {
  Dialog.confirm({
    title: t("Restore default era names and population scaling factors"),
    message: t("Restore the default eras? Your names will be lost"),
    confirm: t("Restore"),
    onConfirm: () => {
      options.map.eras = Development.getDefaultEras();
      saved();
      renderEras();
    }
  });
}

function confirmPopIncreases(): void {
  Dialog.confirm({
    title: t("Increasing population density across eras"),
    message: t("Set population density to increase with development? Current population scaling factors will be lost"),
    confirm: t("Increasing population"),
    onConfirm: () => {
      options.map.eras.forEach((era, i) => {
        era.popfactor = DEFAULT_ERAS[i].popfactor;
      });
      saved();
      renderEras();
    }
  });
}

function confirmPopFlat(): void {
  Dialog.confirm({
    title: t("Uniform population density across eras"),
    message: t(
      "Set population density the same across all development eras? Current population scaling factors will be lost"
    ),
    confirm: t("Uniform population"),
    onConfirm: () => {
      options.map.eras.forEach((era, _) => {
        era.popfactor = 1.0;
      });
      saved();
      renderEras();
    }
  });
}

function saved(): void {
  Options.save();
  if (findEl("developmentEditor")) void Controllers.DevelopmentEditor.refreshEras();
}

export const ErasEditor = { open };
