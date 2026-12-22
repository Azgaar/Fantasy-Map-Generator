import { select } from "d3";
import { Controllers } from "@/controllers";
import { canStock, isAurora } from "@/model/economy/aurora";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { Trade } from "@/model/economy/trade";
import { Pack } from "@/model/graph/pack-generator";
import { Icons } from "@/model/icons";
import type { Burg } from "@/model/political/burgs-generator";
import { formatPrice } from "@/model/units";
import { goodBadge } from "@/renderers/draw-goods";
import { EmblemRenderer } from "@/renderers/emblems/renderer";
import { Layers } from "@/renderers/layers";
import { Csv } from "@/services/io/csv";
import type { Market } from "@/types/economy";
import { Dialog } from "@/ui/dialog/dialog";
import { noteButton } from "@/ui/dialog/dialog-helpers";
import { bindColumnSorting, sortDataByColumns } from "@/ui/dialog/sorting";
import {
  type EditorColumn,
  initColumnVisibility,
  initEditorTable,
  renderEditorHeader,
  renderEditorPagination,
  type TableView
} from "@/ui/dialog/table";
import { bindEconomyWiki, economyWikiButton } from "@/ui/economy-view";
import { applyDefaultViewboxEvents } from "@/ui/map/viewbox-events";
import { clearMainTip, tip } from "@/ui/tooltips";
import { sentences, t } from "@/utils/i18n";
import { ensureEl, findEl, getPointer } from "@/utils/node-utils";
import { rn } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";

let activeMarketId = 0;
const dialogId = "marketOverview" as const;
const position = { my: "right top", at: "right-10 top+10", of: "svg" };
type MarketGoodRow = { goodId: number; good: string; stock: number; price: number };
const columns: EditorColumn<MarketGoodRow>[] = [
  { key: "icon", width: "1.8em", permanent: true },
  {
    key: "good",
    label: t("Good"),
    width: "8em",
    permanent: true,
    sortBy: item => item.good,
    sortType: "alpha"
  },
  {
    key: "stock",
    label: t("Stock"),
    width: "6em",
    sortBy: item => item.stock,
    defaultSort: "desc"
  },
  {
    key: "price",
    label: t("Price"),
    width: "6em",
    sortBy: item => item.price
  },
  { key: "actions", width: "1.4em", permanent: true, hidden: true }
];

const marketOverviewTable = initEditorTable<MarketGoodRow>({
  dialogId,
  getData: getMarketGoods,
  onUpdate: renderMarketOverviewPage
});

function open(marketId: number): void {
  void Icons.retry("goods");
  if (options.app.mode) return;

  const market = Markets.get(marketId);
  if (!market) {
    tip(sentences(t("Invalid market"), t("The selected market does not exist")), true, "error", 5000);
    return;
  }
  activeMarketId = marketId;

  Dialog.closeAll(`#${dialogId}, .stable`);

  if (findEl("marketOverviewRelocate")?.classList.contains("pressed")) toggleRelocateMarket(); // of the market shown so far
  renderDialog();
  marketOverviewTable.reset();
  refreshNameInput(market);

  Dialog.open(dialogId, {
    title: t("Market Stock: {{- market}}", { market: Markets.getName(market) }),
    width: "auto",
    onClose: closeMarketOverview,
    position
  });
}

