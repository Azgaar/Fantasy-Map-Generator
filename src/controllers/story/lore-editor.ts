// The Lore Editor: what the map is called, when it is set, and what the author has to say about
// it. Every control edits `options.map.lore` through the Lore model - the dialog is built and filled from
// the object on open, and nothing outside reads its inputs. See docs/architecture/configuration.md

import { Controllers } from "@/controllers";
import { Options } from "@/model/options/options-model";
import { Pins } from "@/model/options/pins";
import { Names } from "@/model/society/names/names-generator";
import { Toponyms } from "@/model/society/names/toponyms-generator";
import { Dates } from "@/model/story/dates";
import { Lore } from "@/model/story/lore";
import { Layers } from "@/renderers/layers/layers";
import { Dialog } from "@/ui/dialog/dialog";
import { refreshEditors } from "@/ui/dialog/dialog-helpers";

import { bindPinIcons } from "@/ui/pin-icons";
import { t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { minmax } from "@/utils/number-utils";

const DIALOG_ID = "loreEditor";

const TEMPLATE = /* html */ `
  <style>
    #${DIALOG_ID} .le { display: grid; grid-template-columns: 1em 5.6em minmax(0, 1fr) 1.2em; gap: .3em; align-items: center; width: 23em; }
    #${DIALOG_ID} .le > label[for="loreDescription"] { align-self: start; padding-top: .35em; }
    #${DIALOG_ID} .le-era { display: flex; align-items: center; gap: .4em; min-width: 0; }
    #${DIALOG_ID} .le-era > input:first-child { flex: 1; min-width: 0; }
    #${DIALOG_ID} .le-era > input:last-child { flex: 0 0 3.4em; }
    #${DIALOG_ID} .le-era > select { flex: 1; min-width: 0; font: inherit; }
    #${DIALOG_ID} input, #${DIALOG_ID} textarea { width: 100%; box-sizing: border-box; font: inherit; }
    #${DIALOG_ID} textarea { resize: vertical; }
    #${DIALOG_ID} .le > i { cursor: pointer; justify-self: center; }
    #${DIALOG_ID} .le > i[data-locked] { font-size: .8em; color: #626573; }
  </style>

  <div class="le">
    <i data-locked="0" id="lock_mapName" class="icon-lock-open"></i>
    <label for="loreMapName">${t("Map name")}:</label>
    <input
      id="loreMapName"
      data-tip="${t("Name of the map. Used to name the files it is downloaded as")}"
      autocorrect="off"
      spellcheck="false"
      type="text"
    />
    <i data-tip="${t("Generate a new map name")}" id="loreMapNameRegenerate" class="icon-arrows-cw"></i>

    <i data-locked="0" id="lock_year" class="icon-lock-open"></i>
    <label for="loreYear">${t("Year")}:</label>
    <input
      id="loreYear"
      data-tip="${t("Current year of the map")}"
      type="number"
      step="1"
    />
    <span></span>

    <span></span>
    <label for="loreMonth">${t("Day")}:</label>
    <span class="le-era" data-tip="${t("Current month and day of the map")}">
      <select id="loreMonth"></select>
      <input id="loreDay" type="number" min="1" max="31" step="1" />
    </span>
    <span></span>

    <i data-locked="0" id="lock_era" data-ids="era,eraShort" class="icon-lock-open"></i>
    <label for="loreEra">${t("Era")}:</label>
    <span class="le-era" data-tip="${t("Name of the era the current year belongs to, and its abbreviation")}">
      <input id="loreEra" autocorrect="off" spellcheck="false" type="text" placeholder="${t("Winter Era")}" />
      <input id="loreEraShort" autocorrect="off" spellcheck="false" type="text" placeholder="${t("WE")}" />
    </span>
    <i data-tip="${t("Generate a new era")}" id="loreEraRegenerate" class="icon-arrows-cw"></i>

    <span></span>
    <label for="loreDescription">${t("Description")}:</label>
    <textarea
      id="loreDescription"
      rows="5"
      data-tip="${t("Your own description of this world. Free text, carried in the map file")}"
      placeholder="${t("Describe the map, its age, its peoples – whatever the map should carry with it.")}"
    ></textarea>
    <span></span>
  </div>
`;

function open(): void {
  Dialog.closeAll("#loreEditor, .stable");
  renderDialog();

  Dialog.open(DIALOG_ID, {
    title: t("Setup Lore"),
    width: "auto",
    minWidth: 340,
    position: { my: "right top", at: "right-10 top+10", of: "svg" }
  });
}

function renderDialog(): void {
  Dialog.destroy(DIALOG_ID);
  ensureEl("dialogs").insertAdjacentHTML(
    "beforeend",
    /* html */ `<div id="${DIALOG_ID}" class="dialog stable">${TEMPLATE}</div>`
  );

  fillInputs();
  addListeners();
  bindPinIcons(ensureEl(DIALOG_ID), loreValue);
}

/** What each lock icon in this dialog pins; the era icon pins its abbreviation alongside */
function loreValue(key: string): string | number | undefined {
  const { name, calendar } = options.map.lore;
  if (key === "mapName") return name;
  if (key === "year") return calendar.year;
  if (key === "era") return calendar.era;
  if (key === "eraShort") return calendar.eraShort;
  return undefined;
}

/** The object is the source: push what it holds into the control that shows it */
function fillInputs(): void {
  const { name, description, calendar } = options.map.lore;
  ensureEl<HTMLInputElement>("loreMapName").value = name;
  ensureEl<HTMLInputElement>("loreYear").value = String(calendar.year);
  const months = ensureEl<HTMLSelectElement>("loreMonth");
  if (!months.options.length) {
    months.append(
      ...Array.from({ length: 12 }, (_, month) => new Option(Dates.monthName(month + 1), String(month + 1)))
    );
  }
  months.value = String(calendar.month);
  ensureEl<HTMLInputElement>("loreDay").value = String(calendar.day);
  ensureEl<HTMLInputElement>("loreEra").value = calendar.era;
  ensureEl<HTMLInputElement>("loreEraShort").value = calendar.eraShort;
  ensureEl<HTMLTextAreaElement>("loreDescription").value = description;
}

function addListeners(): void {
  ensureEl(DIALOG_ID).addEventListener("change", onLoreChange);
  ensureEl("loreMapNameRegenerate").addEventListener("click", regenerateMapName);
  ensureEl("loreEraRegenerate").addEventListener("click", regenerateEra);
}

/** Every control edits the lore, and pins what the user typed */
function onLoreChange(event: Event): void {
  const input = event.target as HTMLInputElement;
  const value = input.value;
  const { lore } = options.map;

  switch (input.id) {
    case "loreMapName":
      if (!value.trim()) return;
      Lore.rename(value);
      Pins.set("mapName", lore.name); // named by hand: the next map keeps it
      Layers.draw("frame"); // its title is the map's name
      break;

    case "loreYear":
      if (!value || Number.isNaN(+value)) return;
      Lore.setYear(+value);
      Pins.set("year", lore.calendar.year);
      break;

    case "loreMonth":
    case "loreDay": {
      const month = +ensureEl<HTMLSelectElement>("loreMonth").value;
      const day = minmax(Math.round(+ensureEl<HTMLInputElement>("loreDay").value) || 1, 1, Dates.monthDays(month));
      Lore.setDay(month, day);
      fillInputs();
      redrawDate();
      break;
    }

    case "loreEra":
      // renaming the era suggests an abbreviation, which the user can override in the field beside it
      if (!value.trim()) return;
      Lore.setEra(value);
      Pins.set("era", lore.calendar.era);
      Pins.set("eraShort", lore.calendar.eraShort);
      ensureEl<HTMLInputElement>("loreEraShort").value = lore.calendar.eraShort;
      break;

    case "loreEraShort":
      if (!value.trim()) return;
      Lore.setEra(lore.calendar.era, value);
      Pins.set("eraShort", lore.calendar.eraShort);
      break;

    // the description is the one lore value with no pin: nothing ever re-rolls an author's note
    case "loreDescription":
      Lore.setDescription(value);
      break;

    default:
      return;
  }

  Options.save();
  const worded = ["loreYear", "loreEra", "loreEraShort"].includes(input.id); // dates are worded by the year and the era
  if (worded) refreshEditors();
}

/** the displays of the current date follow it */
function redrawDate(): void {
  if (options.app.climate.mode === "date") Layers.draw("temperature", "precipitation", "winds", "currents");
  refreshEditors(); // a burg's temperature is told for the date
  if (Dialog.isOpen("climateEditor")) void Controllers.ClimateEditor.refresh();
}

function regenerateMapName(): void {
  Pins.clear("mapName");
  Lore.rename(Toponyms.mapName());
  Options.save();
  Layers.draw("frame");
  fillInputs();
}

function regenerateEra(): void {
  Pins.clear("era");
  Pins.clear("eraShort");
  Lore.setEra(Names.getEra());
  Options.save();
  fillInputs();
  refreshEditors();
}

/** Show the lore again after something else changed it */
function refresh(): void {
  if (findEl(DIALOG_ID)) fillInputs();
}

export const LoreEditor = { open, refresh };
