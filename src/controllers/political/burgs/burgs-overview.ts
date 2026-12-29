import { type HierarchyCircularNode, pack as packLayout, select, stratify } from "d3";
import { Controllers } from "@/controllers";
import { Markets } from "@/model/economy/markets-generator";
import { Prosperity } from "@/model/economy/prosperity";
import { BurgPreview } from "@/model/political/burg-preview/burg-preview";
import { Burgs } from "@/model/political/burgs-generator";
import { Meanings } from "@/model/society/names/meanings";
import { Tags } from "@/model/tags";
import { convertTemperature, getHeight, getTemperatureLikeness } from "@/model/units";
import { removeEmblem } from "@/renderers/draw-emblems";
import { Layers } from "@/renderers/layers";
import { Csv } from "@/services/io/csv";
import type { Burg } from "@/types/burg";
import { developmentTip } from "@/ui/development-view";
import { Dialog } from "@/ui/dialog/dialog";
import { closeEntityDialogs } from "@/ui/dialog/dialog-helpers";
import { applyLineHighlighting } from "@/ui/dialog/highlighting";
import { bindColumnSorting, sortDataByColumns } from "@/ui/dialog/sorting";
import { dialogState } from "@/ui/dialog/state";
import {
  type EditorColumn,
  initColumnVisibility,
  initEditorTable,
  renderEditorHeader,
  renderEditorPagination,
  type TableView
} from "@/ui/dialog/table";
import {
  adjustmentsFromText,
  adjustmentsToText,
  BURG_FIGURES,
  EconomyTerms,
  getBurgFigures,
  getFlows,
  prosperityTip,
  renderProsperityPercent
} from "@/ui/economy-view";
import { Tooltip } from "@/ui/hover-tooltip";
import { Camera } from "@/ui/map/camera";
import { toast } from "@/ui/toasts";
import { getLatitude, getLongitude } from "@/utils/common-utils";
import { sentences, t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { rn, si } from "@/utils/number-utils";

type Filters = { stateId?: number | null; cultureId?: number | null };
type FilterState = { search: string; stateId: number; cultureId: number };

const dialogId = "burgsOverview" as const;
const CSV_COLUMNS = [
  "Id",
  "Burg",
  "Meaning",
  "Province",
  "Province Full Name",
  "State",
  "State Full Name",
  "Culture",
  "Religion",
  "Group",
  "Type",
  "Population",
  "Market",
  "Product",
  "Wealth",
  "Prosperity",
  "Balance",
  "Adjustments",
  "X",
  "Y",
  "Latitude",
  "Longitude",
  "Elevation",
  "Temperature",
  "Temperature likeness",
  "Capital",
  "Port",
  "Citadel",
  "Walls",
  "Plaza",
  "Temple",
  "Shanty Town",
  "Emblem",
  "Preview link",
  "Tags"
];
const position = { my: "right top", at: "right-10 top+10", of: "svg" };
let filterState: FilterState;

const columns: EditorColumn<Burg>[] = [
  { key: "locate", width: "0.8em", permanent: true },
  {
    key: "name",
    label: t("Burg"),
    width: "8em",
    permanent: true,
    sortBy: b => b.name || "",
    sortType: "alpha"
  },
  {
    key: "province",
    label: t("Province"),
    width: "8em",
    hidden: true,
    mobileHidden: true,
    sortType: "alpha",
    sortBy: b => {
      const p = pack.cells.province[b.cell];
      return p ? pack.provinces[p]?.name || "" : "";
    }
  },
  {
    key: "state",
    label: t("State"),
    width: "7em",
    sortBy: b => pack.states[b.state!]?.name || "",
    sortType: "alpha"
  },
  {
    key: "culture",
    label: t("Culture"),
    width: "7em",
    mobileHidden: true,
    sortBy: b => pack.cultures[b.culture!]?.name || "",
    sortType: "alpha"
  },
  {
    key: "group",
    label: t("Group"),
    width: "7em",
    mobileHidden: true,
    sortBy: b => b.group || "",
    sortType: "alpha"
  },
  {
    key: "population",
    label: t("Population"),
    width: "7em",
    defaultSort: "desc",
    sortBy: b => b.population! * options.map.units.population.scale * options.map.units.population.urbanization.rate
  },
  {
    key: "grossproduct",
    label: t("Product"),
    width: "6.5em",
    hidden: true,
    mobileHidden: true,
    sortBy: b => rn(b.product || 0, 2)
  },
  {
    key: "prosperity",
    label: t("Prosperity"),
    width: "6.5em",
    mobileHidden: true,
    tip: sentences(EconomyTerms.prosperity(), EconomyTerms.openValue()),
    sortBy: b => Prosperity.getBurg(b.i!)?.prosperity ?? -1
  },
  {
    key: "development",
    label: t("Development"),
    width: "7.5em",
    hidden: true,
    mobileHidden: true,
    tip: t("Development of the burg's land, 0–100, and its era"),
    sortBy: b => pack.cells.development?.[b.cell] ?? -1
  },
  {
    key: "productpercapita",
    label: t("Wealth"),
    width: "6.5em",
    mobileHidden: true,
    tip: sentences(EconomyTerms.wealth(), EconomyTerms.openValue()),
    sortBy: b => rn(b.population! > 0 ? (b.product || 0) / b.population! : 0, 2)
  },
  {
    key: "treasury",
    label: t("Balance"),
    width: "6.5em",
    hidden: true,
    mobileHidden: true,
    sortBy: b => rn(b.treasury || 0, 2)
  },
  {
    key: "capital",
    label: t("Capital"),
    icon: "icon-star-empty",
    width: "2.2em",
    mobileHidden: true,
    sortBy: b => (b.capital ? 1 : 0)
  },
  {
    key: "port",
    label: t("Port"),
    icon: "icon-anchor",
    width: "2.2em",
    mobileHidden: true,
    sortBy: b => (b.port ? 1 : 0)
  },
  {
    key: "market",
    label: t("Market"),
    icon: "icon-store",
    width: "2.2em",
    mobileHidden: true,
    sortBy: b => (getCenteredMarket(b) ? 1 : 0)
  },
  {
    key: "citadel",
    label: t("Citadel"),
    icon: "icon-chess-rook",
    width: "2.2em",
    hidden: true,
    mobileHidden: true,
    sortBy: b => (b.citadel ? 1 : 0)
  },
  {
    key: "walls",
    label: t("Walls"),
    icon: "icon-fort-awesome",
    width: "2.2em",
    hidden: true,
    mobileHidden: true,
    sortBy: b => (b.walls ? 1 : 0)
  },
  {
    key: "temple",
    label: t("Temple"),
    icon: "icon-chess-bishop",
    width: "2.2em",
    hidden: true,
    mobileHidden: true,
    sortBy: b => (b.temple ? 1 : 0)
  },
  {
    key: "shanty",
    label: t("Shanty town"),
    icon: "icon-campground",
    width: "2.2em",
    hidden: true,
    mobileHidden: true,
    sortBy: b => (b.shanty ? 1 : 0)
  },
  {
    key: "tags",
    label: t("Tags"),
    width: "10em",
    hidden: true,
    sortBy: b => Tags.format(b.tags),
    sortType: "alpha"
  },
  { key: "edit", width: "1.1em" },
  { key: "lock", width: "1.1em" },
  { key: "remove", width: "1.4em", permanent: true }
];

const burgsTable = initEditorTable<Burg>({
  dialogId,
  getData: () => sortDataByColumns(dialogId, getFilteredBurgs(), columns),
  onUpdate: renderBurgsPage
});

function open(filters: Filters = {}): void {
  if (options.app.mode) return;
  filterState = dialogState.get(dialogId, "filters", () => ({ search: "", stateId: -1, cultureId: -1 }));
  Dialog.closeAll(`#${dialogId}, .stable`);
  Layers.show("burgIcons", "labels");

  if (filters.stateId != null) filterState.stateId = filters.stateId;
  if (filters.cultureId != null) filterState.cultureId = filters.cultureId;
  renderDialog();
  updateFilter();
  updateLockAllIcon();
  burgsTable.reset();

  Dialog.open(dialogId, {
    title: t("Burgs Overview"),
    onClose: closeBurgsOverview,
    width: "fit-content",
    position,
    onRefresh: refreshBurgsEditor
  });
}

function renderDialog(): void {
  Dialog.destroy("burgsOverview");
  const HTML = /* html */ `<div id="burgsOverview" class="dialog stable editorDialog">
      <div id="burgsBody" class="table">${renderEditorHeader({ dialogId, columns })}</div>
      <div id="burgsFilters" data-tip="${t("Apply a filter")}" class="editorFilters">
        <label for="burgsSearch" data-tip="${t("Filter by name, province, state, culture, group, or tag")}"
          >${t("Search")}: <input id="burgsSearch" type="search"
        /></label>
        <label for="burgsFilterState"
          >${t("State")}:
          <select id="burgsFilterState"></select
        ></label>
        <label for="burgsFilterCulture"
          >${t("Culture")}:
          <select id="burgsFilterCulture"></select
        ></label>
      </div>
      <div id="burgsFooter" class="totalLine">
        <div data-tip="${t("Burgs displayed")}" style="margin-left: 5px">
          ${t("Burgs")}:&nbsp;<span id="burgsFooterBurgs">${t("{{shown}} of {{total}}", { shown: 0, total: 0 })}</span>
        </div>
        <div data-tip="${t("Average population")}" style="margin-left: 12px" data-col="population">
          ${t("Avg population")}:&nbsp;<span id="burgsFooterPopulation" style="line-height: 1.4em">0</span>
        </div>
        <div data-tip="${EconomyTerms.prosperity()}" style="margin-left: 12px" data-col="prosperity">
          ${t("Avg prosperity")}:&nbsp;<span id="burgsFooterProsperity">0</span>
        </div>
        <div data-tip="${EconomyTerms.product()}" style="margin-left: 12px" data-col="grossproduct">
          ${t("Avg product")}:&nbsp;<span id="burgsFooterGrossProduct">0</span> 🟡
        </div>
        <div data-tip="${EconomyTerms.wealth()}" style="margin-left: 12px" data-col="productpercapita">
          ${t("Avg wealth")}:&nbsp;<span id="burgsFooterProductPerCapita">0</span> 🟡
        </div>
        <div data-tip="${EconomyTerms.treasury()}" style="margin-left: 12px" data-col="treasury">
          ${t("Avg balance")}:&nbsp;<span id="burgsFooterTreasury">0</span> 🟡
        </div>
      </div>
      <div id="burgsBottom" class="editorToolbar">
        <button id="burgsOverviewRefresh" data-tip="${t("Refresh")}" class="icon-cw"></button>
        <button id="burgsGroupsEditorButton" data-tip="${t("Edit burg groups")}" class="icon-cog"></button>
        <button id="burgsChart" data-tip="${t("Burgs bubble chart")}" class="icon-chart-area"></button>
        <button
          id="regenerateBurgNames"
          data-tip="${t("Regenerate burg names based on assigned culture")}"
          class="icon-retweet"
        ></button>
        <button id="addNewBurg" data-tip="${sentences(t("Add"), t("Hold Shift to add multiple"))}" class="icon-plus"></button>
        <button
          id="burgsExport"
          data-tip="${t("Save data as a CSV file")}"
          class="icon-download"
        ></button>
        <button id="burgsImport" data-tip="${t("Upload data from a CSV file")}" class="icon-upload"></button>
        <button id="burgsLockAll" data-tip="${t("Lock or unlock all burgs")}" class="icon-lock"></button>
        <button
          id="burgsRemoveAll"
          data-tip="${t("Remove all unlocked burgs except for capitals. To remove a capital remove its state first")}"
          class="icon-trash"
        ></button>
      </div>
    </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", HTML);
  ensureEl<HTMLInputElement>("burgsSearch").value = filterState.search;
  bindColumnSorting(dialogId, burgsTable.reset);
  applyLineHighlighting(dialogId, ({ target, cellId }) => {
    const burgId = pack.cells.burg[cellId];
    if (burgId) return burgId;
    const burg = target.closest<SVGElement>(
      "[data-layer=labels] [data-label-type='burg'][data-id], [data-layer=burgIcons] [data-id]"
    );
    return burg ? Number(burg.dataset.id) : undefined;
  });

  initColumnVisibility({
    dialogId,
    columns,
    onUpdate: () => Dialog.update(dialogId, { width: "fit-content", position })
  });

  ensureEl("burgsOverviewRefresh").addEventListener("click", refreshBurgsEditor);
  ensureEl("burgsGroupsEditorButton").addEventListener("click", () => Controllers.BurgGroupEditor.open());
  ensureEl("burgsChart").addEventListener("click", showBurgsChart);
  ensureEl("burgsFilterState").addEventListener("change", onFilterChange);
  ensureEl("burgsFilterCulture").addEventListener("change", onFilterChange);
  ensureEl("burgsSearch").addEventListener("input", onFilterChange);
  ensureEl("regenerateBurgNames").addEventListener("click", regenerateNames);
  ensureEl("addNewBurg").addEventListener("click", () => void Controllers.BurgCreator.toggle());
  ensureEl("burgsExport").addEventListener("click", downloadBurgsData);
  ensureEl("burgsImport").addEventListener("click", () => Csv.pick(uploadBurgsCsv));
  ensureEl("burgsLockAll").addEventListener("click", toggleLockAll);
  ensureEl("burgsRemoveAll").addEventListener("click", triggerAllBurgsRemove);
}

function closeBurgsOverview(): void {
  if (findEl("addBurgTool")?.classList.contains("pressed")) void Controllers.BurgCreator.stop();
  Dialog.destroy("burgsOverview");
}

function refreshBurgsEditor(): void {
  updateFilter();
  burgsTable.reset();
}

function updateFilter(): void {
  const stateFilter = ensureEl<HTMLSelectElement>("burgsFilterState");
  const validStateIds = new Set(pack.states.filter(state => !state.removed).map(state => state.i));
  if (!validStateIds.has(filterState.stateId)) filterState.stateId = -1;
  stateFilter.options.length = 0; // remove all options
  stateFilter.options.add(new Option(t("All"), "-1", false, filterState.stateId === -1));
  stateFilter.options.add(new Option(pack.states[0].name, "0", false, filterState.stateId === 0));
  const statesSorted = pack.states.filter(s => s.i && !s.removed).sort((a, b) => (a.name > b.name ? 1 : -1));
  statesSorted.forEach(
    s => void stateFilter.options.add(new Option(s.name, String(s.i), false, s.i === filterState.stateId))
  );

  const cultureFilter = ensureEl<HTMLSelectElement>("burgsFilterCulture");
  const validCultureIds = new Set(pack.cultures.filter(culture => !culture.removed).map(culture => culture.i));
  if (!validCultureIds.has(filterState.cultureId)) filterState.cultureId = -1;
  cultureFilter.options.length = 0; // remove all options
  cultureFilter.options.add(new Option(t("All"), "-1", false, filterState.cultureId === -1));
  cultureFilter.options.add(new Option(pack.cultures[0].name, "0", false, filterState.cultureId === 0));
  const culturesSorted = pack.cultures.filter(c => c.i && !c.removed).sort((a, b) => (a.name > b.name ? 1 : -1));
  culturesSorted.forEach(
    c => void cultureFilter.options.add(new Option(c.name, String(c.i), false, c.i === filterState.cultureId))
  );
  dialogState.set(dialogId, "filters", filterState);
}

function onFilterChange(): void {
  filterState.search = ensureEl<HTMLInputElement>("burgsSearch").value;
  filterState.stateId = +ensureEl<HTMLSelectElement>("burgsFilterState").value;
  filterState.cultureId = +ensureEl<HTMLSelectElement>("burgsFilterCulture").value;
  dialogState.set(dialogId, "filters", filterState);
  burgsTable.reset();
}

function getFilteredBurgs(): Burg[] {
  const searchText = filterState.search.toLowerCase().trim();

  let filtered = pack.burgs.filter(b => b.i && !b.removed);

  if (searchText) {
    // filter by search text
    filtered = filtered.filter(b => {
      const state = pack.states[b.state!]?.name || "";
      const prov = pack.cells.province[b.cell];
      const province = prov ? pack.provinces[prov]?.name || "" : "";
      const culture = pack.cultures[b.culture!]?.name || "";
      return Tags.matches(searchText, b.name, b.tags, [state, province, culture, b.group]);
    });
  }
  if (filterState.stateId !== -1) filtered = filtered.filter(b => b.state === filterState.stateId); // filtered by state
  if (filterState.cultureId !== -1) filtered = filtered.filter(b => b.culture === filterState.cultureId); // filtered by culture
  return filtered;
}

// totals and footer span the full filtered set, not just the current page
function renderBurgsPage(view: TableView<Burg>): void {
  const body = ensureEl("burgsBody");
  const validCount = pack.burgs.filter(b => b.i && !b.removed).length;

  body.querySelectorAll(":scope > .states").forEach(row => {
    row.remove();
  });
  let lines = "";
  let totalPopulation = 0;
  let totalProduct = 0;
  let totalProductPerCapita = 0;
  let totalTreasury = 0;
  let totalProsperity = 0;
  let measured = 0;

  for (const b of view.all) {
    const population =
      b.population! * options.map.units.population.scale * options.map.units.population.urbanization.rate;
    const grossProduct = rn(b.product || 0, 2);
    const productPerCapita = rn(b.population! > 0 ? (b.product || 0) / b.population! : 0, 2);
    const treasury = rn(b.treasury || 0, 2);
    totalPopulation += population;
    totalProduct += grossProduct;
    totalProductPerCapita += productPerCapita;
    totalTreasury += treasury;
    const living = Prosperity.getBurg(b.i!);
    if (living) {
      totalProsperity += living.prosperity;
      measured++;
    }
  }

  const treasuryTip = EconomyTerms.treasury();
  const openTip = EconomyTerms.open();
  for (const b of view.rows) {
    const population =
      b.population! * options.map.units.population.scale * options.map.units.population.urbanization.rate;
    const grossProduct = rn(b.product || 0, 2);
    const productPerCapita = rn(b.population! > 0 ? (b.product || 0) / b.population! : 0, 2);
    const treasury = rn(b.treasury || 0, 2);
    const living = Prosperity.getBurg(b.i!);
    const market = getCenteredMarket(b);
    const state = pack.states[b.state!].name;
    const prov = pack.cells.province[b.cell];
    const province = prov ? pack.provinces[prov].name : "";
    const culture = pack.cultures[b.culture!].name;

    lines += /* html */ `<div
        class="states"
        data-id=${b.i}
        data-name="${b.name}"
        data-state="${state}"
        data-province="${province}"
        data-culture="${culture}"
        data-group="${b.group}"
        data-population=${population}
        data-grossproduct=${grossProduct}
        data-productpercapita=${productPerCapita}
        data-prosperity="${living ? rn(living.prosperity * 100) : ""}"
        data-treasury=${treasury}
      >
        <span data-tip="${t("Click to zoom")}" class="icon-dot-circled pointer" data-col="locate"></span>
        <input data-tip="${t("Name")}" class="burgName" value="${b.name}" data-col="name" disabled />
        <input data-tip="${t("Burg province")}" value="${province}" data-col="province" disabled />
        <input data-tip="${t("Burg state")}" value="${state}" data-col="state" disabled />
        <input data-tip="${t("Dominant culture")}" value="${culture}" data-col="culture" disabled />
        <input data-tip="${t("Burg group")}" value="${b.group}" data-col="group" disabled />
        <div data-col="population">
          <span data-tip="${t("Burg population")}" class="icon-male"></span>
          <input data-tip="${t("Burg population")}" value=${si(population)} disabled />
        </div>
        <div data-col="grossproduct" class="burgEconomy pointer" data-tip="${sentences(EconomyTerms.product(), openTip)}">
          <span>🟡</span>
          <input class="pointer" value=${grossProduct} readonly />
        </div>
        <div data-col="prosperity" class="burgEconomy pointer" data-tip="${living ? sentences(prosperityTip(living.prosperity), openTip) : EconomyTerms.noData()}">
          ${living ? renderProsperityPercent(living.prosperity) : "—"}
        </div>
        ${
          pack.cells.development
            ? `<div data-tip="${developmentTip(pack.cells.development[b.cell])}" data-col="development">${pack.cells.development[b.cell]}</div>`
            : `<div class="placeholder" data-col="development"></div>`
        }
        <div data-col="productpercapita" class="burgEconomy pointer" data-tip="${sentences(EconomyTerms.wealth(), openTip)}">
          <span>🟡</span>
          <input class="pointer" value=${productPerCapita} readonly />
        </div>
        <div data-col="treasury" class="burgEconomy pointer" data-tip="${sentences(treasuryTip, openTip)}">
          <span>🟡</span>
          <input class="pointer" value=${treasury} readonly />
        </div>
        <span data-col="capital"
          data-tip="${b.capital ? t("This burg is a state capital") : t("This burg is NOT a state capital")}"
          class="icon-star-empty${b.capital ? "" : " inactive"}"></span>
        <span data-col="port" data-tip="${b.port ? t("This burg is a port") : t("This burg is NOT a port")}"
          class="icon-anchor${b.port ? "" : " inactive"}"></span>
        <span data-col="market"
          data-tip="${market ? t("Center of the {{market}} market. Click to open", { market: Markets.getName(market) }) : t("This burg is NOT a market center")}"
          class="icon-store${market ? " pointer" : " inactive"}" data-market="${market?.i ?? ""}"></span>
        <span data-col="citadel" data-tip="${t("Shows whether the burg has a citadel (castle)")}"
          class="icon-chess-rook${b.citadel ? "" : " inactive"}"></span>
        <span data-col="walls" data-tip="${t("Shows whether the burg is walled")}"
          class="icon-fort-awesome${b.walls ? "" : " inactive"}"></span>
        <span data-col="temple" data-tip="${t("Shows whether the burg is a religious center")}"
          class="icon-chess-bishop${b.temple ? "" : " inactive"}"></span>
        <span data-col="shanty" data-tip="${t("Shows whether the burg has a shanty town")}"
          class="icon-campground${b.shanty ? "" : " inactive"}"></span>
        <div data-col="tags">
          <input
            data-tip="${t("Tags (comma-separated)")}"
            class="burgTags"
            value="${Tags.format(b.tags)}"
            placeholder="${t("Tags")}"
            autocorrect="off"
            spellcheck="false"
          />
        </div>
        <span data-col="edit" data-tip="${t("Edit Burg")}" class="icon-pencil"></span>
        <span data-col="lock" class="locks pointer ${
          b.lock ? "icon-lock" : "icon-lock-open inactive"
        }" data-lock-tip></span>
        <span data-col="remove" data-tip="${t("Remove")}" class="icon-trash-empty"></span>
      </div>`;
  }
  body.insertAdjacentHTML("beforeend", lines);

  ensureEl("burgsFooterBurgs").innerHTML = t("{{shown}} of {{total}}", { shown: view.all.length, total: validCount });
  ensureEl("burgsFooterPopulation").innerHTML = view.all.length ? si(totalPopulation / view.all.length) : "0";
  ensureEl("burgsFooterGrossProduct").innerHTML = view.all.length ? String(rn(totalProduct / view.all.length, 2)) : "0";
  ensureEl("burgsFooterProductPerCapita").innerHTML = view.all.length
    ? String(rn(totalProductPerCapita / view.all.length, 2))
    : "0";
  ensureEl("burgsFooterTreasury").innerHTML = view.all.length ? String(rn(totalTreasury / view.all.length, 2)) : "0";
  ensureEl("burgsFooterProsperity").innerHTML = measured ? renderProsperityPercent(totalProsperity / measured) : "—";

  renderEditorPagination(ensureEl("burgsFooter"), view, burgsTable.goto);

  // add listeners
  body.querySelectorAll("div.states").forEach(el => void el.addEventListener("mouseenter", ev => burgHighlightOn(ev)));
  body.querySelectorAll("div.states").forEach(el => void el.addEventListener("mouseleave", () => burgHighlightOff()));
  body.querySelectorAll("div > span.icon-dot-circled").forEach(el => void el.addEventListener("click", zoomIntoBurg));
  body.querySelectorAll("div > span.locks").forEach(el => void el.addEventListener("click", toggleBurgLockStatus));
  body.querySelectorAll("div > span.icon-pencil").forEach(el => void el.addEventListener("click", openBurgEditor));
  body.querySelectorAll<HTMLElement>(".burgEconomy").forEach(el => {
    el.addEventListener("click", () =>
      Controllers.BurgEconomyOverview.open(+(el.closest(".states") as HTMLElement).dataset.id!)
    );
  });
  body.querySelectorAll<HTMLElement>("span.icon-store[data-market]").forEach(el => {
    if (el.dataset.market) el.addEventListener("click", () => Controllers.MarketOverview.open(+el.dataset.market!));
  });
  body.querySelectorAll("div > input.burgTags").forEach(el => void el.addEventListener("change", burgChangeTags));
  body
    .querySelectorAll("div > span.icon-trash-empty")
    .forEach(el => void el.addEventListener("click", triggerBurgRemove));
}

function getCenteredMarket(burg: Burg) {
  return pack.markets.find(market => market.centerBurgId === burg.i);
}

function burgChangeTags(this: HTMLInputElement): void {
  const line = this.closest(".states") as HTMLElement;
  const burgId = Number(line.dataset.id);
  const burg = pack.burgs[burgId];
  if (!burg) return;

  Tags.set(burg, this.value);
  this.value = Tags.format(burg.tags);
  if (filterState.search) burgsTable.refresh();
}

function burgHighlightOn(event: Event): void {
  const burg = +(event.target as HTMLElement).dataset.id!;
  const label = select(Layers.get("labels").find()).select(`[data-label-type='burg'][data-id='${burg}']`);
  if (label.size()) label.classed("drag", true);
}

function burgHighlightOff(): void {
  select(Layers.get("labels").find()).selectAll("text[data-label-type='burg'].drag").classed("drag", false);
}

function zoomIntoBurg(this: HTMLElement): void {
  const burg = +(this.closest(".states") as HTMLElement).dataset.id!;
  const { x, y } = pack.burgs[burg];
  Camera.zoomTo(x, y, 8, 2000);
}

function toggleBurgLockStatus(this: HTMLElement): void {
  const burgId = +(this.closest(".states") as HTMLElement).dataset.id!;

  Burgs.setLocked(burgId, !pack.burgs[burgId].lock);

  if (this.classList.contains("icon-lock")) {
    this.classList.remove("icon-lock");
    this.classList.add("icon-lock-open");
    this.classList.add("inactive");
  } else {
    this.classList.remove("icon-lock-open");
    this.classList.add("icon-lock");
    this.classList.remove("inactive");
  }
}

function openBurgEditor(this: HTMLElement): void {
  const burg = +(this.closest(".states") as HTMLElement).dataset.id!;
  Controllers.BurgEditor.open(burg);
}

function triggerBurgRemove(this: HTMLElement): void {
  const burgId = +(this.closest(".states") as HTMLElement).dataset.id!;
  if (pack.burgs[burgId].capital) {
    toast(sentences(t("You cannot remove the capital"), t("You must change the state capital first")), "error");
    return;
  }
  if (pack.markets?.some(m => m.centerBurgId === burgId)) {
    toast(t("You cannot remove a market center burg. Please remove the market first"), "error");
    return;
  }

  Dialog.confirm({
    title: t("Remove"),
    message: `${t("Are you sure you want to remove the burg?")}<br>${t("This action cannot be reverted")}`,
    confirm: t("Remove"),
    onConfirm: () => {
      Burgs.remove(burgId);
      closeEntityDialogs();
      removeEmblem("burg", burgId);
      burgsTable.refresh();
      Layers.draw("burgIcons", "labels", "goods", "trade");
    }
  });
}

function regenerateNames(): void {
  // regenerate across the full filtered set (all pages), not just the visible page
  Burgs.regenerateNames(getFilteredBurgs().filter(({ lock }) => !lock));

  burgsTable.refresh();
  Layers.draw("labels");
}

// a group (state, culture, province) or a burg in the bubble chart; the parent field depends on the grouping
type BubbleDatum = {
  id: number;
  name?: string;
  color?: string;
  i?: number;
  state?: number | null;
  culture?: number | null;
  province?: number | null;
  parent?: number | null;
  population?: number;
  capital?: number;
  x?: number;
  y?: number;
};
type Bubble = HierarchyCircularNode<BubbleDatum>;

const stratifyBubbles = (data: BubbleDatum[], parentOf: (d: BubbleDatum) => number | null | undefined) =>
  stratify<BubbleDatum>()
    .id(d => String(d.id))
    .parentId(d => {
      const parent = parentOf(d);
      return parent == null ? parent : String(parent);
    })(data)
    .sum(d => d.population ?? 0)
    .sort((a, b) => b.value! - a.value!);

function showBurgsChart(): void {
  // build hierarchy tree
  const states = pack.states.map(s => {
    const color = s.color ? s.color : "#ccc";
    const name = s.fullName ? s.fullName : s.name;
    return { id: s.i, state: s.i ? 0 : null, color, name };
  });

  const burgs = pack.burgs
    .filter(b => b.i && !b.removed)
    .map(b => {
      const id = b.i + states.length - 1;
      const population = b.population;
      const capital = b.capital;
      const province = pack.cells.province[b.cell];
      const parent = province ? province + states.length - 1 : b.state;
      return {
        id,
        i: b.i,
        state: b.state,
        culture: b.culture,
        province,
        parent,
        name: b.name,
        population,
        capital,
        x: b.x,
        y: b.y
      };
    });
  const data: BubbleDatum[] = [...states, ...burgs];
  if (data.length < 2) {
    toast(t("No burgs to show"), "error");
    return;
  }

  const root = stratifyBubbles(data, d => d.state);

  const uiSize = ensureEl<HTMLInputElement>("uiSize").valueAsNumber;
  const width = 150 + 200 * uiSize;
  const height = 150 + 200 * uiSize;
  const margin = { top: 0, right: -50, bottom: -10, left: -50 };
  const w = width - margin.left - margin.right;
  const h = height - margin.top - margin.bottom;
  const treeLayout = packLayout<BubbleDatum>().size([w, h]).padding(3);

  // prepare svg
  const chart = document.createElement("div");
  chart.innerHTML = /* html */ `<select id="burgsTreeType" style="display:block; margin-left:13px; font-size:11px">
      <option value="states" selected>${t("Group by state")}</option>
      <option value="cultures">${t("Group by culture")}</option>
      <option value="parent">${t("Group by province and state")}</option>
      <option value="provinces">${t("Group by province")}</option>
    </select><div id='burgsInfo' style='text-align: center; font-family: var(--sans-serif); font-style: italic; font-size: 12px'>&#8205;</div>`;
  const svg = select(chart)
    .insert("svg", "#burgsInfo")
    .attr("id", "burgsTree")
    .attr("width", width)
    .attr("height", height - 10)
    .attr("stroke-width", 2);
  const graph = svg.append("g").attr("transform", `translate(-50, -10)`);
  chart.querySelector("#burgsTreeType")!.addEventListener("change", updateChart);

  const node = graph
    .selectAll<SVGCircleElement, Bubble>("circle")
    .data(treeLayout(root).leaves())
    .join("circle")
    .attr("data-id", d => d.data.i ?? null)
    .attr("r", d => d.r)
    .attr("fill", d => d.parent!.data.color!)
    .attr("cx", d => d.x)
    .attr("cy", d => d.y)
    .on("mouseenter", (event: MouseEvent, d) => showInfo(event, d))
    .on("mouseleave", (event: MouseEvent) => hideInfo(event))
    .on("click", (_event, d) => Camera.zoomTo(d.data.x!, d.data.y!, 8, 2000));

  function showInfo(ev: MouseEvent, d: Bubble): void {
    select(ev.target as SVGCircleElement)
      .transition()
      .duration(1500)
      .attr("stroke", "#c13119");
    const name = d.data.name;
    const parent = d.parent!.data.name;
    const population = si(
      d.value! * options.map.units.population.scale * options.map.units.population.urbanization.rate
    );

    ensureEl("burgsInfo").innerHTML = /* html */ `${name}. ${parent}. ${`${t("Population")}: ${population}`}`;
    burgHighlightOn(ev);
    Tooltip.show(t("Click to zoom"), ev.target as Element);
  }

  function hideInfo(ev: MouseEvent): void {
    burgHighlightOff();
    if (!ensureEl("burgsInfo")) return;
    ensureEl("burgsInfo").innerHTML = "&#8205;";
    select(ev.target as SVGCircleElement)
      .transition()
      .attr("stroke", null);
    Tooltip.hide(ev.target as Element);
  }

  function updateChart(this: HTMLSelectElement): void {
    const getStatesData = () =>
      pack.states.map(s => {
        const color = s.color ? s.color : "#ccc";
        const name = s.fullName ? s.fullName : s.name;
        return { id: s.i, state: s.i ? 0 : null, color, name };
      });

    const getCulturesData = () =>
      pack.cultures.map(c => {
        const color = c.color ? c.color : "#ccc";
        return { id: c.i, culture: c.i ? 0 : null, color, name: c.name };
      });

    const getParentData = () => {
      const states = pack.states.map(s => {
        const color = s.color ? s.color : "#ccc";
        const name = s.fullName ? s.fullName : s.name;
        return { id: s.i, parent: s.i ? 0 : null, color, name };
      });
      const provinces = pack.provinces
        .filter(p => p.i && !p.removed)
        .map(p => {
          return { id: p.i + states.length - 1, parent: p.state, color: p.color, name: p.fullName };
        });
      return [...states, ...provinces];
    };

    const getProvincesData = () =>
      pack.provinces.map(p => {
        const color = p.color ? p.color : "#ccc";
        const name = p.fullName ? p.fullName : p.name;
        return { id: p.i ? p.i : 0, province: p.i ? 0 : null, color, name };
      });

    const value = (d: BubbleDatum) => {
      if (this.value === "states") return d.state;
      if (this.value === "cultures") return d.culture;
      if (this.value === "parent") return d.parent;
      if (this.value === "provinces") return d.province;
    };

    const mapping: Record<string, () => BubbleDatum[]> = {
      states: getStatesData,
      cultures: getCulturesData,
      parent: getParentData,
      provinces: getProvincesData
    };

    const base = mapping[this.value]();
    burgs.forEach(b => {
      b.id = b.i + base.length - 1;
    });

    const root = stratifyBubbles([...base, ...burgs], value);

    node
      .data(treeLayout(root).leaves())
      .transition()
      .duration(2000)
      .attr("data-id", d => d.data.i ?? null)
      .attr("fill", d => d.parent!.data.color!)
      .attr("cx", d => d.x)
      .attr("cy", d => d.y)
      .attr("r", d => d.r);
  }

  Dialog.message({
    message: chart,
    title: t("Burgs bubble chart"),
    width: "fit-content",
    position: { my: "left bottom", at: "left+10 bottom-10", of: "svg" },
    buttons: []
  });
}