function renderDialog(): void {
  Dialog.destroy(dialogId);
  const html = /* html */ `<div id="${dialogId}" class="dialog stable editorDialog">
        <div id="marketOverviewNameLine" style="display: flex; align-items: center; margin-bottom: 0.4em">
        <div class="label">${t("Name")}:</div>
        <input
          id="marketOverviewName"
          data-tip="${t("Market name. Clear to reset")}"
          autocorrect="off"
          spellcheck="false"
          style="width: 11em; margin-left: 0.3em;"
        />
        <span
          id="marketOverviewNameReset"
          data-tip="${t("Reset to the default name (center burg name)")}"
          class="icon-ccw pointer"
          style="margin-left: 0.3em"
        ></span>
      </div>
      <div id="marketOverviewInfo" style="margin-bottom: 0.3em"></div>
      ${renderEditorHeader({ dialogId, columns })}
      <div id="marketOverviewGoodsBody" class="table" style="max-height:40em"></div>
      <div id="marketOverviewSummary" class="totalLine"></div>
      <div id="marketOverviewBottom">
        <button id="marketOverviewRefresh" data-tip="${t("Refresh")}" class="icon-cw"></button>
        <button id="marketOverviewOpenDeals" data-tip="${t("View market deals")}" class="icon-list-bullet"></button>
        ${noteButton("marketOverviewLegend", t("Edit free text notes (legend)"))}
        <button
          id="marketOverviewRelocate"
          data-tip="${t("Relocate the market: click a burg")}"
          class="icon-map-pin"
        ></button>
        <button id="marketOverviewExport" data-tip="${t("Save data as a CSV file")}" class="icon-download"></button>
        ${economyWikiButton("marketOverviewWiki")}
      </div>
  </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);
  bindColumnSorting(dialogId, marketOverviewTable.reset);
  initColumnVisibility({
    dialogId,
    columns,
    onUpdate: () => Dialog.update(dialogId, { width: "fit-content", position })
  });

  ensureEl("marketOverviewRefresh").addEventListener("click", marketOverviewTable.refresh);
  bindEconomyWiki("marketOverviewWiki");
  ensureEl("marketOverviewExport").addEventListener("click", downloadStockCsv);
  ensureEl("marketOverviewOpenDeals").addEventListener("click", () =>
    Controllers.MarketDealsOverview.open(activeMarketId)
  );
  ensureEl("marketOverviewRelocate").addEventListener("click", toggleRelocateMarket);
  ensureEl("marketOverviewLegend").addEventListener("click", editMarketNote);
  ensureEl("marketOverviewGoodsBody").addEventListener("click", event => {
    const goodId = (event.target as HTMLElement).closest<HTMLElement>(".marketGoodPrice")?.dataset.goodId;
    if (goodId) Controllers.ComparePrices.open(+goodId, `#${dialogId}`);
  });
  ensureEl("marketOverviewName").addEventListener("input", onRenameInput);
  ensureEl("marketOverviewNameReset").addEventListener("click", resetMarketName);
}

// The input shows the custom name (empty when using the default); the placeholder shows the default.
function refreshNameInput(market: Market): void {
  const input = ensureEl<HTMLInputElement>("marketOverviewName");
  input.value = market.name || "";
  input.placeholder = pack.burgs[market.centerBurgId]?.name || `Market ${market.i}`;
}

function editMarketNote(): void {
  void Controllers.NotesEditor.open({ type: "market", id: activeMarketId });
}

function onRenameInput(this: HTMLInputElement): void {
  const market = Markets.get(activeMarketId);
  if (!market) return;
  Markets.rename(market.i, this.value);
  Dialog.update("marketOverview", { title: t("Market Stock: {{- market}}", { market: Markets.getName(market) }) });
}

function resetMarketName(): void {
  const market = Markets.get(activeMarketId);
  if (!market) return;
  Markets.rename(market.i, "");
  ensureEl<HTMLInputElement>("marketOverviewName").value = "";
  Dialog.update("marketOverview", { title: t("Market Stock: {{- market}}", { market: Markets.getName(market) }) });
}

function getMarketGoods(): MarketGoodRow[] {
  const market = Markets.get(activeMarketId);
  if (!market) {
    tip(sentences(t("Invalid market"), t("The selected market does not exist")), true, "error", 5000);
    return [];
  }

  const centerBurg = pack.burgs[market.centerBurgId] as Burg | undefined;
  if (!centerBurg || centerBurg.removed) {
    tip(sentences(t("Invalid market"), t("The selected market has no center burg")), true, "error", 5000);
    return [];
  }

  const rows = Object.entries(market.goods).flatMap(([goodId, marketGood]) => {
    const good = Goods.get(+goodId);
    if (!good || (isAurora() && !marketGood.stock && !canStock(good.name, Markets.getState(market)))) return [];
    return [{ goodId: +goodId, good: good.name, stock: marketGood.stock, price: marketGood.price }];
  });
  return sortDataByColumns(dialogId, rows, columns);
}

const priceTip = (price: number, basePrice: number) =>
  sentences(
    `${t("Market price")}: ${formatPrice(price)}`,
    `${t("Base good price")}: ${formatPrice(basePrice)}`,
    t("Click to compare prices across markets")
  );

