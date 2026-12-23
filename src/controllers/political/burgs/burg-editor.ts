import { type Selection, select } from "d3";
import { Controllers } from "@/controllers";
import { offerNamesIn } from "@/controllers/society/named-places";
import { Markets } from "@/model/economy/markets-generator";
import { Prosperity } from "@/model/economy/prosperity";
import { Climate } from "@/model/physical/climate/climate";
import { Koppen } from "@/model/physical/climate/koppen";
import type { Burg } from "@/model/political/burgs-generator";
import { Burgs } from "@/model/political/burgs-generator";
import { Meanings } from "@/model/society/names/meanings";
import { Toponyms } from "@/model/society/names/toponyms-generator";
import { Dates } from "@/model/story/dates";
import { Lore } from "@/model/story/lore";
import { Tags } from "@/model/tags";
import { convertTemperature, getHeight } from "@/model/units";
import { removeEmblem } from "@/renderers/draw-emblems";
import { EmblemRenderer } from "@/renderers/emblems/renderer";
import { Layers } from "@/renderers/layers";
import { getBurgPreview } from "@/services/burg-preview";
import type { Market } from "@/types/economy";
import { renderDevelopment } from "@/ui/development-view";
import { Dialog } from "@/ui/dialog/dialog";
import { closeEntityDialogs, nameEditButton, noteButton, offerRename, RENAME_OFFER } from "@/ui/dialog/dialog-helpers";
import { EconomyTerms, prosperityTip, renderProsperity } from "@/ui/economy-view";
import { applyDefaultViewboxEvents } from "@/ui/map/viewbox-events";
import { zoomTo } from "@/ui/map/zoom";
import { StatusLine } from "@/ui/status-line";
import { toast } from "@/ui/toasts";
import { openURL } from "@/utils/common-utils";
import { sentences, t } from "@/utils/i18n";
import { ensureEl, getPointer } from "@/utils/node-utils";
import { rn } from "@/utils/number-utils";
import { MAX_ZOOM, PAN_ZOOM_IDENTITY, type PanZoom, panBy, zoomAt } from "@/utils/pan-zoom-utils";
import { errorText } from "@/utils/string-utils";

let selected: Selection<SVGElement, unknown, null, undefined> | null = null;
let selectedId: number | null = null;
let previewTransform: PanZoom = { ...PAN_ZOOM_IDENTITY };
let previewMaxZoom = MAX_ZOOM;
let previewCommittedK = 1;
let previewSettleTimer = 0;
let previewRequest: ReturnType<typeof getBurgPreview> | undefined;
let previewMode: "settlemaker" | "watabou" | "custom" = "custom";

function open(id: number | string): void {
  if (options.app.mode) return;
  if (selectedId === +id && Dialog.isOpen("burgEditor")) {
    ensureEl("burgEditor").closest(".dialog-window")?.classList.remove("dialog-minimized");
    Dialog.open("burgEditor");
    updateGroupsList();
    updateBurgValues();
    return;
  }
  Dialog.closeAll(".stable");
  Layers.show("burgIcons", "labels");

  selectedId = +id;
  selected = select(Layers.get("labels").find()).select<SVGElement>(`[data-label-type='burg'][data-id='${id}']`);
  if (!selected.size()) selected = select(Layers.get("burgIcons").find()).select<SVGElement>(`[data-id='${id}']`);

  renderDialog();
  ensureEl("burgEditor").dataset.entity = `burg:${selectedId}`;
  updateGroupsList();

  Dialog.open("burgEditor", {
    title: t("Edit Burg"),
    onClose: closeBurgEditor,
    onRefresh: showClimate, // the temperature follows the current date
    position: { my: "left top", at: "left+10 top+10", of: "svg" }
  });
  updateBurgValues(); // after opening: moving a loading iframe into the window would restart its navigation
}