/** The links that draw the burgs, by burg id */
async function getPreviewLinks(): Promise<Map<number, string | undefined>> {
  const links = new Map<number, string | undefined>();
  for (const burg of pack.burgs.filter(b => b?.i && !b.removed)) links.set(burg.i, (await BurgPreview.get(burg))?.link);
  return links;
}

async function downloadBurgsData(): Promise<void> {
  const links = await getPreviewLinks();
  const { coordinates } = options.map.geography;
  const { scale, urbanization } = options.map.units.population;
  const flows = getFlows();
  const headers = [...CSV_COLUMNS, ...BURG_FIGURES].map(column =>
    column === "Elevation" ? `Elevation (${options.map.units.height.unit})` : column
  );
  const rows = pack.burgs
    .filter(b => b.i && !b.removed)
    .map(b => {
      const province = pack.provinces[pack.cells.province[b.cell]];
      const temperature = grid.cells.temp[pack.cells.g[b.cell]];
      const market = Markets.ofBurg(b);
      return [
        b.i,
        b.name,
        b.meaning ? Meanings.write(b.meaning) : "",
        province?.i ? province.name : "",
        province?.i ? province.fullName : "",
        pack.states[b.state!].name,
        pack.states[b.state!].fullName,
        pack.cultures[b.culture!].name,
        pack.religions[pack.cells.religion[b.cell]].name,
        b.group,
        b.type,
        rn(b.population! * scale * urbanization.rate),
        market ? Markets.getName(market) : "",
        rn(b.product || 0, 2),
        rn(b.population! > 0 ? (b.product || 0) / b.population! : 0, 2),
        Prosperity.getBurg(b.i!) ? rn(Prosperity.getBurg(b.i!)!.prosperity * 100) : "",
        rn(b.treasury || 0, 2),
        adjustmentsToText(b.adjustments),
        b.x,
        b.y,
        getLatitude(b.y, coordinates, options.map.graph.height, 2),
        getLongitude(b.x, coordinates, options.map.graph.width, 2),
        parseInt(getHeight(pack.cells.h[b.cell]), 10),
        convertTemperature(temperature),
        getTemperatureLikeness(temperature),
        b.capital ? "capital" : "",
        b.port ? "port" : "",
        b.citadel ? "citadel" : "",
        b.walls ? "walls" : "",
        b.plaza ? "plaza" : "",
        b.temple ? "temple" : "",
        b.shanty ? "shanty town" : "",
        b.coa ? JSON.stringify(b.coa).replace(/"/g, "").replace(/,/g, ";") : "",
        links.get(b.i),
        Tags.format(b.tags),
        ...getBurgFigures(b, flows)
      ];
    });
  Csv.download("Burgs", headers, rows);
}

function triggerAllBurgsRemove(): void {
  const removable = () =>
    pack.burgs.filter(
      b => b.i && !b.removed && !(b.capital || b.lock) && !pack.markets?.some(m => m.centerBurgId === b.i)
    );
  Dialog.confirm({
    title: t("Remove burgs ({{burgs}})", { burgs: removable().length }),
    message: `${t("Are you sure you want to remove all unlocked burgs except for capitals and market centers?")}<br><i>${t("To remove a capital you have to remove its state first")}</i>`,
    confirm: t("Remove"),
    onConfirm: () => {
      for (const burg of removable()) {
        Burgs.remove(burg.i);
        removeEmblem("burg", burg.i);
      }
      closeEntityDialogs();
      burgsTable.refresh();
      Layers.draw("burgIcons", "labels", "goods", "trade");
    }
  });
}

function toggleLockAll(): void {
  const activeBurgs = pack.burgs.filter(b => b.i && !b.removed);
  const allLocked = activeBurgs.every(burg => burg.lock);

  for (const burg of activeBurgs) Burgs.setLocked(burg.i, !allLocked);

  burgsTable.refresh();
  ensureEl("burgsLockAll").className = allLocked ? "icon-lock" : "icon-lock-open";
}

function updateLockAllIcon(): void {
  const allLocked = pack.burgs.every(({ lock, i, removed }) => lock || !i || removed);
  ensureEl("burgsLockAll").className = allLocked ? "icon-lock-open" : "icon-lock";
}

const BUILDING_COLUMNS = [
  ["Citadel", "citadel"],
  ["Walls", "walls"],
  ["Plaza", "plaza"],
  ["Temple", "temple"],
  ["Shanty Town", "shanty"]
] as const;

/** Update existing burgs from a CSV in the export format; a blank building or port cell removes it */
async function uploadBurgsCsv(text: string): Promise<void> {
  const { scale, urbanization } = options.map.units.population;
  const find = (id: number) => (id && pack.burgs[id] && !pack.burgs[id].removed ? pack.burgs[id] : undefined);
  // other rows and this row's own edits change these, so compare with the values as downloaded
  const burgs = pack.burgs.filter(burg => burg?.i && !burg.removed);
  const capitals = new Set(burgs.filter(burg => burg.capital).map(burg => burg.i));
  const links = await getPreviewLinks();
  const updated = await Controllers.CsvUpload.update(
    text,
    [...CSV_COLUMNS, ...BURG_FIGURES],
    { find, units: ["Elevation"], text: ["Burg", "Meaning", "Tags"] },
    (id, row) => {
      const burg = find(id)!;
      row.apply(
        "Culture",
        name => Burgs.setCulture(id, Csv.byName(pack.cultures, name).i),
        pack.cultures[burg.culture!]?.name
      );
      row.named("Burg", "burg", burg); // in the culture set above
      row.apply("Group", group => Burgs.setGroup(id, group), burg.group);
      row.apply("Type", type => Burgs.setType(id, type), burg.type);
      row.apply(
        "Population",
        people => Burgs.setPopulation(id, +people),
        rn(burg.population! * scale * urbanization.rate)
      );
      row.assign(
        "Adjustments",
        text => Burgs.setAdjustments(id, adjustmentsFromText(text)),
        adjustmentsToText(burg.adjustments)
      );
      row.apply("Capital", () => Burgs.setCapital(id), capitals.has(id) ? "capital" : "");
      row.assign("Port", port => Burgs.setPort(id, Boolean(port)), burg.port ? "port" : "");
      for (const [column, building] of BUILDING_COLUMNS)
        row.assign(
          column,
          present => Burgs.setBuilding(id, building, Boolean(present)),
          burg[building] ? column.toLowerCase() : ""
        );
      row.apply("Preview link", url => Burgs.setLink(id, url), links.get(id));
      row.assign("Tags", tags => Tags.set(burg, tags), Tags.format(burg.tags));
    }
  );
  if (!updated) return;

  Layers.draw("burgIcons", "labels", "emblems", "population");
  refreshBurgsEditor();
}

export const BurgsOverview = { open, showChart: showBurgsChart, exportCsv: downloadBurgsData };
