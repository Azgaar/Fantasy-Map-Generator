// The Climate Editor: the planet's temperatures and precipitation, its prevailing winds and what drives the climate on the Map: monsoons, gyres and anomalies.
// Folding sections, as in Edit State: Planet open by default. A shown kind has a weather-map symbol for each of its inputs on the Map,
// and the Map is shaded by what they change. Showing is the editor's alone; active is the climate's
import {
  type ContourMultiPolygon,
  contours,
  type D3DragEvent,
  drag,
  geoGraticule,
  geoOrthographic,
  geoPath,
  select
} from "d3";
import { Controllers } from "@/controllers";
import { layerLabel } from "@/data/layer-labels";
import { Options } from "@/model/options/options-model";
import { Pins } from "@/model/options/pins";
import { Climate } from "@/model/physical/climate/climate";
import { Heat } from "@/model/physical/climate/heat";
import { Winds } from "@/model/physical/climate/winds";
import { Dates } from "@/model/story/dates";
import { convertTemperature } from "@/model/units";
import { ClimateDisplay } from "@/renderers/climate-display";
import { getTemperatureColor } from "@/renderers/layers/draw-temperature";
import { type LayerId, Layers } from "@/renderers/layers/layers";
import type { Anomaly, ClimateChange, PlacedInput, PlacedInputs, PrevailingWind } from "@/types/climate";
import { App } from "@/ui/app-commands";
import { Dialog } from "@/ui/dialog/dialog";
import { checkbox } from "@/ui/elements/checkbox";
import { stopMapPlacement, toggleMapPlacement } from "@/ui/map/map-placement";
import { getMapPoint } from "@/ui/map/map-pointer";
import { bindPinIcons } from "@/ui/pin-icons";
import { wiki } from "@/utils/common-utils";
import { t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { minmax, rn } from "@/utils/number-utils";
import { round } from "@/utils/string-utils";

type Kind = "monsoons" | "gyres" | "anomalies"; // a list of `options.map.climate`
type MapClimate = typeof options.map.climate;
type Entry = PlacedInput | Anomaly;
type HandleDrag = D3DragEvent<SVGElement, unknown, unknown>;
type Match = (kind: Kind, entry: Entry, index: number) => boolean;
type Listed = { kind: Kind; entry: Entry; row: string }; // `row` is "gyres:2": the list and the place in it
type Field = HTMLElement & { value: string; valueAsNumber: number };
type Range = { heat: string; rain: string };

const DIALOG_ID = "climateEditor";
const VIEWS: LayerId[] = ["temperature", "precipitation", "winds", "currents", "koppen", "biomes"]; // the layers the climate shows in
const PINNED = ["temperatureNorthPole", "temperatureEquator", "temperatureSouthPole", "prec", "winds"];
const TEMPERATURES = [
  { key: "temperatureNorthPole", field: "northPole", label: () => t("North pole") },
  { key: "temperatureEquator", field: "equator", label: () => t("Equator") },
  { key: "temperatureSouthPole", field: "southPole", label: () => t("South pole") }
] as const;
const GLOBE = 15; // em
const WINDS_ID = "climateWinds"; // the wind bands on the Map
const FLOW = 22; // degrees of arc a streak of wind on the globe spans

// the inputs placed on the Map
const KINDS: Kind[] = ["monsoons", "gyres", "anomalies"];
const OVERLAY_ID = "climateInputs";
const MIN_REACH = 5; // Map px a symbol's reach can be dragged down to
const DEFAULT_REACH = 12; // degrees: a new input is this large
const RARE = 0.002; // share of the land at each end that the range of an effect leaves out
const SHADES = { temperature: [1, 3, 6, 10], precipitation: [50, 150, 300, 600] }; // °C and mm a year: a shade deeper at each

const openSections = new Set(["planet"]); // Planet and Winds remember being open for the session; features start folded

class ClimateEditorController {
  private unwatchLayers: () => void = () => {};
  private adding: Kind | null = null; // what the next click on the Map places
  private shown = new Set<Kind>(); // the kinds whose sections are open: those are on the Map
  private picked: string | null = null; // the row of the input being edited
  private lit: string | null = null; // what is under the pointer: a kind, or the row of an input
  // what a kind ("gyres"), an input ("gyres:2") or all that is "shown" changes, and the inputs it was told for
  private effects = new Map<string, { key: string; change: ClimateChange; range: Range }>();
  private inputsKey = ""; // the placed inputs and the day shown, as of the last drawInputs: every edit of them ends there
  private shaded = ""; // what the Map is shaded by
  private work = 0; // the timer of the effects still to be told
  private auto = true; // auto-apply, kept for the session: while off the Map holds its climate until Apply
  private pending = false; // a change made with auto-apply off, waiting for Apply
  // what the Map was last solved with: closing the dialog drops a change that still waits
  private applied: { of: unknown; climate: MapClimate; pins: Record<string, unknown> } | null = null;

  open(): void {
    if (options.app.mode) return;
    this.render();
    this.draw();

    Dialog.open(DIALOG_ID, {
      title: t("Climate Editor"),
      onClose: this.close,
      width: "34em", // steady while the effects and the month change what the rows hold
      position: { my: "right top", at: "right-10 top+10", of: window },
      buttons: [
        { label: t("Wiki"), onClick: () => wiki("Climate"), tip: t("Open the Climate wiki page") },
        { label: t("Apply"), onClick: this.apply, tip: t("Apply the changes to the map") }
      ],
      footer: /* html */ `<div data-tip="${t("Apply every change at once")}">
        ${checkbox("wcAutoChange", `<i>${t("auto-apply changes")}</i>`, this.auto ? "checked" : "")}
      </div>`
    });
    ensureEl("wcAutoChange").addEventListener("change", this.toggleAutoApply);
    Climate.hold(!this.auto);
    this.keepApplied();
  }

  /** show the Map's values again: another editor or a new Map changed them */
  refresh(): void {
    if (!Dialog.isOpen(DIALOG_ID)) return;
    if (!this.pending) this.keepApplied();
    this.draw();
  }

  private keepApplied(): void {
    this.applied = { of: grid, climate: structuredClone(options.map.climate), pins: Pins.all() };
  }

  /** a change that was not applied is dropped, with its pin: the Map and the dialog's next opening show what was applied */
  private dropPending(): void {
    if (!this.pending || !this.applied || this.applied.of !== grid) return;
    options.map.climate = this.applied.climate;
    for (const key of PINNED) {
      if (Object.hasOwn(this.applied.pins, key)) Pins.set(key, this.applied.pins[key]);
      else Pins.clear(key);
    }
    Options.save();
  }

  /** the symbols leave the Map with the dialog */
  private readonly close = (): void => {
    if (this.adding) stopMapPlacement();
    clearTimeout(this.work);
    findEl(OVERLAY_ID)?.remove();
    findEl(WINDS_ID)?.remove();
    Climate.forgetChanges();
    this.effects.clear();
    this.picked = null;
    this.unwatchLayers();
    this.dropPending();
    this.pending = false;
    this.applied = null;
    Climate.hold(false); // the hold is the editor's: closed, the Map follows its settings again
    if (ClimateDisplay.preview === null) return;
    ClimateDisplay.preview = null; // the layers get the month chosen in their style back
    Layers.draw("temperature", "precipitation", "winds", "currents");
  };

  private draw(): void {
    this.fillInputs();
    this.drawViews();
    this.drawGlobeFill();
    this.drawGlobe();
    this.drawWinds();
    this.drawPlanetSummary();
    this.drawInputs();
  }

  private render(): void {
    Dialog.destroy(DIALOG_ID);
    ensureEl("dialogs").insertAdjacentHTML("beforeend", this.getHtml());
    this.addListeners();
  }

  private getHtml(): string {
    const lock = (key: string) => `<i data-locked="0" id="lock_${key}" class="icon-lock-open"></i>`;
    const section = (id: string, title: string, body: string) => /* html */ `
      <section data-section="${id}" data-fixed class="${openSections.has(id) ? "" : "closed"}">
        <header class="band"><b>${title}</b><span class="summary" id="${id}ClimateSummary"></span></header>
        <div class="body">${body}</div>
      </section>`;
    const setting = (key: string, label: string, tip: string, range: string, unit: string) => /* html */ `
      <tr data-tip="${tip}">
        <td>${lock(key)}</td>
        <td>${label}</td>
        <td class="wide"><slider-input data-key="${key}" ${range}></slider-input></td>
        <td class="muted">${unit}<span id="${key}Converted"></span></td>
        <td><button data-reset="${key}" class="icon-ccw" data-tip="${t("Reset to default")}: ${getDefault(key)}${unit}"></button></td>
      </tr>`;
    const temperatures = TEMPERATURES.map(({ key, label }) =>
      setting(key, label(), t("Yearly mean at sea level"), 'min="-50" max="50" step="1"', "°C")
    );
    const precipitation = setting("prec", t("Precipitation"), t("100% is Earth-like"), 'min="0" max="500"', "%");

    return /* html */ `<div id="${DIALOG_ID}" class="dialog stable">
      <style>
        #${DIALOG_ID} > div { width: auto; }
        #${DIALOG_ID} table { width: 100%; border-collapse: collapse; }
        #${DIALOG_ID} td { padding: 0.1em 0.25em; white-space: nowrap; }
        #${DIALOG_ID} td.wide { width: 100%; }
        #${DIALOG_ID} td.wide input[type="range"] { flex: 1; width: 0; }
        #${DIALOG_ID} input[type="number"] { width: 3.6em; }
        #climateWindList [data-wind-side] { width: 2em; margin-left: 2px; }
        #${DIALOG_ID} i[data-locked] { color: #626573; font-size: 0.85em; cursor: pointer; }
        #${DIALOG_ID} .muted, #${DIALOG_ID} thead td { color: #666; }
        #${DIALOG_ID} thead td { font-size: 0.85em; }
        #${DIALOG_ID} .num { text-align: right; }
        #climatePreview { display: grid; grid-template-columns: auto 1fr; gap: 1em; align-items: center; }
        #climateViews { display: grid; gap: 3px; }
        #climateMonthRow { display: flex; gap: 0.5em; align-items: center; margin: 0.4em 0; }
        #climateMonth { flex: 1; }
        #climateMonthName { width: 5em; text-align: right; }
        /* the sections scroll, all else of the dialog stays on screen: 27.5em is its height without them */
        #climateTable { max-height: max(10em, calc(100vh - 27.5em)); overflow: hidden auto; scrollbar-width: thin; scroll-padding-top: 2em; }
        #climateTable section { border-top: 1px solid #ccc; }
        #climateTable header { position: sticky; top: 0; z-index: 1; display: flex; gap: 0.4em; padding: 0.2em 0.3em; background: #eee; cursor: pointer; white-space: nowrap; }
        #climateTable header::before { content: "▾"; color: #666; }
        #climateTable .closed header::before { content: "▸"; }
        #climateTable .summary { overflow: hidden; text-overflow: ellipsis; color: #666; }
        #climateTable [data-fixed]:not(.closed) .summary { display: none; }
        #climateTable .closed .body { display: none; }
        #climateTable .body { padding: 0.3em 0 0.5em; }
        #climateTable .actions { display: flex; gap: 3px; align-items: center; justify-content: flex-end; margin-top: 0.3em; padding: 0 0.25em; }
        #climateTable .actions label { margin-right: auto; }
        #climateTable .entry { cursor: pointer; }
        #climateTable .entry:hover, #climateTable .picked, #climateTable .values { background: #e4e9f0; }
        #climateTable .values label { margin-left: 0.5em; }
        #climateTable .values input { width: 3.8em; margin-left: 0.2em; }
        #climateTable .values [data-field="precipitation"] { width: 4.4em; }
        #climateTable :is(.inactive, .stale) { opacity: 0.5; }
        #climateTable .less { color: #1f5fd1; }
        #climateTable .more { color: #d1342b; }
        #climateTable .rain .less { color: #8a5a12; }
        #climateTable .rain .more { color: #14703b; }
        #climateTable .dial { display: block; cursor: grab; touch-action: none; }
        #climateTable .dial circle { fill: #fff; stroke: #999; }
        #climateTable .dial line { stroke: #bbb; }
        #climateTable .dial path { fill: none; stroke: #1d2a4d; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
        #climateGlobe .grat { fill: none; stroke: #000; stroke-opacity: 0.18; stroke-width: 0.6; }
        #climateGlobe .area { fill: #fff; fill-opacity: 0.2; stroke: #000; stroke-width: 1.4; }
        #climateGlobe .sphere { fill: none; stroke: #333; }
        #climateGlobe .flow path { fill: none; stroke: #fff; stroke-opacity: 0.85; stroke-width: 1.2; stroke-linecap: round; stroke-dasharray: 14 22; animation: climateFlow 2.4s linear infinite; }
        @keyframes climateFlow { from { stroke-dashoffset: 36; } to { stroke-dashoffset: 0; } }
        @media (prefers-reduced-motion: reduce) { #climateGlobe .flow path { animation: none; stroke-dasharray: none; stroke-opacity: 0.5; } }
        .climateMark { display: inline-block; min-width: 1.1em; font: bold 1.05em var(--sans-serif); text-align: center; color: var(--tone); }
        .climateMark.monsoons { border: 1px dashed var(--tone); border-radius: 50%; line-height: 1.15; }
        .climateMark.high, #${OVERLAY_ID} .high, .climateMark.cold, #${OVERLAY_ID} .cold { --tone: #1f5fd1; }
        .climateMark.low, #${OVERLAY_ID} .low, .climateMark.warm, #${OVERLAY_ID} .warm { --tone: #d1342b; }
        #map:has(#${OVERLAY_ID} .change > path) #currents > g { display: none; } /* one red and blue at a time */
        .climateMark.gyres, #${OVERLAY_ID} .gyres { --tone: #0b7a75; }
        .climateMark.wet, #${OVERLAY_ID} .wet { --tone: #1f8a4c; }
        .climateMark.dry, #${OVERLAY_ID} .dry { --tone: #a0722a; }
        #${OVERLAY_ID} .inactive { --tone: #777; opacity: 0.6; }
        #${OVERLAY_ID} .change { pointer-events: none; stroke: none; }
        #${OVERLAY_ID} .warmer { fill: #d1342b; fill-opacity: 0.17; }
        #${OVERLAY_ID} .colder { fill: #1f5fd1; fill-opacity: 0.17; }
        #${OVERLAY_ID} .wetter { fill: url(#climateWetter); fill-opacity: 0.5; }
        #${OVERLAY_ID} .drier { fill: url(#climateDrier); fill-opacity: 0.5; }
        #climateWetter circle { fill: #14703b; }
        #climateDrier circle { fill: #8a5a12; }
        #${OVERLAY_ID} .reach { fill: none; stroke: var(--tone); stroke-opacity: 0.6; stroke-width: 1.3; vector-effect: non-scaling-stroke; pointer-events: none; }
        #${OVERLAY_ID} .monsoons .reach { stroke-dasharray: 6 4; }
        #${OVERLAY_ID} .anomalies .reach { fill: var(--tone); fill-opacity: 0.16; }
        #${OVERLAY_ID} .grip { fill: none; stroke: transparent; stroke-width: 14; vector-effect: non-scaling-stroke; pointer-events: stroke; cursor: nwse-resize; }
        #${OVERLAY_ID} .centre { fill: #fff; fill-opacity: 0; stroke: none; vector-effect: non-scaling-stroke; cursor: move; }
        #${OVERLAY_ID} .monsoons .centre { stroke: var(--tone); stroke-dasharray: 2 2; fill-opacity: 0.55; }
        #${OVERLAY_ID} text { font: bold 16px var(--sans-serif); text-anchor: middle; dominant-baseline: central; pointer-events: none; fill: var(--tone); paint-order: stroke; stroke: #fff; stroke-width: 3px; stroke-linejoin: round; }
        #${OVERLAY_ID} .anomalies text { font-size: 10px; }
        #${OVERLAY_ID} .lit .reach, #${OVERLAY_ID} .picked .reach { stroke-opacity: 1; stroke-width: 2.6; }
        #${OVERLAY_ID} :is(.lit, .picked) .centre { fill-opacity: 0.9; stroke: var(--tone); stroke-dasharray: none; }
        #${WINDS_ID} .belt { stroke: #1d2a4d; stroke-opacity: 0.55; stroke-width: 1.5; stroke-dasharray: 8 6; vector-effect: non-scaling-stroke; }
        #${WINDS_ID} .grip { stroke: transparent; stroke-width: 14; vector-effect: non-scaling-stroke; cursor: ns-resize; }
        #${WINDS_ID} .arrow { fill: none; stroke: #1d2a4d; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
        #${WINDS_ID} .arrow.halo { stroke: #fff; stroke-width: 5; stroke-opacity: 0.7; }
        #${WINDS_ID} text { font: bold 12px var(--sans-serif); fill: #1d2a4d; dominant-baseline: central; paint-order: stroke; stroke: #fff; stroke-width: 3px; stroke-linejoin: round; pointer-events: none; }
        #${WINDS_ID} g:hover .belt, #${WINDS_ID} .dragging .belt { stroke-opacity: 1; stroke-dasharray: none; }
      </style>
      <div id="climatePreview">
        <svg id="climateGlobe" width="${GLOBE}em" height="${GLOBE}em" viewBox="-3 -3 206 206" data-tip="${t("Sea-level temperature and winds; the frame is the map")}">
          <defs><linearGradient id="climateGlobeFill" x1="0" x2="0" y1="0" y2="1"></linearGradient></defs>
          <circle cx="100" cy="100" r="100" fill="url(#climateGlobeFill)" />
          <path class="grat" /><g class="flow"></g><path class="area" /><circle class="sphere" cx="100" cy="100" r="100" />
        </svg>
        <div id="climateViews">
          <span class="muted">${t("Layers")}</span>
          ${VIEWS.map(id => `<button data-view="${id}" data-tip="${t("Show or hide the layer")}">${layerLabel(id)}</button>`).join("")}
        </div>
      </div>
      <div id="climateMonthRow" data-tip="${t("Preview a month; the map's date is kept")}">
        <span>${t("Month")}</span><input id="climateMonth" type="range" min="0" max="12" value="0" /><span id="climateMonthName"></span>
      </div>
      <div id="climateTable">
        ${section(
          "planet",
          t("Planet"),
          `<table>
            ${temperatures.join("")}${precipitation}
            <tr data-tip="${t("The map's latitudes")}">
              <td></td><td>${t("Map")}</td><td colspan="2" id="climateMapLatitudes"></td>
              <td><button id="climateOpenWorld" class="icon-globe" data-tip="${t("Open the World Editor")}"></button></td>
            </tr>
          </table>`
        )}
        ${section(
          "winds",
          t("Prevailing winds"),
          `<table>
            <thead><tr><td>${t("Latitude")}</td><td colspan="2">${t("Direction")}</td><td></td></tr></thead>
            <tbody id="climateWindList"></tbody>
          </table>
          <div class="actions">
            <label>${lock("winds")}</label>
            <button id="climateAddWind" class="icon-plus" data-tip="${t("Add a wind")}">${t("Add")}</button>
            <button id="restoreWinds" class="icon-ccw" data-tip="${t("Restore Earth's winds")}">${t("Restore")}</button>
          </div>`
        )}
      </div>
    </div>`;
  }

  private addListeners(): void {
    const root = ensureEl(DIALOG_ID);
    root.addEventListener("input", this.onSettingInput);
    root.addEventListener("change", this.onSettingInput);

    ensureEl("restoreWinds").addEventListener("click", this.restoreWinds);
    ensureEl("climateAddWind").addEventListener("click", this.addWind);
    ensureEl("climateOpenWorld").addEventListener("click", () => Controllers.WorldEditor.open());
    const windList = ensureEl("climateWindList");
    windList.addEventListener("change", this.onWindChange);
    windList.addEventListener("click", this.onWindClick);
    windList.addEventListener("pointerdown", this.turnWind);

    ensureEl("climateViews").addEventListener("click", this.toggleView);
    ensureEl<HTMLInputElement>("climateMonth").addEventListener("input", event =>
      this.showMonth((event.target as HTMLInputElement).valueAsNumber)
    );
    this.unwatchLayers();
    this.unwatchLayers = Layers.subscribe(() => Dialog.isOpen(DIALOG_ID) && this.drawViews());

    bindPinIcons(root, this.getPinned);

    // nothing is shown on the Map until asked for
    this.picked = this.lit = null;
    this.shown.clear();
    const table = ensureEl("climateTable");
    table.addEventListener("click", this.onTableClick);
    table.addEventListener("change", this.onInputChange);
    table.addEventListener("mouseover", this.light);
    table.addEventListener("mouseleave", this.light);
  }

  /** What each lock icon in this dialog pins */
  private readonly getPinned = (key: string): number | PrevailingWind[] | undefined => {
    if (key === "winds") return options.map.climate.winds;
    const { temperature } = options.map.climate;
    const field = TEMPERATURES.find(one => one.key === key)?.field;
    if (field) return temperature[field];
    if (key === "prec") return options.map.climate.precipitation;
    return undefined;
  };

  /** A field writes its value straight into `options.map` and the globe shows it while it moves; on change it is pinned for the next map and applied */
  private readonly onSettingInput = (event: Event): void => {
    const field = event.target as Field;
    const key = field.dataset?.key;
    if (!key || Number.isNaN(field.valueAsNumber)) return; // the inputs inside a slider report through it
    const value = field.valueAsNumber;

    if (this.getPinned(key) === undefined) return;
    this.storeSetting(key, value);

    this.fillConverted();
    this.drawGlobeFill();
    this.drawPlanetSummary();
    if (event.type !== "change") return;

    Pins.set(key, value); // set by hand: the next map keeps it
    this.applyChange();
  };

  private storeSetting(key: string, value: number): void {
    const field = TEMPERATURES.find(one => one.key === key)?.field;
    if (!field) {
      Climate.setPrecipitation(value);
      return;
    }
    const next = { ...options.map.climate.temperature };
    next[field] = value;
    Climate.setTemperature(next.equator, next.northPole, next.southPole);
  }

  /** back to the default value, which a new map is free to roll again */
  private resetSetting(key: string): void {
    this.storeSetting(key, getDefault(key));
    Pins.clear(key);
    this.fillInputs();
    this.drawGlobeFill();
    this.drawPlanetSummary();
    this.applyChange();
  }

  /** a change applies at once while auto-apply is ticked; otherwise the Map keeps its climate until Apply */
  private readonly applyChange = (): void => {
    Options.save();
    if (this.auto) this.apply();
    else this.pending = true;
  };

  private readonly apply = (): void => {
    this.pending = false;
    App.updateWorld();
    this.keepApplied();
  };

  /** ticking auto-apply again applies what waits */
  private readonly toggleAutoApply = (event: Event): void => {
    this.auto = (event.target as HTMLInputElement).checked;
    Climate.hold(!this.auto);
    if (this.auto && this.pending) this.apply();
  };

  private readonly toggleView = (event: Event): void => {
    const view = (event.target as HTMLElement).closest<HTMLElement>("[data-view]")?.dataset.view;
    if (view) Layers.toggle(view as LayerId);
  };

  /** the layers that are on, and the month they show */
  private drawViews(): void {
    for (const button of ensureEl("climateViews").querySelectorAll<HTMLElement>("[data-view]")) {
      button.classList.toggle("pressed", Layers.isOn(button.dataset.view as LayerId));
    }
    const month = ClimateDisplay.getMonth();
    ensureEl<HTMLInputElement>("climateMonth").value = String(month);
    ensureEl("climateMonthName").textContent = month ? Dates.monthName(month) : t("Year");
  }

  /** the layers show a month, or the year for 0, in place of the one chosen in their style */
  private showMonth(month: number): void {
    ClimateDisplay.preview = month;
    this.drawViews();
    this.drawGlobeFill();
    Layers.draw("temperature", "precipitation", "winds", "currents");
    this.drawInputs();
  }

  // inputs are always in °C; show " = <value>" in user units if user units are not °C
  private getConverted(temperatureCelsius: number): string {
    if (options.map.units.temperature.unit === "°C") return "";
    return ` = ${convertTemperature(temperatureCelsius)}`;
  }

  private fillConverted(): void {
    for (const { key, field } of TEMPERATURES) {
      ensureEl(`${key}Converted`).textContent = this.getConverted(options.map.climate.temperature[field]);
    }
  }

  /** The object is the source: push what it holds into every field that shows it */
  private fillInputs(): void {
    const { temperature, precipitation } = options.map.climate;
    for (const field of ensureEl(DIALOG_ID).querySelectorAll<Field>("[data-key]")) {
      const key = field.dataset.key!;
      const one = TEMPERATURES.find(entry => entry.key === key);
      field.value = String(one ? temperature[one.field] : precipitation);
    }
    this.fillConverted();
    const { latN, latS } = options.map.geography.coordinates;
    ensureEl("climateMapLatitudes").textContent = `${formatLatitude(latN)} – ${formatLatitude(latS)}`;
  }

  private drawPlanetSummary(): void {
    const { equator, northPole, southPole } = options.map.climate.temperature;
    const signed = (value: number) => String(value).replace("-", "−");
    ensureEl("planetClimateSummary").textContent =
      `${signed(northPole)} / ${signed(equator)} / ${signed(southPole)} °C, ${options.map.climate.precipitation}%`;
  }

  /** a globe seen from the equator: a latitude is a straight line on it, so a vertical gradient of the sea-level temperature is exact */
  private drawGlobeFill(): void {
    const temperatures = options.map.climate.temperature;
    const day = ClimateDisplay.getDay();
    const phase = day === null ? 0 : Climate.getPhase(day);
    const getTemperature = (latitude: number) =>
      Heat.getAnnual(latitude, temperatures) + phase * Heat.getSwing(latitude, 0);
    const getY = (latitude: number) => (1 - Math.sin((latitude * Math.PI) / 180)) / 2; // share of the height

    const stops: string[] = [];
    for (let latitude = 90; latitude >= -90; latitude -= 5) {
      const color = getTemperatureColor(getTemperature(latitude));
      stops.push(`<stop offset="${rn(getY(latitude) * 100, 2)}%" stop-color="${color}" />`);
    }
    ensureEl("climateGlobeFill").innerHTML = stops.join("");
  }

  /** the Map's frame and the prevailing flow on the globe: redrawn only when they change, as it restarts the streaks */
  private drawGlobe(): void {
    const { lonW, lonE, latN, latS } = options.map.geography.coordinates;
    const projection = geoOrthographic()
      .translate([100, 100])
      .scale(100)
      .clipAngle(90)
      .rotate([-(lonW + lonE) / 2, 0]);
    const path = geoPath(projection);
    const globe = select("#climateGlobe");
    globe.select(".grat").attr("d", round(path(geoGraticule().step([30, 30])()) ?? ""));
    const area = geoGraticule()
      .extent([
        [lonW, latN],
        [lonE, latS]
      ])
      .outline();
    globe.select(".area").attr("d", round(path(area) ?? ""));

    // streaks of the prevailing flow drawn on the surface, a dash running along each the way the air goes
    const { winds } = options.map.climate;
    const centre = (lonW + lonE) / 2;
    const streaks: string[] = [];
    for (let latitude = -75; latitude <= 75; latitude += 10) {
      const [east, south] = Winds.getPrevailing(winds, latitude);
      const cos = Math.max(0.2, Math.cos((latitude * Math.PI) / 180));
      const step = 24 / cos; // the same room between streaks on every parallel
      const shift = (latitude / 10) % 2 ? step / 2 : 0; // rows staggered
      for (let offset = -84 + shift; offset <= 84; offset += step) {
        const at = (share: number) =>
          projection([centre + offset + (east * share * FLOW) / cos, latitude - south * share * FLOW]);
        const points = [at(-0.5), at(0), at(0.5)];
        if (points.some(point => !point)) continue;
        const d = `M${points.map(point => point!.map(value => rn(value, 1)).join(",")).join("L")}`;
        const delay = rn(-Math.random() * 2.4, 2);
        streaks.push(`<path d="${d}" pathLength="36" style="animation-delay: ${delay}s" />`);
      }
    }
    globe.select(".flow").html(streaks.join(""));
  }

  /** the winds, north to south: latitude, a dial that turns it, where it comes from in degrees */
  private drawWinds(): void {
    const { winds } = options.map.climate;
    const ticks = [0, 45, 90, 135, 180, 225, 270, 315]
      .map(a => `<line x1="0" y1="-10" x2="0" y2="${a % 90 ? -8.5 : -7.5}" transform="rotate(${a})" />`)
      .join("");
    const rows = winds
      .map((wind, index) => ({ wind, index }))
      .sort((a, b) => b.wind.latitude - a.wind.latitude)
      .map(({ wind, index }) => {
        const side = wind.latitude >= 0 ? 1 : -1;
        return /* html */ `<tr data-wind="${index}">
          <td><input type="number" data-wind-latitude min="0" max="90" step="1" value="${Math.abs(rn(wind.latitude))}" data-tip="${t("Latitude")}" /><button data-wind-side="${side}" data-tip="${t("Hemisphere: click to switch")}">${side > 0 ? "N" : "S"}</button></td>
          <td><svg class="dial" width="1.9em" height="1.9em" viewBox="-12 -12 24 24" data-tip="${t("Drag to turn")}">
            <circle r="10" />${ticks}<path transform="rotate(${wind.direction})" d="M0,6 V-8 M-2.6,-5 L0,-8 L2.6,-5" />
          </svg></td>
          <td class="muted wide" data-tip="${t("Where the wind blows from")}">${t("from")} <input type="number" data-wind-from step="1" value="${getOpposite(wind.direction)}" />° <i>${Winds.getCompass(wind.direction)}</i></td>
          <td><button data-remove-wind class="icon-trash-empty" data-tip="${t("Remove")}" ${winds.length > 1 ? "" : "disabled"}></button></td>
        </tr>`;
      });
    ensureEl("climateWindList").innerHTML = rows.join("");
    ensureEl("windsClimateSummary").textContent = String(winds.length);
    this.drawWindBands();
  }

  /** while the winds are open, each lies on the Map as a dashed belt at its latitude with arrows along it; a belt drags north or south, a click turns it */
  private drawWindBands(): void {
    findEl(WINDS_ID)?.remove();
    if (!openSections.has("winds")) return;
    const { width, height } = options.map.graph;
    const { latN, latT } = options.map.geography.coordinates;
    const layer = select(Layers.get("controls").getEl()).append("g").attr("id", WINDS_ID);
    const arrow = "M0,9 V-9 M-4,-4 L0,-9 L4,-4";
    const step = Math.max(80, width / 10);

    options.map.climate.winds.forEach((wind, index) => {
      const y = ((latN - wind.latitude) / latT) * height;
      if (y < 0 || y > height) return;
      const group = layer.append("g").attr("transform", `translate(0 ${rn(y, 1)})`);
      group.append("line").attr("class", "belt").attr("x2", width);
      for (let x = step / 2; x < width; x += step) {
        for (const look of ["arrow halo", "arrow"]) {
          group
            .append("path")
            .attr("class", look)
            .attr("d", arrow)
            .attr("transform", `translate(${rn(x, 1)} 0) rotate(${wind.direction})`);
        }
      }
      const grip = group.append("line").attr("class", "grip").attr("x2", width);
      grip.attr("data-tip", t("Drag to move north or south. Click to turn, Shift+click to turn back"));

      let latitude = wind.latitude;
      let moved = false;
      grip.call(
        drag<SVGLineElement, unknown>()
          .container(() => layer.node() as SVGGElement)
          .on("start", () => {
            moved = false;
            group.classed("dragging", true);
          })
          .on("drag", (event: HandleDrag) => {
            moved = true;
            const at = minmax(event.y, 0, height);
            latitude = rn(latN - (at / height) * latT);
            group.attr("transform", `translate(0 ${rn(at, 1)})`);
          })
          .on("end", (event: HandleDrag) => {
            group.classed("dragging", false);
            const back = (event.sourceEvent as MouseEvent | undefined)?.shiftKey;
            const direction = moved ? wind.direction : getNextDirection(wind.direction, back ? -1 : 1);
            if (latitude === wind.latitude && direction === wind.direction) return;
            const winds = options.map.climate.winds.map((one, i) => (i === index ? { latitude, direction } : one));
            this.setWinds(winds);
          })
      );
    });
  }

  /** latitude or direction of a wind */
  private readonly onWindChange = (event: Event): void => {
    const input = event.target as HTMLInputElement;
    const row = input.closest<HTMLElement>("[data-wind]");
    if (!row) return;
    const index = Number(row.dataset.wind);
    const { winds } = options.map.climate;
    if (input.matches("[data-wind-from]")) {
      const direction = input.value ? getOpposite(input.valueAsNumber) : winds[index].direction;
      this.setWinds(winds.map((wind, i) => (i === index ? { ...wind, direction } : wind)));
      return;
    }
    const value = row.querySelector<HTMLInputElement>("[data-wind-latitude]")!.valueAsNumber || 0;
    const side = Number(row.querySelector<HTMLElement>("[data-wind-side]")!.dataset.windSide);
    const latitude = Math.max(-90, Math.min(90, value * side));
    this.setWinds(winds.map((wind, i) => (i === index ? { ...wind, latitude } : wind)));
  };

  /** the bin removes a wind, N or S moves it to the other hemisphere */
  private readonly onWindClick = (event: Event): void => {
    const target = event.target as HTMLElement;
    const row = target.closest<HTMLElement>("[data-wind]");
    if (!row) return;
    const index = Number(row.dataset.wind);
    const { winds } = options.map.climate;
    if (target.closest("[data-remove-wind]")) this.setWinds(winds.filter((_, i) => i !== index));
    else if (target.closest("[data-wind-side]"))
      this.setWinds(winds.map((wind, i) => (i === index ? { ...wind, latitude: -wind.latitude } : wind)));
  };

  /** a dial turns its wind while dragged; let go, it applies */
  private readonly turnWind = (event: PointerEvent): void => {
    const dial = (event.target as Element).closest<SVGSVGElement>("svg.dial");
    const row = dial?.closest<HTMLElement>("[data-wind]");
    if (!dial || !row) return;
    const index = Number(row.dataset.wind);
    const before = options.map.climate.winds[index].direction;
    let direction = before;
    const turn = (e: PointerEvent) => {
      const box = dial.getBoundingClientRect();
      const [dx, dy] = [e.clientX - (box.left + box.width / 2), e.clientY - (box.top + box.height / 2)];
      direction = (Math.round((Math.atan2(dx, -dy) * 180) / Math.PI / 5) * 5 + 360) % 360;
      dial.querySelector("path")!.setAttribute("transform", `rotate(${direction})`);
      row.querySelector<HTMLInputElement>("[data-wind-from]")!.value = String(getOpposite(direction));
      row.querySelector("i")!.textContent = Winds.getCompass(direction);
    };
    const end = () => {
      dial.removeEventListener("pointermove", turn);
      dial.removeEventListener("pointerup", end);
      dial.removeEventListener("pointercancel", end);
      if (direction === before) return;
      this.setWinds(options.map.climate.winds.map((wind, i) => (i === index ? { ...wind, direction } : wind)));
    };
    dial.setPointerCapture(event.pointerId);
    turn(event);
    dial.addEventListener("pointermove", turn);
    dial.addEventListener("pointerup", end);
    dial.addEventListener("pointercancel", end);
  };

  /** a new wind goes in the widest gap between the winds, blowing as the nearest one does */
  private readonly addWind = (): void => {
    const { winds } = options.map.climate;
    const latitudes = [90, ...winds.map(wind => wind.latitude).sort((a, b) => b - a), -90];
    let latitude = 0;
    let widest = 0;
    for (let i = 1; i < latitudes.length; i++) {
      const gap = latitudes[i - 1] - latitudes[i];
      if (gap > widest) [widest, latitude] = [gap, rn((latitudes[i - 1] + latitudes[i]) / 2)];
    }
    const nearest = winds.reduce((a, b) => (Math.abs(b.latitude - latitude) < Math.abs(a.latitude - latitude) ? b : a));
    this.setWinds([...winds, { latitude, direction: nearest.direction }]);
  };

  /** winds set by hand are kept for the next map */
  private setWinds(winds: PrevailingWind[]): void {
    Climate.setWinds(winds);
    Pins.set("winds", options.map.climate.winds);
    this.drawWinds();
    this.drawGlobe();
    Layers.show("winds");
    this.applyChange();
  }

  private readonly restoreWinds = (): void => {
    Climate.restoreWinds();
    Pins.clear("winds");
    this.drawWinds();
    this.drawGlobe();
    this.applyChange();
  };

  /** the sections of the inputs; on the Map the symbols of the kinds that are shown and what those change */
  private drawInputs(): void {
    this.inputsKey = JSON.stringify([KINDS.map(list), ClimateDisplay.getDay()]);
    const picked = this.getPicked();
    if (!picked || !this.shown.has(picked.kind)) this.picked = null;
    this.drawSections();
    this.drawOverlay();
    this.tell();
  }

  /** drop the user's monsoons, or gyres, for the ones the climate places itself */
  private restorePlaced(kind: "monsoons" | "gyres"): void {
    Climate.restorePlaced(kind);
    this.picked = null;
    this.drawInputs();
    this.applyChange();
  }

  /**
   * A band folds its section, and a kind's section open is the kind shown on the Map; its plus waits for a click on the Map.
   * The row of an input picks it, its bin removes it: one the model placed is then the model's again
   */
  private readonly onTableClick = (event: Event): void => {
    const target = event.target as HTMLElement;
    const body = target.closest<HTMLElement>("[data-section]");
    const section = body?.dataset.section;
    if (!section || target.closest("input, label, i[data-locked]")) return;
    const kind = KINDS.includes(section as Kind) ? (section as Kind) : null;
    const row = target.closest<HTMLElement>("tr")?.dataset.row;

    const reset = target.closest<HTMLElement>("[data-reset]")?.dataset.reset;
    if (reset) return void this.resetSetting(reset);
    if (kind && kind !== "anomalies" && target.closest("[data-restore-placed]")) return void this.restorePlaced(kind);
    if (kind && target.closest("[data-add]")) {
      const unpress = () => {
        this.adding = null;
        findEl("climateTable")?.querySelector("[data-add].pressed")?.classList.remove("pressed");
      };
      const armed = toggleMapPlacement(
        `climateAdd_${kind}`,
        this.addOnClick,
        t("Click on map to place it"),
        undefined,
        unpress
      );
      if (armed) this.adding = kind;
      return;
    }
    if (row && target.closest("[data-remove]")) {
      const [of, index] = row.split(":") as [Kind, string];
      this.picked = null;
      return void this.setInputs(
        of,
        list(of).filter((_, i) => i !== Number(index))
      );
    }
    if (row) return void this.pick(row);
    if (target.closest("button") || !target.closest(".band")) return;

    // fold or unfold
    const closed = body.classList.toggle("closed");
    if (!kind) {
      if (closed) openSections.delete(section);
      else openSections.add(section);
      if (section === "winds") this.drawWindBands();
      if (!closed) this.reveal(`[data-section="${section}"]`);
      return;
    }
    if (closed) {
      this.shown.delete(kind);
      if (this.getPicked()?.kind === kind) this.picked = null;
    } else this.shown.add(kind);
    this.drawInputs();
    if (!closed) this.reveal(`[data-section="${section}"]`);
  };

  /** scroll the sections to what was just opened or picked */
  private reveal(selector: string): void {
    findEl("climateTable")?.querySelector(selector)?.scrollIntoView({ block: "nearest" });
  }

  private readonly addOnClick = (event: MouseEvent): void => {
    const [x, y] = getMapPoint(event);
    const kind = this.adding;
    if (!kind) return;
    // the same on the globe whatever the Map shows of it, as far as it fits
    const { width, height } = options.map.graph;
    const degree = height / options.map.geography.coordinates.latT;
    const reach = rn(Math.min(DEFAULT_REACH * degree, Math.min(width, height) / 2));
    const placed = { x, y, reach };
    const entry =
      kind === "anomalies"
        ? { ...placed, temperature: 5, precipitation: 0 }
        : { ...placed, strength: kind === "monsoons" ? 100 : 50 };
    stopMapPlacement();
    this.shown.add(kind); // what is placed is seen
    this.picked = `${kind}:${list(kind).length}`;
    this.setInputs(kind, [...list(kind), entry]);
    this.reveal(".picked + .values");
  };

  /** a tick makes a kind, or one input, active or not; a number is a value of the picked input */
  private readonly onInputChange = (event: Event): void => {
    const input = event.target as HTMLInputElement;
    if (input.dataset.active !== undefined) {
      const row = input.closest<HTMLElement>("tr")?.dataset.row;
      const section = input.closest<HTMLElement>("[data-section]")?.dataset.section;
      if (row) this.setActive((kind, _, index) => `${kind}:${index}` === row, input.checked);
      else this.setActive(kind => kind === section, input.checked);
      return;
    }

    const picked = this.getPicked();
    const field = input.dataset.field;
    if (!picked || !field || Number.isNaN(input.valueAsNumber)) return;
    const entries = list(picked.kind).map((entry, i) => {
      if (i !== picked.index) return entry;
      if (field !== "reach") return { ...entry, [field]: input.valueAsNumber };
      const reach = Math.max(1, input.valueAsNumber); // the radius is its height: a wider one keeps its shape
      const span = "span" in entry && entry.span ? { span: (entry.span * reach) / entry.reach } : {};
      return { ...entry, reach, ...span };
    });
    this.setInputs(picked.kind, entries);
  };

  /** what is under the pointer in the table stands out on the Map, and an input shades the Map with what it alone changes */
  private readonly light = (event: Event): void => {
    const line = event.type === "mouseover" ? (event.target as HTMLElement).closest<HTMLElement>("[data-lit]") : null;
    const lit = line?.dataset.lit ?? null;
    if (lit === this.lit) return;
    this.lit = lit;
    for (const part of findEl(OVERLAY_ID)?.querySelectorAll<SVGGElement>("[data-row]") ?? []) {
      part.classList.toggle("lit", lit !== null && (part.dataset.row === lit || part.classList.contains(lit)));
    }
    this.drawShade();
  };

  /** an input that is not active stays in its place and is left out of the climate */
  private setActive(of: Match, active: boolean): void {
    const changed = KINDS.filter(kind => list(kind).some((entry, index) => of(kind, entry, index)));
    for (const kind of changed) {
      const entries = list(kind).map((entry, index) => (of(kind, entry, index) ? { ...entry, off: !active } : entry));
      this.storeInputs(kind, entries);
    }
    if (!changed.length) return;
    this.drawInputs();
    this.applyChange();
  }

  private setInputs(kind: Kind, entries: Entry[]): void {
    this.storeInputs(kind, entries);
    Layers.show(getLayer(kind, entries.at(-1)));
    this.drawInputs();
    this.applyChange();
  }

  /** every edit goes through the model, which checks it */
  private storeInputs(kind: Kind, entries: Entry[]): void {
    if (kind === "monsoons") Climate.setMonsoons(entries as PlacedInput[]);
    else if (kind === "gyres") Climate.setGyres(entries as PlacedInput[]);
    else Climate.setAnomalies(entries as Anomaly[]);
  }

  /** an input that is picked is shown, with its section open */
  private pick(row: string): void {
    this.picked = this.picked === row ? null : row;
    const picked = this.getPicked();
    if (picked) this.shown.add(picked.kind);
    this.drawInputs();
    this.reveal(".picked + .values");
  }

  private getPicked(): { kind: Kind; index: number; entry: Entry } | null {
    if (!this.picked) return null;
    const [kind, index] = this.picked.split(":") as [Kind, string];
    const entry = list(kind)[+index];
    return entry ? { kind, index: Number(index), entry } : null;
  }

  /** the inputs of a kind, in the order of their lists */
  private getListed(kind: Kind): Listed[] {
    return list(kind).map((entry, index) => ({ kind, entry, row: `${kind}:${index}` }));
  }

  /** what the climate owes to the inputs that match, on the day shown; `on` counts them in even if they are off */
  private getChange(of: Match, on = false): ClimateChange {
    const keep = (choose: (kind: Kind, entry: Entry, index: number) => Entry | null) =>
      Object.fromEntries(
        KINDS.map(kind => [
          kind,
          list(kind)
            .map((entry, index) => choose(kind, entry, index))
            .filter(Boolean)
        ])
      ) as unknown as PlacedInputs;
    const placed = keep((kind, entry, index) => (on && of(kind, entry, index) ? { ...entry, off: false } : entry));
    const without = keep((kind, entry, index) => (of(kind, entry, index) ? null : entry));
    return Climate.getChange(placed, without, ClimateDisplay.getDay());
  }

  /** the inputs and the day an effect is told for */
  private getEffectKey(of: string): string {
    return of === "shown" ? `${this.inputsKey} ${[...this.shown]}` : this.inputsKey;
  }

  private isTold(of: string): boolean {
    return this.effects.get(of)?.key === this.getEffectKey(of);
  }

  /** what the row of an input, or all that is "shown" changes: an input also where it is not active */
  private getEffect(of: string): ClimateChange {
    const key = this.getEffectKey(of);
    const told = this.effects.get(of);
    if (told?.key === key) return told.change;

    const one = of !== "shown";
    const match: Match = one ? (kind, _, index) => `${kind}:${index}` === of : kind => this.shown.has(kind);
    const change = this.getChange(match, one);
    this.effects.set(of, { key, change, range: getRange(change) });
    return change;
  }

  /** the two cells of an effect: the last one told, faded until the one of the inputs as they are now is worked out */
  private getEffectHtml(of: string): string {
    const told = this.effects.get(of);
    const { heat, rain } = told?.range ?? { heat: "…", rain: "" };
    const stale = this.isTold(of) ? "" : "stale";
    return `<td class="heat num ${stale}" data-tip="${t("Change on land")}">${heat}</td><td class="rain num ${stale}" data-tip="${t("Change on land")}">${rain}</td>`;
  }

  /** work out the effects the sections wait for, one at a time so that the dialog stays live */
  private tell(): void {
    clearTimeout(this.work);
    const next = [...ensureEl("climateTable").querySelectorAll<HTMLElement>("[data-effect]")]
      .map(line => line.dataset.effect as string)
      .find(of => !this.isTold(of));
    if (!next) return;

    this.work = window.setTimeout(() => {
      const line = findEl("climateTable")?.querySelector<HTMLElement>(`[data-effect="${next}"]`);
      if (!line) return;
      this.getEffect(next);
      for (const cell of line.querySelectorAll(".heat, .rain")) cell.remove();
      line.querySelector(".value")?.insertAdjacentHTML("afterend", this.getEffectHtml(next));
      if (next === this.lit) this.drawShade();
      this.tell();
    }, 20);
  }

  /** a section for each kind: its header with the count, its inputs and buttons while open */
  private drawSections(): void {
    const container = ensureEl("climateTable");
    for (const section of container.querySelectorAll("[data-kind-section]")) section.remove();
    const html = KINDS.map(kind => {
      const listed = this.getListed(kind);
      const active = listed.filter(({ entry }) => !entry.off).length;
      const open = this.shown.has(kind);
      const header = /* html */ `<header class="band" data-lit="${kind}">
        <b data-tip="${getTip(kind)}">${getLabel(kind, true)}</b><span class="summary">${listed.length}</span>
      </header>`;
      if (!open) return `<section data-section="${kind}" data-kind-section class="closed">${header}</section>`;

      const head = `<thead><tr><td></td><td></td><td class="num">${kind === "anomalies" ? t("Adds") : t("Strength")}</td><td class="num">${t("Temperature")}</td><td class="num">${t("Precipitation")}</td><td></td></tr></thead>`;
      const rows = listed.length
        ? `<table>${head}<tbody>${listed.map(one => this.getEntryHtml(one)).join("")}</tbody></table>`
        : `<div class="muted"><i>${t("None yet")}</i></div>`;
      const restore =
        kind !== "anomalies"
          ? `<button data-restore-placed class="icon-ccw" data-tip="${t("Restore the generated ones")}" ${Climate.isPlacedChanged(kind) ? "" : "disabled"}>${t("Restore")}</button>`
          : "";
      const some = active && active < listed.length ? "data-some" : "";
      const actions = /* html */ `<div class="actions">
        <label><input type="checkbox" class="native" data-active ${active ? "checked" : ""} ${listed.length ? "" : "disabled"} ${some} /> ${t("All active")}</label>
        ${restore}
        <button id="climateAdd_${kind}" data-add data-tip="${t("Click the map to place")}" class="icon-plus ${kind === this.adding ? "pressed" : ""}">${t("Add")}</button>
      </div>`;
      return `<section data-section="${kind}" data-kind-section>${header}<div class="body">${rows}${actions}</div></section>`;
    });
    container.insertAdjacentHTML("beforeend", html.join(""));
    for (const box of container.querySelectorAll<HTMLInputElement>("[data-some]")) box.indeterminate = true; // some of them
  }

  /** the row of an input: whether it is active, what it alone changes; and its values where it is picked */
  private getEntryHtml({ kind, entry, row }: Listed): string {
    const picked = row === this.picked;
    const mark = isAnomaly(entry) ? "±" : getMark(kind, entry);
    const value = isAnomaly(entry) ? getMark(kind, entry) : String(entry.strength).replace("-", "−");
    const line = /* html */ `<tr class="entry ${picked ? "picked" : ""} ${entry.off ? "inactive" : ""}" data-row="${row}" data-lit="${row}" data-effect="${row}" data-tip="${t("Click to edit")}">
        <td><input type="checkbox" class="native" data-active data-tip="${t("Affects the climate")}" ${entry.off ? "" : "checked"} /></td>
        <td data-tip="${getMarkTip(kind, entry)}"><span class="climateMark ${getTone(kind, entry)} ${kind}">${mark}</span></td>
        <td class="value num">${value}</td>
        ${this.getEffectHtml(row)}
        <td class="num">${getRemoveHtml(kind, entry)}</td>
      </tr>`;
    if (!picked) return line;

    const input = (label: string, name: string, value: number, tip: string, attrs = "") =>
      `<label data-tip="${tip}">${label}<input type="number" data-field="${name}" value="${value}" ${attrs} /></label>`;
    const values = isAnomaly(entry)
      ? input("°C", "temperature", entry.temperature, t("Temperature"), 'step="0.5"') +
        input("mm", "precipitation", entry.precipitation, t("Precipitation"), 'step="50"')
      : input(
          t("Strength"),
          "strength",
          entry.strength,
          getTip(kind),
          `min="${kind === "monsoons" ? 0 : -100}" max="100" step="5"`
        );
    const place =
      input("X", "x", entry.x, `${t("Coordinates")}: X, px`) +
      input("Y", "y", entry.y, `${t("Coordinates")}: Y, px`) +
      input(t("Radius"), "reach", entry.reach, `${t("Radius")}, px`, 'min="1"');
    return /* html */ `${line}
      <tr class="values" data-lit="${row}">
        <td colspan="6">${values}${place}</td>
      </tr>`;
  }

  /**
   * the Map is shaded by what one input changes, the one under the pointer in the table or else the picked one,
   * or by what every kind that is shown changes
   */
  private drawShade(): void {
    const group = findEl(OVERLAY_ID)?.querySelector<SVGGElement>(".change");
    if (!group) return;
    const lit = this.lit?.includes(":") && this.isTold(this.lit) ? this.lit : null;
    const of = lit ?? this.picked ?? (this.shown.size ? "shown" : null);
    const shaded = of ? `${of} ${this.getEffectKey(of)}` : "";
    if (shaded === this.shaded) return;
    this.shaded = shaded;
    group.replaceChildren();
    if (of) drawChange(group, this.getEffect(of));
  }

  private drawOverlay(): void {
    findEl(OVERLAY_ID)?.remove();
    const overlay = select(Layers.get("controls").getEl()).append("g").attr("id", OVERLAY_ID);
    overlay.append("g").attr("class", "change");
    this.shaded = "";
    this.drawShade();
    const outlines = overlay.append("g");
    const centres = overlay.append("g"); // above every outline: none of them is in the way of a centre

    for (const kind of KINDS) {
      if (!this.shown.has(kind)) continue;
      this.getListed(kind).forEach(({ entry, row }) => {
        const index = Number(row.split(":")[1]);
        const place = `translate(${entry.x} ${entry.y})`;
        const state = `${row === this.picked ? " picked" : ""}${entry.off ? " inactive" : ""}`;
        const look = `${kind} ${getTone(kind, entry)}${state}`;
        const outline = outlines.append("g").attr("data-row", row).attr("class", look).attr("transform", place);
        const symbol = centres.append("g").attr("data-row", row).attr("class", look).attr("transform", place);
        const both = overlay.selectAll(`[data-row="${row}"]`);
        outline.append("rect").attr("class", "reach");
        const grip = outline.append("rect").attr("class", "grip"); // the outline is too thin to take hold of
        const tip = `${getLabel(kind)}, ${getValue(entry)}. ${t("Drag to move")}`;
        const centre = symbol.append("circle").attr("class", "centre").attr("r", 11).attr("data-tip", tip);
        symbol.append("text").text(getMark(kind, entry));

        const wide = ("span" in entry && entry.span) || entry.reach;
        // round, or flat along the middle where it is wider than tall
        const shape = (tall: number) => {
          const half = (wide * tall) / entry.reach;
          const rects = outline.selectAll("rect").attr("x", -half).attr("y", -tall);
          rects
            .attr("width", 2 * half)
            .attr("height", 2 * tall)
            .attr("rx", Math.min(half, tall));
        };
        shape(entry.reach);
        both.on("mouseenter", () => both.classed("lit", true)).on("mouseleave", () => both.classed("lit", false));

        const moved = { ...entry };
        let dragged = false; // a click alone picks it
        const commit = () => {
          if (!dragged) {
            this.pick(row);
            return;
          }
          this.picked = row;
          const entries = list(kind).map((old, i) => (i === index ? moved : old));
          this.setInputs(kind, entries);
        };
        centre.call(
          drag<SVGCircleElement, unknown>()
            .container(() => overlay.node() as SVGGElement) // steady under a centre that moves
            .on("drag", (event: HandleDrag) => {
              dragged = true;
              moved.x += event.dx;
              moved.y += event.dy;
              both.attr("transform", `translate(${moved.x} ${moved.y})`);
            })
            .on("end", commit)
        );
        let grabbed = 1; // how far from the centre the outline was taken
        grip.call(
          drag<SVGRectElement, unknown>()
            .on("start", (event: HandleDrag) => {
              grabbed = Math.hypot(event.x, event.y) || 1;
            })
            .on("drag", (event: HandleDrag) => {
              dragged = true;
              const size = Math.hypot(event.x, event.y) / grabbed; // it keeps its shape
              moved.reach = Math.max(MIN_REACH, entry.reach * size);
              if ("span" in moved && moved.span) moved.span = (wide * moved.reach) / entry.reach;
              shape(moved.reach);
            })
            .on("end", commit)
        );
      });
    }
  }
}

export const ClimateEditor = new ClimateEditorController();

/** the value a fresh browser starts with */
function getDefault(key: string): number {
  const { temperature, precipitation } = Options.getDefaultOptions().map.climate;
  const field = TEMPERATURES.find(one => one.key === key)?.field;
  return field ? temperature[field] : precipitation;
}

function formatLatitude(value: number): string {
  return `${Math.abs(rn(value))}°${value >= 0 ? "N" : "S"}`;
}

/** where a wind comes from by where it blows to, and back: 0 to 359 */
function getOpposite(direction: number): number {
  return (((rn(direction) + 180) % 360) + 360) % 360;
}

/** the next of the eight compass directions, clockwise or back */
function getNextDirection(direction: number, turn: 1 | -1): number {
  const eighth = turn > 0 ? Math.floor(direction / 45 + 1e-6) + 1 : Math.ceil(direction / 45 - 1e-6) - 1;
  return (((eighth * 45) % 360) + 360) % 360;
}

/** what the climate is solved with: for monsoons and gyres the user's own, or the ones the model places itself */
function list(kind: Kind): Entry[] {
  if (kind === "monsoons") return Climate.getMonsoons();
  return kind === "gyres" ? Climate.getGyres() : options.map.climate.anomalies;
}

/** whether a monsoon is in its winter on the day shown: a high then, a low in summer and for the year, which its rain marks */
function isHigh(monsoon: PlacedInput): boolean {
  const day = ClimateDisplay.getDay();
  if (day === null) return false;
  const { latN, latT } = options.map.geography.coordinates;
  const south = latN - (monsoon.y / options.map.graph.height) * latT < 0;
  return Climate.getPhase(day) * (south ? -1 : 1) < 0;
}

/** a bin for what the user added, a way back for what the model placed and the user changed, nothing for the model's own */
function getRemoveHtml(kind: Kind, entry: Entry): string {
  const generated = "replaces" in entry;
  if (generated && !(options.map.climate[kind] as Entry[] | null)?.includes(entry)) return "";
  return generated
    ? `<button data-remove data-tip="${t("Restore")}" class="icon-ccw"></button>`
    : `<button data-remove data-tip="${t("Remove")}" class="icon-trash-empty"></button>`;
}

function isAnomaly(entry: Entry): entry is Anomaly {
  return "temperature" in entry;
}

function getLabel(kind: Kind, plural = false): string {
  if (kind === "monsoons") return plural ? t("Monsoons") : t("Monsoon");
  if (kind === "gyres") return plural ? t("Gyres") : t("Gyre");
  return plural ? t("Anomalies") : t("Anomaly");
}

function getTip(kind: Kind): string {
  if (kind === "monsoons") return t("Rain from the sea in summer, dry winds from the land in winter");
  if (kind === "gyres") return t("A loop of sea current, warm on one side and cold on the other");
  return t("A place made warmer, colder, wetter or drier");
}

/** "Strength: −38", or what an anomaly adds: the one line a symbol's tip gives of its values */
function getValue(entry: Entry): string {
  const signed = (value: number) => `${value > 0 ? "+" : ""}${value}`.replace("-", "−");
  if (!isAnomaly(entry)) return `${t("Strength")}: ${signed(entry.strength)}`;
  const warmth = entry.temperature ? `${t("Temperature")}: ${signed(entry.temperature)} °C` : "";
  const rain = entry.precipitation ? `${t("Precipitation")}: ${signed(entry.precipitation)} mm` : "";
  return [warmth, rain].filter(Boolean).join(", ") || `${t("Temperature")}: 0 °C`;
}

/** the layer that shows what a kind does */
function getLayer(kind: Kind, entry?: Entry): LayerId {
  if (kind === "monsoons") return "winds";
  if (kind === "gyres") return "currents";
  return entry && isAnomaly(entry) && !entry.temperature ? "precipitation" : "temperature";
}

/** what a symbol shows: the H or L of a monsoon, the turn of a gyre, the values of an anomaly */
function getMark(kind: Kind, entry: Entry): string {
  if (isAnomaly(entry)) {
    const signed = (value: number, unit: string) => (value ? `${value > 0 ? "+" : ""}${value}${unit}` : "");
    return [signed(entry.temperature, "°"), signed(entry.precipitation, "")].filter(Boolean).join(" ") || "0";
  }
  if (kind === "monsoons") return isHigh(entry) ? "H" : "L";
  return entry.strength >= 0 ? "↻" : "↺";
}

/** what a symbol stands for, in a few words */
function getMarkTip(kind: Kind, entry: Entry): string {
  if (isAnomaly(entry)) return t("Anomaly");
  if (kind === "monsoons") return isHigh(entry) ? t("High pressure: dry winds out") : t("Low pressure: wet winds in");
  return entry.strength >= 0 ? t("Gyre turning clockwise") : t("Gyre turning counter-clockwise");
}

/** the colour of a symbol, as on a weather map: a high blue, a low red */
function getTone(kind: Kind, entry: Entry): string {
  if (isAnomaly(entry)) {
    if (entry.temperature) return entry.temperature > 0 ? "warm" : "cold";
    return entry.precipitation >= 0 ? "wet" : "dry";
  }
  if (kind === "monsoons") return isHigh(entry) ? "high" : "low";
  return "gyres";
}

/** "−2…+3 °C" and "+450 mm": the range of a change over the land, in the colours the Map is shaded with */
function getRange({ land, temperature, precipitation }: ClimateChange): Range {
  const monthly = ClimateDisplay.getMonth() > 0; // a month's precipitation, as its layer shows it
  const range = (values: Float32Array, scale: number, step: number, unit: string) => {
    const owed = [...values].filter((_, n) => land[n]).sort((a, b) => a - b);
    if (!owed.length) return "";
    const rare = Math.floor(owed.length * RARE);
    const ends = [Math.min(0, owed[rare]), Math.max(0, owed[owed.length - 1 - rare])];
    const signed = (value: number) =>
      value > 0 ? `<span class="more">+${value}</span>` : `<span class="less">−${-value}</span>`;
    const shown = ends.map(value => rn((value * scale) / step) * step).filter(Boolean);
    return shown.length ? `${shown.map(signed).join("…")} ${unit}` : "";
  };
  return {
    heat: range(temperature, 1, 1, "°C"),
    rain: monthly ? range(precipitation, 1 / 12, 5, "mm") : range(precipitation, 1, 50, "mm")
  };
}

/** a change of climate on the Map: warmer red and colder blue, wetter and drier land dotted green and brown, deeper by steps */
function drawChange(group: SVGGElement, change: ClimateChange): void {
  const { cols, rows, stepX, stepY, land, temperature, precipitation } = change;
  const toPath = ({ coordinates }: ContourMultiPolygon) =>
    coordinates
      .flat()
      .map(ring => `M${ring.map(([x, y]) => `${rn(x * stepX, 1)},${rn(y * stepY, 1)}`).join("L")}Z`)
      .join("");
  const overlay = select(group);
  for (const id of ["climateWetter", "climateDrier"]) {
    const pattern = overlay.append("pattern").attr("id", id).attr("width", 5).attr("height", 5);
    pattern.attr("patternUnits", "userSpaceOnUse").append("circle").attr("cx", 2.5).attr("cy", 2.5).attr("r", 1.2);
  }

  const shade = (values: Float32Array, steps: number[], look: string) => {
    for (const area of contours().size([cols, rows]).thresholds(steps)([...values])) {
      const path = toPath(area);
      if (path) overlay.append("path").attr("class", look).attr("d", path);
    }
  };
  const onLand = precipitation.map((value, n) => (land[n] ? value : 0));
  const reverse = (values: Float32Array) => values.map(value => -value);
  shade(temperature, SHADES.temperature, "warmer");
  shade(reverse(temperature), SHADES.temperature, "colder");
  shade(onLand, SHADES.precipitation, "wetter");
  shade(reverse(onLand), SHADES.precipitation, "drier");
}