function renderDialog(): void {
  Dialog.destroy("burgEditor");
  const editorHtml = /* html */ `<div id="burgEditor" class="dialog" data-burg-id="${getSelectedId()}">
      <style>
        #burgBody > div > div { padding: 0.1em; }
        #burgBody div.label { display: inline-block; width: 6.5em; }
        #burgBody select,
        #burgBody input { width: 9em; }
        #burgEditor .burgFeature { padding: 1px; }
        #burgPreviewObject > iframe { position: absolute; border: none; pointer-events: none; transform-origin: 0 0; }
        #burgEditor .burgFeature.inactive { color: #ddd }
        #burgEditor .burgFeature.inactive:hover { color: #abaaaa }
      </style>
      <div id="burgBody" style="padding-bottom: 0.3em">
        <div style="display: flex; align-items: center; gap: 1em">
          <div style="flex-shrink: 0; width: 12em">
            <div id="burgProvinceAndState" style="font-weight: bold; text-align: center; margin-bottom: 0.5em"></div>
            <svg data-tip="${sentences(t("Burg emblem"), t("Click to edit"))}" class="pointer" viewBox="0 0 200 200" width="13em" height="13em">
              <use id="burgEmblem"></use>
            </svg>
          </div>
          <div style="display: grid; grid-template-columns: 100%; grid-auto-rows: minmax(1.6em, auto); width: 19em">
            <div style="display: flex; white-space: nowrap">
              <span id="burgName" style="margin-right: 0.3em; font-weight: bold"></span>
              <span id="burgMeaning" style="color: #666; margin-right: 0.3em; overflow: hidden; text-overflow: ellipsis"></span>
              ${nameEditButton("burgNameEdit")}
            </div>
            <div data-tip="${t("Select burg group. Groups defines burg icon, label size and style")}">
              <div class="label">${t("Group")}:</div>
              <select id="burgGroup"></select>
              <span id="burgGroupConfigure" data-tip="${t("Configure burg groups")}" class="icon-cog pointer"></span>
            </div>
            <div data-tip="${t("Select burg type. Type slightly affects emblem generation")}">
              <div class="label">${t("Type")}:</div>
              <select id="burgType">
                <option value="Generic">${t("Generic")}</option>
                <option value="River">${t("River")}</option>
                <option value="Lake">${t("Lake")}</option>
                <option value="Naval">${t("Naval")}</option>
                <option value="Nomadic">${t("Nomadic")}</option>
                <option value="Hunting">${t("Hunting")}</option>
                <option value="Highland">${t("Highland")}</option>
              </select>
            </div>
            <div data-tip="${t("Select dominant culture")}">
              <div class="label">${t("Culture")}:</div>
              <select id="burgCulture"></select>
            </div>
            <div data-tip="${t("Set burg population")}">
              <div class="label">${t("Population")}:</div>
              <input id="burgPopulation" type="number" min="0" step="1" />
            </div>
            <div style="white-space: nowrap">
              <div class="label">${t("Climate")}:</div>
              <span id="burgClimate"></span>
              <span
                id="burgTemperatureGraph"
                data-tip="${t("Show temperature graph for the burg")}"
                class="icon-temperature-high pointer"
                style="margin-left: 0.2em"
              ></span>
            </div>
            <div data-tip="${t("Burg height above mean sea level")}">
              <div class="label">${t("Elevation")}:</div>
              <span id="burgElevation"></span> ${t("above sea level")}
            </div>
            <div>
              <div class="label">${t("Features", { context: "burg" })}:</div>
              <span
                id="burgCapital"
                data-tip="${sentences(t("Shows whether the burg is a state capital"), t("Click to toggle"))}"
                data-feature="capital"
                class="burgFeature icon-star pointer"
              ></span>
              <span
                id="burgPort"
                data-tip="${sentences(t("Shows whether the burg is a port"), t("Click to toggle"))}"
                data-feature="port"
                class="burgFeature icon-anchor pointer"
              ></span>
              <span
                id="burgCitadel"
                data-tip="${sentences(t("Shows whether the burg has a citadel (castle)"), t("Click to toggle"))}"
                data-feature="citadel"
                class="burgFeature icon-chess-rook pointer"
                style="font-size: 1.1em"
              ></span>
              <span
                id="burgWalls"
                data-tip="${sentences(t("Shows whether the burg is walled"), t("Click to toggle"))}"
                data-feature="walls"
                class="burgFeature icon-fort-awesome pointer"
              ></span>
              <span
                id="burgPlaza"
                data-tip="${sentences(t("Shows whether the burg is a trade center (market center)"), t("Click to toggle"))}"
                data-feature="plaza"
                class="burgFeature icon-store pointer"
                style="font-size: 1em"
              ></span>
              <span
                id="burgTemple"
                data-tip="${sentences(t("Shows whether the burg is a religious center"), t("Click to toggle"))}"
                data-feature="temple"
                class="burgFeature icon-chess-bishop pointer"
                style="font-size: 1.1em; margin-left: 3px"
              ></span>
              <span
                id="burgShanty"
                data-tip="${sentences(t("Shows whether the burg has a shanty town"), t("Click to toggle"))}"
                data-feature="shanty"
                class="burgFeature icon-campground pointer"
                style="font-size: 1em"
              ></span>
            </div>
            <div id="burgDevelopmentLine" data-tip="${t("Development of the burg's land, 0–100, and its era: what it can make")}">
              <div class="label">${t("Development")}:</div>
              <span id="burgDevelopment"></span>
            </div>
            <div id="burgProsperityLine">
              <div class="label">${t("Prosperity")}:</div>
              <span id="burgProsperity"></span>
            </div>
            <div data-tip="${sentences(EconomyTerms.wealth(), EconomyTerms.product())}">
              <div class="label">${t("Wealth")}:</div>
              <span id="burgWealth"></span>
              <span id="burgWealthEconomy" data-tip="${EconomyTerms.open()}" class="icon-chart-bar pointer" style="margin-left: 0.3em"></span>
            </div>
            <div data-tip="${t("Burg tags (comma-separated)")}">
              <div class="label"><label for="burgTags">${t("Tags")}:</label></div>
              <input
                id="burgTags"
                placeholder="${t("Tags")}"
                autocorrect="off"
                spellcheck="false"
              />
            </div>
          </div>
        </div>
        <div id="burgPreviewSection" data-tip="${t("Burg map preview: scroll to zoom, drag to pan")}" style="display: flex; flex-direction: column">
          <div style="display: flex; justify-content: space-between">
            <span>${t("Burg preview")}:</span>
            <div style="display: flex; gap: 0.5em">
              <i id="burgPreviewReset" data-tip="${t("Reset preview zoom")}" class="icon-ccw pointer"></i>
              <i id="burgLinkOpen" data-tip="${t("Open burg map in a new tab")}" class="icon-link-ext pointer"></i>
            </div>
          </div>
          <div
            id="burgPreviewObject"
            style="overflow: hidden; position: relative; touch-action: none; height: 320px; max-width: 60vw; max-height: 60vh"
          ></div>
        </div>
      </div>
      <div id="burgBottom">
        <button id="burgStyleShow" data-tip="${t("Show")}" class="icon-brush"></button>
        <div id="burgStyleSection" style="display: none">
          <button id="burgStyleHide" data-tip="${t("Hide")}" class="icon-brush"></button>
          <button
            id="burgEditLabelStyle"
            data-tip="${t("Edit label style for burg group in Style Editor")}"
            class="icon-font"
          ></button>
          <button
            id="burgEditGroupStyle"
            data-tip="${t("Edit icon and anchor style for the burg group in Style Editor")}"
            class="icon-dot-circled"
          ></button>
        </div>
        <button id="burgEditLabel" data-tip="${t("Edit this burg label")}" class="icon-font"></button>
        <button id="burgEditEmblem" data-tip="${t("Edit Emblem")}" class="icon-shield-alt"></button>
        <button id="burgSetPreviewLink" data-tip="${t("Set custom burg map URL")}" class="icon-map-o"></button>
        <button id="burgLocate" data-tip="${t("Zoom map and center view in the burg")}" class="icon-target"></button>
        <button
          id="burgEconomyButton"
          data-tip="${EconomyTerms.open()}"
          class="icon-chart-bar"
        ></button>
        <button
          id="burgRelocate"
          data-tip="${t("Relocate burg. Click on map to move the burg")}"
          class="icon-map-pin"
        ></button>
        ${noteButton("burglLegend", t("Edit free text notes (legend)"))}
        <button id="burgLock" class="icon-lock-open" data-lock-tip></button>
        <button
          id="burgRemove"
          data-tip="${t("Remove")}"
          data-shortcut="Delete"
          class="icon-trash fastDelete"
        ></button>
      </div>
    </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", editorHtml);

  ensureEl("burgNameEdit").addEventListener("click", editName);
  ensureEl("burgGroup").addEventListener("change", changeGroup);
  ensureEl("burgGroupConfigure").addEventListener("click", editBurgGroups);
  ensureEl("burgType").addEventListener("change", changeType);
  ensureEl("burgCulture").addEventListener("change", changeCulture);
  ensureEl("burgPopulation").addEventListener("change", changePopulation);
  ensureEl("burgWealthEconomy").addEventListener("click", showBurgEconomy);
  ensureEl("burgTags").addEventListener("change", changeTags);
  ensureEl("burgBody")
    .querySelectorAll<HTMLElement>(".burgFeature")
    .forEach(el => void el.addEventListener("click", toggleFeature));
  ensureEl("burgLinkOpen").addEventListener("click", openBurgLink);
  ensureEl("burgPreviewReset").addEventListener("click", resetPreviewZoom);
  ensureEl("burgPreviewObject").addEventListener("wheel", onPreviewWheel as EventListener, { passive: false });
  ensureEl("burgPreviewObject").addEventListener("dblclick", onPreviewDoubleClick as EventListener);
  ensureEl("burgPreviewObject").addEventListener("pointerdown", onPreviewPointerDown as EventListener);

  ensureEl("burgStyleShow").addEventListener("click", showStyleSection);
  ensureEl("burgStyleHide").addEventListener("click", hideStyleSection);
  ensureEl("burgEditLabelStyle").addEventListener("click", editGroupLabelStyle);
  ensureEl("burgEditGroupStyle").addEventListener("click", editGroupStyle);

  ensureEl("burgEmblem").addEventListener("click", openEmblemEdit);
  ensureEl("burgSetPreviewLink").addEventListener("click", setCustomPreview);
  ensureEl("burgEditEmblem").addEventListener("click", openEmblemEdit);
  ensureEl("burgLocate").addEventListener("click", zoomIntoBurg);
  ensureEl("burgEditLabel").addEventListener("click", editBurgLabel);
  ensureEl("burgRelocate").addEventListener("click", toggleRelocateBurg);
  ensureEl("burglLegend").addEventListener("click", editBurgLegend);
  ensureEl("burgLock").addEventListener("click", toggleBurgLockButton);
  ensureEl("burgRemove").addEventListener("click", removeSelectedBurg);
  ensureEl("burgTemperatureGraph").addEventListener("click", showTemperatureGraph);
  ensureEl("burgEconomyButton").addEventListener("click", showBurgEconomy);
}

function getSelectedId(): number {
  return selectedId ?? +selected!.attr("data-id");
}

function updateGroupsList(): void {
  const groupSelect = ensureEl<HTMLSelectElement>("burgGroup");
  groupSelect.options.length = 0; // remove all options
  for (const { name } of options.map.burgs.groups) {
    groupSelect.options.add(new Option(name, name));
  }
}

function updateBurgValues(): void {
  const id = getSelectedId();
  const b = pack.burgs[id];
  const province = pack.cells.province[b.cell];
  const provinceName = province ? `${pack.provinces[province].fullName}, ` : "";
  const stateName = pack.states[b.state!].fullName || pack.states[b.state!].name;
  ensureEl("burgProvinceAndState").textContent = provinceName + stateName;

  showName(b);
  ensureEl<HTMLSelectElement>("burgGroup").value = b.group!;
  ensureEl<HTMLSelectElement>("burgType").value = b.type || "Generic";
  ensureEl<HTMLInputElement>("burgPopulation").value = String(
    rn(b.population! * options.map.units.population.scale * options.map.units.population.urbanization.rate)
  );
  ensureEl("burgWealth").innerHTML = `🟡 ${rn(b.population! > 0 ? (b.product || 0) / b.population! : 0, 2)}`;
  ensureEl<HTMLInputElement>("burgTags").value = Tags.format(b.tags);

  // update list and select culture
  const cultureSelect = ensureEl<HTMLSelectElement>("burgCulture");
  cultureSelect.options.length = 0;
  const cultures = pack.cultures.filter(c => !c.removed);
  cultures.forEach(c => void cultureSelect.options.add(new Option(c.name, String(c.i), false, c.i === b.culture)));

  showClimate();
  ensureEl("burgElevation").innerHTML = getHeight(pack.cells.h[b.cell]);

  ensureEl("burgCapital").classList.toggle("inactive", !b.capital);
  ensureEl("burgPort").classList.toggle("inactive", !b.port);
  ensureEl("burgCitadel").classList.toggle("inactive", !b.citadel);
  ensureEl("burgWalls").classList.toggle("inactive", !b.walls);
  ensureEl("burgPlaza").classList.toggle("inactive", !b.plaza);
  ensureEl("burgTemple").classList.toggle("inactive", !b.temple);
  ensureEl("burgShanty").classList.toggle("inactive", !b.shanty);
  const living = Prosperity.getBurg(b.i!);
  ensureEl("burgProsperity").innerHTML = living ? renderProsperity(living.prosperity) : "—";
  ensureEl("burgProsperityLine").dataset.tip = living ? prosperityTip(living.prosperity) : EconomyTerms.noData();
  const development = pack.cells.development?.[b.cell];
  ensureEl("burgDevelopment").textContent = development === undefined ? "—" : renderDevelopment(development);

  updateBurgLockIcon();

  // set emblem image
  const coaID = `burgCOA${id}`;
  EmblemRenderer.trigger(coaID, b.coa);
  ensureEl("burgEmblem").setAttribute("href", `#${coaID}`);

  updateBurgPreview(b);
}