function renderMarketOverviewPage(view: TableView<MarketGoodRow>): void {
  const market = Markets.get(activeMarketId);
  if (!market) return;

  const lines = view.rows.map(row => {
    const good = Goods.get(row.goodId)!;

    return /*html*/ `<div class="states marketGood"
      data-good="${escapeHtml(good.name)}"
      data-stock="${rn(row.stock, 2)}"
      data-price="${rn(row.price, 2)}">
      <svg data-col="icon" data-tip="${t("Good icon")}" width="1.6em" height="1.6em" class="goodIcon">
        ${goodBadge(good)}
      </svg>
      <div data-col="good" data-tip="${t("Name")}" class="goodName">${escapeHtml(good.name)}</div>
      <div data-col="stock" data-tip="${t("Good stock")}" class="marketGoodStock">${rn(row.stock, 2)}</div>
      <div data-col="price" data-tip="${priceTip(row.price, good.value)}" class="marketGoodPrice pointer" data-good-id="${good.i}">${formatPrice(row.price)}</div>
    </div>`;
  });
  ensureEl("marketOverviewGoodsBody").innerHTML = lines.join("") || t("No goods available");

  const center = pack.burgs[market.centerBurgId];
  const state = pack.states[center?.state || 0];
  const coaId = `stateCOA${state.i}`;
  if (state) EmblemRenderer.trigger(coaId, state.coa);

  ensureEl("marketOverviewInfo").innerHTML =
    `<svg class="coaIcon" viewBox="0 0 200 200"><use href="#${coaId}"></use></svg><b>${t("Owner")}:</b> ${escapeHtml(state.fullName || state.name)}`;

  const burgs = pack.burgs.filter(b => b.i && !b.removed && pack.cells.market[b.cell] === market.i);
  const totalUnits = view.all.reduce((sum, row) => sum + row.stock, 0);
  ensureEl("marketOverviewSummary").innerHTML = /*html*/ `
    <div style="margin-left:5px">${t("Cells")}: ${pack.cells.market.reduce((count, m) => count + (m === market.i ? 1 : 0), 0)}</div>
    <div style="margin-left:12px">${t("Burgs")}: ${burgs.length}</div>
    <div data-col="stock" style="margin-left:12px">${t("Stock")}: ${rn(totalUnits, 2)}</div>
    <div data-tip="${t("It buys this much below its prices and sells this much above; a dear market license raises it")}" style="margin-left:12px">${t("Market margin")}: ${rn(Markets.getMarginRate(market) * 100, 1)}%</div>`;

  renderEditorPagination(ensureEl("marketOverviewSummary"), view, marketOverviewTable.goto);
  Dialog.update(dialogId, { width: "fit-content", position });
}

function toggleRelocateMarket(): void {
  const button = ensureEl("marketOverviewRelocate");
  button.classList.toggle("pressed");
  if (button.classList.contains("pressed")) {
    select<SVGGElement, unknown>("#viewbox").style("cursor", "crosshair").on("click", relocateMarketOnClick);
    tip(t("Click on a burg on the map to relocate the market center"), true);
  } else {
    clearMainTip();
    applyDefaultViewboxEvents();
  }
}

function relocateMarketOnClick(this: SVGGElement, event: MouseEvent): void {
  const market = Markets.get(activeMarketId);
  if (!market) return;

  const [x, y] = getPointer(event, this);
  const cellId = Pack.findCell(x, y);
  if (cellId === undefined) return;

  const burgId = pack.cells.burg[cellId];
  const burg = pack.burgs[burgId] as Burg | undefined;
  if (!burgId || !burg || burg.removed) {
    tip(t("No valid burg in this cell. Click on a cell with a burg"), false, "error");
    return;
  }

  if (burgId === market.centerBurgId) {
    tip(t("This burg is already a market center"), false, "error");
    return;
  }

  if (pack.markets.some(m => m.centerBurgId === burgId)) {
    tip(t("This burg is already a center of another market"), false, "error");
    return;
  }

  if (!Markets.relocateMarket(activeMarketId, burgId)) return;

  toggleRelocateMarket();
  Layers.draw("markets");

  refreshNameInput(market);
  Dialog.update("marketOverview", { title: t("Market Stock: {{- market}}", { market: Markets.getName(market) }) });
  marketOverviewTable.refresh();
}

function downloadStockCsv() {
  const market = Markets.get(activeMarketId);
  if (!market) return;

  const rows = Object.entries(market.goods).flatMap(([goodId, marketGood]) => {
    const good = Goods.get(Number(goodId));
    if (!good) return [];
    const buyPrice = rn(Trade.customerBuyPrice(market, marketGood.price), 2);
    const sellPrice = rn(Trade.customerSellPrice(market, marketGood.price), 2);
    return [[good.name, rn(marketGood.stock, 2), buyPrice, sellPrice]];
  });
  Csv.download("Market", ["Good", "Stock", "Buy Price", "Sell Price"], rows);
}

function closeMarketOverview() {
  if (ensureEl("marketOverviewRelocate").classList.contains("pressed")) toggleRelocateMarket();
  Dialog.destroy(dialogId);
  activeMarketId = 0;
}

export const MarketOverview = { open };
