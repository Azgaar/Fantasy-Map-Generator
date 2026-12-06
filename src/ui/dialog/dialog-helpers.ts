// Building blocks shared by editor dialogs

import { Dialog } from "@/ui/dialog/dialog";
import { sentences, t } from "@/utils/i18n";
import { findEl } from "@/utils/node-utils";
import { takeReports } from "@/utils/notices";

/** The note button every entity dialog puts in its toolbar, with its translated tooltip */
export function noteButton(id: string, tip: string): string {
  return `<button id="${id}" data-tip="${tip}" class="icon-book"></button>`;
}

/** The same button as a table row action, in the `note` column every editor table gives it */
export function noteIcon(tip: string): string {
  return `<span data-col="note" data-tip="${tip}" class="icon-book pointer"></span>`;
}

/** The speaker beside a name that reads it aloud */
export function speakButton(id: string): string {
  return `<span id="${id}" data-tip="${sentences(t("Speak the name"), t("You can change voice and language in options"))}" class="speaker" style="font-size: 0.9em; cursor: pointer">🔊</span>`;
}

/** The button beside a name that opens the Name Editor */
export function nameEditButton(id: string): string {
  return `<span id="${id}" data-tip="${t("Rename")}" class="icon-pencil pointer"></span>`;
}

export const RENAME_OFFER = "renameOffer";

/** Offer the name a place would take now, in one window that a newer offer replaces */
export function offerRename(from: string, to: string, onConfirm: () => void): void {
  Dialog.confirm({
    id: RENAME_OFFER,
    title: t("Rename"),
    message: t("Rename {{from}} to {{to}}?", { from, to }),
    confirm: t("Rename"),
    onConfirm
  });
}

/** What the generators reported during a pipeline run, in one window once the map is drawn */
export function showReports(): void {
  const reports = takeReports();
  if (reports.length) Dialog.message({ id: "generationReports", message: reports.join("<br><br>") });
}

// TODO: editors should register a refresh callback when they open,
// so it can call them without needing to know their button IDs
const REFRESHABLE_EDITORS = [
  "culturesEditorRefresh",
  "biomesEditorRefresh",
  "diplomacyOverviewRefresh",
  "provincesEditorRefresh",
  "religionsEditorRefresh",
  "statesOverviewRefresh",
  "stateEditorRefresh",
  "zonesEditorRefresh",
  "goodsEditorRefresh",
  "marketsOverviewRefresh",
  "marketOverviewRefresh",
  "marketDealsRefresh",
  "marketsGoodCompareRefresh",
  "burgsOverviewRefresh",
  "routesOverviewRefresh",
  "riversOverviewRefresh",
  "featuresOverviewRefresh",
  "militaryOverviewRefresh",
  "developmentRefresh",
  "regimentsOverviewRefresh",
  "markersOverviewRefresh",
  "journeysOverviewRefresh",
  "chronicleRefresh"
];

/** Close dialogs about one entity: after a regeneration their ids may name another */
export function closeEntityDialogs(): void {
  const dialogs = document.querySelectorAll(
    ".burgEconomyDialog, .economyOverviewDialog, .stabilityDialog, [id^='stateEconomy'][id$='Table'], #marketOverview, #marketDeals, #tradeDetails, #stateBudgetEditor, #limitationPicker"
  );
  for (const { id } of dialogs) Dialog.close(id);
}

/** Refresh every editor that is currently open */
export function refreshEditors(): void {
  for (const buttonId of REFRESHABLE_EDITORS) findEl(buttonId)?.click();
}