/** Show the burg's name and after it what the name says; a proper name says nothing but a gloss of the user's */
function showName(burg: Burg): void {
  ensureEl("burgName").textContent = burg.name!;
  const says = burg.meaning && (burg.meaning.pattern !== "proper" || burg.meaning.gloss);
  const gloss = says ? Meanings.gloss(burg.meaning!) : "";
  const meaning = ensureEl("burgMeaning");
  meaning.hidden = !gloss;
  meaning.textContent = `(${gloss})`;
  meaning.dataset.tip = t("Meaning");
}

function editName(): void {
  const burg = pack.burgs[getSelectedId()];
  void Controllers.NameEditor.openPlace("burg", burg.i, {
    owner: "burgEditor",
    onApply: () => {
      refreshName();
      Layers.draw("labels");
    }
  });
}

function changeGroup(this: HTMLSelectElement): void {
  const id = getSelectedId();
  const burg = pack.burgs[id];
  const was = burg.group;
  Burgs.changeGroup(burg, this.value);
  updateBurgPreview(burg);
  Layers.draw("burgIcons", "labels");

  // a name ends in what the burg is: in another group it may end another way
  const named = Toponyms.regrouped(burg, was);
  if (!named) return void Dialog.close(RENAME_OFFER); // an offer for the group it had is stale
  offerRename(burg.name!, named.name, () => {
    Burgs.setName(burg.i, named);
    if (selectedId === burg.i) refreshName();
    Layers.draw("labels");
  });
}

function changeType(this: HTMLSelectElement): void {
  const id = getSelectedId();
  Burgs.setType(id, this.value);
}

function changeCulture(this: HTMLSelectElement): void {
  const burg = pack.burgs[getSelectedId()];
  const { base } = pack.cultures[burg.culture!];
  Burgs.setCulture(burg.i, +this.value);
  updateBurgPreview(burg);
  offerNamesIn([{ type: "burg", id: burg.i }], base, () => {
    if (selectedId === burg.i) refreshName();
    Layers.draw("labels");
  });
}

function changePopulation(): void {
  const id = getSelectedId();
  const burg = pack.burgs[id];

  const people = ensureEl<HTMLInputElement>("burgPopulation").valueAsNumber;
  if (Number.isFinite(people) && people >= 0) Burgs.setPopulation(id, people);
  updateBurgPreview(burg);
}

function changeTags(): void {
  const burg = pack.burgs[getSelectedId()];
  if (!burg) return;
  const input = ensureEl<HTMLInputElement>("burgTags");
  Tags.set(burg, input.value);
  input.value = Tags.format(burg.tags);
}

function toggleFeature(this: HTMLElement): void {
  const burgId = getSelectedId();
  const burg = pack.burgs[burgId];

  const feature = this.dataset.feature!;
  const value = Number(this.classList.contains("inactive"));

  if (feature === "plaza" && !value) {
    const market = pack.markets?.find(m => m.centerBurgId === burgId);
    if (market) {
      confirmRemoveMarket(market);
      return;
    }
  }

  if (feature === "port") togglePort(burgId);
  else if (feature === "capital") toggleCapital(burgId);
  else Burgs.setBuilding(burgId, feature, Boolean(value));

  this.classList.toggle("inactive", !burg[feature as keyof Burg]);

  updateBurgPreview(burg);
}

function confirmRemoveMarket(market: Market): void {
  Dialog.confirm({
    title: t("Remove"),
    message: `${t("This burg is the center of the market “{{market}}”. Remove the market?", {
      market: Markets.getName(market)
    })}<br>${t("This action cannot be reverted")}`,
    confirm: t("Remove"),
    onConfirm: () => {
      Markets.removeMarket(market.i);
      closeEntityDialogs();
      Layers.draw("markets", "goods", "trade");
      updateBurgValues();
    }
  });
}

function togglePort(burgId: number): void {
  if (tryEdit(() => Burgs.setPort(burgId, !pack.burgs[burgId].port))) Layers.draw("burgIcons");
}

function toggleCapital(burgId: number): void {
  if (pack.burgs[burgId].capital) {
    toast(t("To change capital please assign a capital status to another burg of this state"), "error");
    return;
  }
  if (tryEdit(() => Burgs.setCapital(burgId))) Layers.draw("burgIcons", "labels");
}

/** Run a model edit, showing its validation error as a tip; returns whether it succeeded */
function tryEdit(edit: () => void): boolean {
  try {
    edit();
    return true;
  } catch (error) {
    toast(errorText(error), "error");
    return false;
  }
}

function toggleBurgLockButton(): void {
  const id = getSelectedId();
  Burgs.setLocked(id, !pack.burgs[id].lock);

  updateBurgLockIcon();
}

function updateBurgLockIcon(): void {
  const id = getSelectedId();
  const b = pack.burgs[id];
  if (b.lock) {
    ensureEl("burgLock").classList.remove("icon-lock-open");
    ensureEl("burgLock").classList.add("icon-lock");
  } else {
    ensureEl("burgLock").classList.remove("icon-lock");
    ensureEl("burgLock").classList.add("icon-lock-open");
  }
}

function showStyleSection(): void {
  document.querySelectorAll<HTMLElement>("#burgBottom > button").forEach(el => {
    el.style.display = "none";
  });
  ensureEl("burgStyleSection").style.display = "inline-block";
}

function hideStyleSection(): void {
  document.querySelectorAll<HTMLElement>("#burgBottom > button").forEach(el => {
    el.style.display = "inline-block";
  });
  ensureEl("burgStyleSection").style.display = "none";
}

// the style editor selects groups by bare name, never by the DOM id of the rendered node
function editGroupLabelStyle(): void {
  const burg = pack.burgs[getSelectedId()];
  Dialog.closeAll(".stable");
  void Controllers.StyleEditor.open("labels", burg.label?.group || burg.group);
}

function editBurgLabel(): void {
  const id = getSelectedId();
  Dialog.close("burgEditor");
  Controllers.LabelsEditor.open("burg", id);
}

// the group form carries both the icons and the anchors parts
function editGroupStyle(): void {
  const burg = pack.burgs[getSelectedId()];
  Dialog.closeAll(".stable");
  void Controllers.StyleEditor.open("burgIcons", burg.group);
}

function getPreviewViewport(): { width: number; height: number } {
  const container = ensureEl("burgPreviewObject");
  return { width: container.clientWidth, height: container.clientHeight };
}

// mid-gesture the frame is scaled with a cheap transform; the layout size is committed
// only once the gesture settles, as generators re-render asynchronously on resize.
// canvas-backed generators (watabou) never commit at all: resizing clears their canvas
// to transparent until the next redraw, so their layout is locked at a supersampled
// size on load and zoom stays a pure transform of it
function applyPreviewTransform(): void {
  const container = ensureEl("burgPreviewObject");
  const frame = container.querySelector<HTMLIFrameElement>("iframe");
  if (!frame) return;
  const { k, x, y } = previewTransform;
  frame.style.transform = `translate(${x}px, ${y}px) scale(${k / previewCommittedK})`;
  frame.style.left = "0";
  frame.style.top = "0";
  container.style.cursor = k > 1 ? "grab" : "default";
  clearTimeout(previewSettleTimer);
  if (previewMode === "custom") previewSettleTimer = window.setTimeout(commitPreviewTransform, 200);
}

function commitPreviewTransform(): void {
  if (previewMode !== "custom") return;
  const frame = ensureEl("burgPreviewObject").querySelector<HTMLIFrameElement>("iframe");
  if (!frame) return;
  const { k, x, y } = previewTransform;
  previewCommittedK = k;
  frame.style.width = `${k * 100}%`;
  frame.style.height = `${k * 100}%`;
  frame.style.transform = "none";
  frame.style.left = `${x}px`;
  frame.style.top = `${y}px`;
}

function resetPreviewZoom(): void {
  if (previewMode === "settlemaker") {
    const frame = ensureEl("burgPreviewObject").querySelector("iframe");
    if (frame) frame.contentWindow?.postMessage({ type: "settlemaker:reset-camera" }, new URL(frame.src).origin);
    return;
  }
  previewTransform = { ...PAN_ZOOM_IDENTITY };
  clearTimeout(previewSettleTimer);
  if (previewMode === "watabou") applyPreviewTransform();
  else commitPreviewTransform();
  ensureEl("burgPreviewObject").style.cursor = "default";
}

function previewPointFromEvent(event: MouseEvent): { x: number; y: number } {
  const rect = ensureEl("burgPreviewObject").getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function onPreviewWheel(event: WheelEvent): void {
  if (previewMode === "settlemaker") return;
  event.preventDefault();
  const factor = Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.05 : event.deltaMode ? 1 : 0.002));
  previewTransform = zoomAt(
    previewTransform,
    previewPointFromEvent(event),
    factor,
    getPreviewViewport(),
    previewMaxZoom
  );
  applyPreviewTransform();
}

function onPreviewDoubleClick(event: MouseEvent): void {
  if (previewMode === "settlemaker") return;
  previewTransform = zoomAt(previewTransform, previewPointFromEvent(event), 2, getPreviewViewport(), previewMaxZoom);
  applyPreviewTransform();
}

function onPreviewPointerDown(event: PointerEvent): void {
  if (previewMode === "settlemaker" || previewTransform.k <= 1) return;
  event.preventDefault();
  const container = ensureEl("burgPreviewObject");
  container.setPointerCapture(event.pointerId);
  container.style.cursor = "grabbing";
  let last = { x: event.clientX, y: event.clientY };

  const move = (e: Event) => {
    const p = e as PointerEvent;
    previewTransform = panBy(previewTransform, p.clientX - last.x, p.clientY - last.y, getPreviewViewport());
    last = { x: p.clientX, y: p.clientY };
    applyPreviewTransform();
  };
  const up = () => {
    container.removeEventListener("pointermove", move);
    container.removeEventListener("pointerup", up);
    container.removeEventListener("pointercancel", up);
    container.style.cursor = "grab";
  };
  container.addEventListener("pointermove", move);
  container.addEventListener("pointerup", up);
  container.addEventListener("pointercancel", up);
}

let glMaxTextureSize = 0;
function getGlMaxTextureSize(): number {
  if (!glMaxTextureSize) {
    const gl = document.createElement("canvas").getContext("webgl");
    glMaxTextureSize = gl ? (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) : 4096;
  }
  return glMaxTextureSize;
}

// half the reported limit: the generator's internal render textures pad past the raw canvas size
function getPreviewTextureBudgetK(): number {
  const { width, height } = getPreviewViewport();
  const paneMax = Math.max(width, height, 1);
  return getGlMaxTextureSize() / 2 / (devicePixelRatio * paneMax);
}

async function updateBurgPreview(burg: Burg): Promise<void> {
  const request = getBurgPreview(burg);
  previewRequest = request;
  const { preview, error } = request instanceof Promise ? await request : request;
  if (request !== previewRequest || !Dialog.isOpen("burgEditor")) return;

  const container = ensureEl("burgPreviewObject");
  if (!preview) {
    clearTimeout(previewSettleTimer);
    ensureEl("burgPreviewSection").style.display = error ? "block" : "none";
    container.textContent = error ?? "";
    return;
  }

  ensureEl("burgPreviewSection").style.display = "block";
  if (container.querySelector("iframe")?.getAttribute("src") === preview) return;

  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
  clearTimeout(previewSettleTimer);
  previewMode =
    preview.split(/[?#]/, 1)[0] === "https://settlemaker.com/fmg"
      ? "settlemaker"
      : /^https?:\/\/watabou\.github\.io\//i.test(preview)
        ? "watabou"
        : "custom";
  frame.style.pointerEvents = previewMode === "settlemaker" ? "auto" : "none";
  if (previewMode === "settlemaker") frame.referrerPolicy = "no-referrer";
  if (previewMode === "watabou") {
    const supersample = Math.max(1, Math.min(4, getPreviewTextureBudgetK()));
    previewCommittedK = supersample;
    previewMaxZoom = Math.min(MAX_ZOOM, supersample * 2.5);
  } else {
    previewCommittedK = 1;
    previewMaxZoom = MAX_ZOOM;
  }
  frame.style.width = frame.style.height = `${previewCommittedK * 100}%`;
  frame.src = preview;
  container.replaceChildren(frame);
  if (previewMode === "settlemaker") container.style.cursor = "default";
  else resetPreviewZoom();
}

async function openBurgLink(): Promise<void> {
  const request = previewRequest;
  if (!request) return;
  const { link, error } = await request;
  if (request !== previewRequest) return;
  if (link) openURL(link);
  else if (error) toast(error, "error");
}

async function setCustomPreview(): Promise<void> {
  const id = getSelectedId();
  const burg = pack.burgs[id];

  const request = previewRequest;
  if (!request) return;
  const current = (await request).link || "";
  if (request !== previewRequest) return;

  Dialog.prompt(
    t(
      "Provide custom URL to the burg map. It can be a link to a generator or just an image. Leave empty to use the default map preview"
    ),
    { default: current, required: false },
    link => {
      if (selectedId !== id) return;
      try {
        Burgs.setLink(id, String(link ?? ""));
      } catch (error) {
        toast(errorText(error), "error");
      }
      updateBurgPreview(burg);
    }
  );
}

function openEmblemEdit(): void {
  const id = getSelectedId();
  const burg = pack.burgs[id];
  void Controllers.EmblemsEditor.open("burg", `burgCOA${id}`, burg);
}

function zoomIntoBurg(): void {
  const id = getSelectedId();
  const burg = pack.burgs[id];
  zoomTo(burg.x, burg.y, 8, 2000);
}

let isCellsLayerForced = false; // the cells layer is turned on for the relocation mode

function toggleRelocateBurg(): void {
  ensureEl("burgRelocate").classList.toggle("pressed");
  if (ensureEl("burgRelocate").classList.contains("pressed")) {
    select<SVGGElement, unknown>("#viewbox").style("cursor", "crosshair").on("click", relocateBurgOnClick);
    StatusLine.pin("burgRelocate", t("Click on map to relocate burg. Hold Shift for continuous move"));
    if (!Layers.isOn("cells")) {
      Layers.show("cells");
      isCellsLayerForced = true;
    }
  } else {
    StatusLine.unpin("burgRelocate");
    applyDefaultViewboxEvents();
    if (isCellsLayerForced) {
      Layers.hide("cells");
      isCellsLayerForced = false;
    }
  }
}

function relocateBurgOnClick(this: SVGGElement, event: MouseEvent): void {
  const [x, y] = getPointer(event, this);
  if (!tryEdit(() => Burgs.move(getSelectedId(), x, y))) return;
  Layers.draw("burgIcons", "labels", "routes", "goods", "markets", "trade");
  updateBurgPreview(pack.burgs[getSelectedId()]);
  if (event.shiftKey === false) toggleRelocateBurg();
}

function editBurgLegend(): void {
  void Controllers.NotesEditor.open({ type: "burg", id: getSelectedId() });
}

/** the Köppen class of the burg and its temperature on the current date */
function showClimate(): void {
  const burg = pack.burgs[getSelectedId()];
  if (!burg || burg.removed) return; // regenerated away
  const { cell } = burg;
  const climate = Koppen.getClass(cell);
  const temperature = Climate.getDay(Lore.getDay()).temp[pack.cells.g[cell]];
  const { month, day } = options.map.lore.calendar;
  const shown = ensureEl("burgClimate");
  shown.textContent = `${Koppen.getShortName(climate)}, ${convertTemperature(temperature)}`;
  shown.parentElement!.dataset.tip = sentences(
    Koppen.getLabel(climate),
    `${t("Temperature")}, ${day} ${Dates.monthName(month)}`
  );
}

function showTemperatureGraph(): void {
  const id = getSelectedId();
  void Controllers.TemperatureGraph.open(id);
}

function showBurgEconomy(): void {
  const id = getSelectedId();
  Controllers.BurgEconomyOverview.open(id);
}

function removeSelectedBurg(): void {
  const burgId = getSelectedId();
  const burg = pack.burgs[burgId];

  if (burg.capital) {
    Dialog.message({
      message: /* html */ `${sentences(t("You cannot remove the capital"), t("You must change the state capital first"))}`,
      title: t("Remove")
    });
  } else if (pack.markets?.some(m => m.centerBurgId === burgId)) {
    Dialog.message({
      message: /* html */ `${t("You cannot remove a market center burg. Please remove the market first")}`,
      title: t("Remove")
    });
  } else {
    Dialog.confirm({
      title: t("Remove"),
      message: `${t("Are you sure you want to remove the burg?")}<br>${t("This action cannot be reverted")}`,
      confirm: t("Remove"),
      onConfirm: () => {
        Burgs.remove(burgId);
        closeEntityDialogs();
        removeEmblem("burg", burgId);
        Layers.draw("burgIcons", "labels", "goods", "trade");
        Dialog.close("burgEditor");
      }
    });
  }
}

function editBurgGroups(): void {
  Controllers.BurgGroupEditor.open();
}

function closeBurgEditor(): void {
  clearTimeout(previewSettleTimer);
  if (ensureEl("burgRelocate").classList.contains("pressed")) toggleRelocateBurg();
  selected = null;
  selectedId = null;
  previewRequest = undefined;
  ensureEl("burgPreviewObject").replaceChildren();
  Dialog.destroy("burgEditor");
}

function refreshName(burg = selectedId === null ? undefined : pack.burgs[selectedId]): void {
  if (!burg || selectedId !== burg.i || !Dialog.isOpen("burgEditor")) return;
  showName(burg);
  void updateBurgPreview(burg);
}

export const BurgEditor = { open, refreshName };
