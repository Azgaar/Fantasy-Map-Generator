import { isAurora, isPrivateMetal } from "@/model/economy/aurora";
import {openIntegration,editWorkshops} from "./burg-integration";
import {unavailable} from "@/model/economy/integration";
import { DEMAND_CATEGORY_LABELS } from "@/data/id-labels";
import { DEAL_KINDS } from "@/model/economy/deals";
import { DEMAND_CATEGORY_ICONS, DEMAND_PRIORITY } from "@/model/economy/demand";
import { EconomyDebug } from "@/model/economy/economy-debug";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import type { ProductionCandidate, ProductionLogEntry } from "@/model/economy/production-generator";
import { isDemandEntry, isTradeEntry, Production } from "@/model/economy/production-generator";
import { Prosperity } from "@/model/economy/prosperity";
import type { SourceOption } from "@/model/economy/trade";
import { Icons } from "@/model/icons";
import { type Burg, Burgs } from "@/model/political/burgs-generator";
import { formatPrice } from "@/model/units";
import { goodBadge } from "@/renderers/draw-goods";
import { Csv } from "@/services/io/csv";
import type { Deal, DealKind, Good, Transaction } from "@/types/economy";
import { developmentTip } from "@/ui/development-view";
import { Dialog } from "@/ui/dialog/dialog";
import {
  BADGE_COLORS,
  bindEconomyWiki,
  carriageDistance,
  EconomyTerms,
  economyStyle,
  economyWikiButton,
  getBalance,
  getDemand,
  getFlows,
  getTradeContext,
  money,
  mountAdjustments,
  prosperityTip,
  renderProsperity,
  renderProsperityParts,
  splitDealPrice,
  tariffCell,
  tone,
  tradeCellTips,
  tradeColumnTips,
  unitFor
} from "@/ui/economy-view";
import { zoomTo } from "@/ui/map/zoom";
import { tip } from "@/ui/tooltips";
import { sentences, t } from "@/utils/i18n";
import { ensureEl } from "@/utils/node-utils";
import { rn } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";

type RowType = "LOCAL" | "BUY" | "MFG" | "SELL" | "KEEP" | "NEED";
type HistoryRow = {
  type: RowType;
  goodId: number;
  units: number;
  kind?: DealKind;
  marketId?: number;
  price?: number; // per unit, as the rest but the income: the goods' own price
  carriage: number;
  tax: number;
  tariff: number;
  income?: number;
  formula?: string; // the price split, adding up to the income
  details: string; // shown when the row expands, in the debug log only
  goodTip?: string; // shown on hovering the good
  label?: string; // in place of the good, on a row about no single good
};

let activeBurgId = 0;
const dialogId = "burgEconomyOverview" as const;
const DIALOG_CLASS = "burgEconomyDialog";
const position = { my: "right top", at: "right-10 top+10", of: "svg" };
const goodName = (row: HistoryRow) => Goods.get(row.goodId)?.name ?? "";
const marketName = (row: HistoryRow) => {
  const market = Markets.get(row.marketId);
  return market ? Markets.getName(market) : "";
};

function open(burgId: number): void {
  void Icons.retry("goods");
  if (options.app.mode) return;

  const burg = pack.burgs[burgId];
  if (!burg || burg.removed) {
    tip(t("Invalid burg. The selected burg does not exist or was removed."), true, "error", 5000);
    return;
  }
  activeBurgId = burgId;

  renderDialog();
  render();

  Dialog.open(dialogId, {
    title: t("Burg Economy: {{- burg}}", { burg: burg.name }),
    width: "min(56em, calc(100vw - 20px))",
    maxHeight: window.innerHeight - 20,
    resizable: true,
    onClose: () => {
      activeBurgId = 0;
      Dialog.destroy(dialogId);
    },
    position
  });
}

function renderDialog(): void {
  Dialog.destroy(dialogId);
  const html = /* html */ `<div id="${dialogId}" class="dialog stable ${DIALOG_CLASS}">
      ${economyStyle(DIALOG_CLASS)}
      <style>
        #${dialogId} > div { width: auto }
        #${dialogId}ProductionSettings { margin-bottom: 0.6em; }
        #${dialogId}ProductionSettings summary { cursor: pointer; font-weight: bold; }
        #${dialogId}ProductionSettings .goodsControls,
        #${dialogId}ProductionGoodsList { display: flex; flex-wrap: wrap; gap: 0.3em; margin-top: 0.3em; }
        #${dialogId}ProductionGoodsList button { width: auto; }
        #${dialogId}Stats { margin-bottom: 0.85em; line-height: 1.6em }
        #${dialogId}Stats > div > span { margin-right: 0.6em }
        #${dialogId}Stats .oneLine { white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
        #${dialogId}Treasury { width: 7em; margin-left: 0.2em }
        #${dialogId}Body { max-height: 35vh }
        #${dialogId} .columns { margin-bottom: 0.6em }
        #${dialogId} .columns h4 { margin-top: 0.3em }
        #${dialogId} .row { line-height: 1.6 }
        #${dialogId} .row.plain .right { font-variant-numeric: tabular-nums }
        #${dialogId} .row.need { grid-template-columns: minmax(0, 8.5em) minmax(1em, 1fr) minmax(7.5em, max-content) 3em; white-space: nowrap }
        #${dialogId} .adjustments .head { grid-template-columns: 1fr 6em; line-height: 1.6 }
        #${dialogId} .adjustments .head > span:last-child { text-align: right; font-variant-numeric: tabular-nums }
        #${dialogId} .productionGood { display: inline-flex; align-items: center; gap: 0.2em; vertical-align: middle }
        #${dialogId} table { width: 100%; table-layout: fixed; border-collapse: collapse; line-height: 1 }
        #${dialogId} thead th { position: sticky; top: 0; background: #eee }
        #${dialogId} tbody tr { border-bottom: 1px solid #f0f0f0 }
        #${dialogId} th, #${dialogId} td { padding: 0.4em 0.5em; vertical-align: top; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
        #${dialogId} .right { text-align: right }
        #${dialogId} tr[data-expandable] { cursor: pointer }
        #${dialogId} .historyDetails td { padding: 0.3em 0.5em 0.8em; line-height: 1.4; white-space: normal }
        #${dialogId} .historyDetails ul { margin: 0.2em 0 0 1.1em; padding: 0 }
        #${dialogId} .typeBadge { margin-left: 4px; border-radius: 3px; padding: 0 0.4em; font-size: 0.8em; font-weight: bold; line-height: 1.35 }
        ${Object.entries(BADGE_COLORS)
          .map(
            ([kind, [background, color]]) =>
              `#${dialogId} .typeBadge.${kind} { background: ${background}; color: ${color} }`
          )
          .join("\n")}
        #${dialogId} .sources { border-collapse: collapse; margin: 0.3em 0; width: auto; table-layout: auto }
        #${dialogId} .sources td, #${dialogId} .sources th { padding: 0.1em 0.5em; border: 0 }
        #${dialogId} .sources .chosen { font-weight: bold; background: #eef6ee }
      </style>
      <details id="${dialogId}ProductionSettings" open>
        <summary>${t("Production goods")}</summary>
        <button id="${dialogId}Workshops">Изменить производство</button>
        <div id="${dialogId}Planning">Ограничьте выбор товаров перед интеграцией.
        <div class="goodsControls">
          <select id="${dialogId}ProductionGood" aria-label="${t("Good")}"></select>
          <button id="${dialogId}ProductionGoodAdd" type="button">${t("Add")}</button>
          <button id="${dialogId}Integrate" type="button">Интегрировать в экономику</button>
          <button id="${dialogId}ProductionAuto" type="button">${t("Automatic")}</button>
        </div>
        <div id="${dialogId}ProductionGoodsList" aria-live="polite"></div></div>
      </details>
      <div id="${dialogId}Stats"></div>
      <div id="${dialogId}Body" class="table"></div>
      <div id="${dialogId}Totals" class="totalLine"></div>
      <div id="${dialogId}Bottom">
        <button id="${dialogId}Refresh" data-tip="${t("Refresh")}" class="icon-cw"></button>
        <button id="${dialogId}Export" data-tip="${t("Save data as a CSV file")}" class="icon-download"></button>
        ${economyWikiButton(`${dialogId}Wiki`)}
      </div>
  </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);

  ensureEl(`${dialogId}Workshops`).onclick = () => editWorkshops(activeBurgId, render);
  ensureEl(`${dialogId}Integrate`).onclick = () => openIntegration(activeBurgId, render);
  ensureEl(`${dialogId}ProductionGoodAdd`).addEventListener("click", () => {
    const burg = pack.burgs[activeBurgId];
    const value = ensureEl<HTMLSelectElement>(`${dialogId}ProductionGood`).value;
    if (!burg || burg.removed || !value || !Goods.get(+value)) return;
    Burgs.setProductionGoods(activeBurgId, [...(burg.productionGoods ?? []), +value]);
    renderProductionGoods(burg);
  });
  ensureEl(`${dialogId}ProductionGoodsList`).addEventListener("click", event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-good]");
    const burg = pack.burgs[activeBurgId];
    if (!button || !burg || burg.removed) return;
    const goodId = Number(button.dataset.good);
    Burgs.setProductionGoods(
      activeBurgId,
      (burg.productionGoods ?? []).filter(id => id !== goodId)
    );
    renderProductionGoods(burg);
  });
  ensureEl(`${dialogId}ProductionAuto`).addEventListener("click", () => {
    const burg = pack.burgs[activeBurgId];
    if (!burg || burg.removed) return;
    Burgs.setProductionGoods(activeBurgId, undefined);
    renderProductionGoods(burg);
  });

  ensureEl(`${dialogId}Refresh`).addEventListener("click", render);
  bindEconomyWiki(`${dialogId}Wiki`);
  ensureEl(`${dialogId}Export`).addEventListener("click", downloadHistoryCsv);
  ensureEl(`${dialogId}Body`).addEventListener("click", onBodyClick);
}

function renderProductionGoods(burg: Burg): void {
  const integrate = ensureEl<HTMLButtonElement>(`${dialogId}Integrate`);
  const active = isAurora() && !!(burg.integrated || burg.production?.length || pack.deals.some(d=>d[0]===burg.i));
  ensureEl(`${dialogId}Workshops`).hidden = !active;
  ensureEl(`${dialogId}Planning`).hidden = active;
  integrate.title = unavailable(burg);
  integrate.disabled = !!integrate.title;
  const chosen = new Set(burg.productionGoods ?? []);
  const select = ensureEl<HTMLSelectElement>(`${dialogId}ProductionGood`);
  const previous = select.value;
  const available = options.map.goods.filter(good => !chosen.has(good.i));
  select.replaceChildren(...available.map(good => new Option(good.name, String(good.i))));
  if (available.some(good => String(good.i) === previous)) select.value = previous;
  select.disabled = !available.length;
  ensureEl<HTMLButtonElement>(`${dialogId}ProductionGoodAdd`).disabled = select.disabled;
  ensureEl<HTMLButtonElement>(`${dialogId}ProductionAuto`).disabled = !chosen.size;
  const list = ensureEl(`${dialogId}ProductionGoodsList`);
  const buttons = options.map.goods
    .filter(good => chosen.has(good.i))
    .map(good => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.good = String(good.i);
      button.textContent = `${good.name} ×`;
      return button;
    });
  list.replaceChildren(...(chosen.size ? buttons : [burg.productionGoods ? "Без производства" : t("Automatic production")]));
}

function onBodyClick(event: MouseEvent): void {
  const target = event.target as HTMLElement;
  const zoom = target.closest<HTMLElement>("[data-zoom-market]");
  if (zoom) {
    const center = pack.burgs[Markets.get(Number(zoom.dataset.zoomMarket))?.centerBurgId ?? 0];
    if (center?.i) zoomTo(center.x, center.y, 8, 2000);
    return;
  }

  const row = target.closest<HTMLElement>("tr[data-expandable]");
  const details = row?.nextElementSibling as HTMLElement | null;
  if (!row || !details) return;
  details.hidden = !details.hidden;
  row.querySelector(".icon-right-open, .icon-down-open")!.className = details.hidden
    ? "icon-right-open"
    : "icon-down-open";
}

/** The run in order: the debug log step by step, otherwise summed */
function getHistoryRows(): HistoryRow[] {
  const burg = pack.burgs[activeBurgId];
  if (!burg?.production) return [];
  return EconomyDebug.get(burg.i!)?.map(getLogRow) ?? getSummaryRows(burg);
}

function getSummaryRows(burg: Burg): HistoryRow[] {
  const production = burg.production ?? [];
  const deals = pack.deals.filter(([dealBurg]) => dealBurg === burg.i);
  const isLocal = (goodId: number) => goodId === pack.cells.good[burg.cell]; // worked in place of its recipes
  const value = ([, , , , units, price]: Deal) => units * price;
  const byValue = (a: Deal, b: Deal) => value(b) - value(a);
  const dealRows = (kind: DealKind) =>
    deals
      .filter(([, , , dealKind]) => dealKind === kind)
      .toSorted(byValue)
      .map(([, marketId, goodId, , units, price, tax, tariff, carriage]) =>
        getTradeRow(goodId, marketId, kind, { units, price, tax, tariff, carriage })
      );

  // recipes the burg had every ingredient for: bought for production or made itself
  const hadGoods = new Set([
    ...deals.filter(([, , , kind]) => kind === DEAL_KINDS.input).map(([, , goodId]) => goodId),
    ...production.map(([goodId]) => goodId)
  ]);
  const recipeInputs = (goodId: number) => {
    const recipes = Goods.get(goodId)?.recipes ?? [];
    const used = recipes.filter(recipe => Object.keys(recipe).every(id => hadGoods.has(+id)));
    return (used.length ? used : recipes)
      .map(recipe =>
        Object.keys(recipe)
          .map(id => escapeHtml(Goods.get(+id)?.name ?? ""))
          .join(` ${t("and")} `)
      )
      .join(" / ");
  };

  return [
    ...production.filter(([goodId]) => isLocal(goodId)).map(([goodId, units]) => getLocalRow(goodId, units)),
    ...dealRows(DEAL_KINDS.input),
    ...dealRows(DEAL_KINDS.investment),
    ...production
      .filter(([goodId]) => !isLocal(goodId))
      .toSorted((a, b) => b[1] - a[1])
      .map(([goodId, units]) => ({
        ...getManufacturingRow(goodId, units),
        goodTip: t("Manufacturing from {{- inputs}}", { inputs: recipeInputs(goodId) })
      })),
    ...dealRows(DEAL_KINDS.sale),
    ...dealRows(DEAL_KINDS.surplus),
    ...dealRows(DEAL_KINDS.kept),
    ...dealRows(DEAL_KINDS.demand)
  ];
}

function getLogRow(entry: ProductionLogEntry): HistoryRow {
  if (isDemandEntry(entry)) return getNeedRow(entry);
  if (isTradeEntry(entry)) {
    const row = getTradeRow(entry.goodId, entry.market, entry.kind, entry);
    return entry.sources ? { ...row, details: renderSources(entry.market, entry.sources) } : row;
  }
  const workers = `${t("Workers")}: ${entry.workers}. `;
  if (!entry.recipe.length)
    return { ...getLocalRow(entry.goodId, entry.units), details: `${workers}${renderDecision(entry.candidates)}` };

  const inputs = entry.recipe.map(item => `${rn(item.units, 2)} ${goodDot(item.goodId)}`).join(` ${t("and")} `);
  const modifier = entry.modifier ?? 1;
  const modifierNote = modifier !== 1 ? `. ${t("Production multiplier")}: x${rn(modifier, 2)}` : "";
  const specializationNote = entry.specialization ? `. ${t("Division of labor bonus")}: x${entry.specialization}` : "";
  return {
    ...getManufacturingRow(entry.goodId, entry.units),
    details: `${workers}${t("Manufacturing from {{- inputs}}", { inputs })}${modifierNote}${specializationNote}${renderDecision(entry.candidates)}`
  };
}

const getLocalRow = (goodId: number, units: number): HistoryRow => ({
  type: "LOCAL",
  goodId,
  units,
  tax: 0,
  tariff: 0,
  carriage: 0,
  details: ""
});

const getManufacturingRow = (goodId: number, units: number): HistoryRow => ({
  type: "MFG",
  goodId,
  units,
  tax: 0,
  tariff: 0,
  carriage: 0,
  details: ""
});

function getTradeRow(goodId: number, marketId: number, kind: DealKind, trade: Transaction): HistoryRow {
  if (kind === DEAL_KINDS.kept) return getKeepRow(goodId, trade.units, trade.units * trade.price);
  const isSale = kind === DEAL_KINDS.sale || kind === DEAL_KINDS.surplus;
  const { units } = trade;
  const { goodsPrice, carriage, tax, tariff, value, formula } = splitDealPrice(trade, isSale);
  return {
    type: isSale ? "SELL" : "BUY",
    goodId,
    units,
    kind,
    price: goodsPrice,
    marketId,
    tax,
    tariff,
    carriage,
    income: isSale ? value : -value,
    formula,
    details: ""
  };
}

// a kept deal has no price, as its sale shrank; the log's keep pays back what the whole sale earned
const getKeepRow = (goodId: number, units: number, refund = 0): HistoryRow => ({
  type: "KEEP",
  goodId,
  units,
  kind: DEAL_KINDS.kept,
  tax: 0,
  tariff: 0,
  carriage: 0,
  ...(refund && { income: -refund }),
  details: ""
});

function renderDecision(candidates: readonly ProductionCandidate[]): string {
  if (!candidates.length) return "";
  const score = (value: number) => `<b class="positive">${t("score {{score}}", { score: rn(value, 2) })}</b>`;
  const items = candidates
    .toSorted((a, b) => b.score - a.score)
    .map(candidate => {
      const name = Goods.get(candidate.goodId)?.name ?? "";
      const ingredients = candidate.ingredients
        .map(ingredient => `${rn(ingredient.amount * candidate.units, 2)} ${goodDot(ingredient.goodId)}`)
        .join(", ");
      const prep = candidate.isPreparation
        ? ` (${t("prep for {{- good}}", { good: goodDot(candidate.goalGoodId ?? -1) })})`
        : "";
      const workers = rn(candidate.workersNeeded || 1, 2);
      const formula = candidate.isPreparation
        ? `${t("goal sell")} ${formatPrice((candidate.gainPerWorker || 0) * workers)} ÷ ${t("workers")} ${workers} × ${t("units")} ${rn(candidate.units, 2)}`
        : `${t("sell")} ${formatPrice(candidate.sellPrice)} - ${t("cost")} ${formatPrice(candidate.ingredientCost)}`;
      const inputs = ingredients ? ` ${t("Ingredients")}: ${ingredients}` : ` ${t("Gathered from the deposit")}`;
      return `<li><b>${escapeHtml(name)}</b>${prep}: ${formula} = ${score(candidate.score)}.${inputs}</li>`;
    });
  const basis = t("highest score among feasible options ({{options}})", { options: candidates.length });
  return `<div><b>${t("Decision basis")}:</b> ${basis}:</div><ul>${items.join("")}</ul>`;
}

function goodDot(goodId: number): string {
  const good = Goods.get(goodId);
  return good ? `<svg width="14" height="14" style="margin: -6px 2px -4px 0">${goodBadge(good)}</svg>` : "";
}

function render(): void {
  const burg = pack.burgs[activeBurgId];
  if (!burg || burg.removed) return;

  renderProductionGoods(burg);
  const market = Markets.ofBurg(burg);
  if (!market || !burg.production) {
    ensureEl(`${dialogId}Stats`).textContent = market
      ? t("No production data for this burg.")
      : t("This burg is not connected to any market");
    ensureEl(`${dialogId}Body`).replaceChildren();
    ensureEl(`${dialogId}Totals`).replaceChildren();
    ensureEl<HTMLButtonElement>(`${dialogId}Export`).disabled = true;
    return;
  }
  ensureEl<HTMLButtonElement>(`${dialogId}Export`).disabled = false;
  renderStats(burg);
  const tips = tradeColumnTips();
  const historyRows = getHistoryRows();
  const expandable = historyRows.some(row => row.details);
  const rows = historyRows.map(row => renderHistoryLine(row, expandable));
  renderTotals(historyRows);
  ensureEl(`${dialogId}Body`).innerHTML = rows.length
    ? /* html */ `<table>
        <colgroup>
          ${expandable ? '<col style="width: 2%" />' : ""}
          <col style="width: ${expandable ? 22 : 24}%" />
          <col style="width: 13%" />
          <col style="width: 13%" />
          <col style="width: 10%" />
          <col style="width: 9%" />
          <col style="width: 9%" />
          <col style="width: 8%" />
          <col style="width: 12%" />
        </colgroup>
        <thead>
          <tr>
            ${expandable ? "<th></th>" : ""}
            <th>${t("Good")}</th>
            <th>${t("Market")}</th>
            <th class="right" data-tip="${tips.net}">${t("Net")}</th>
            <th class="right" data-tip="${tips.carriage}">${t("Carriage")}</th>
            <th class="right" data-tip="${tips.tax}">${t("Tax")}</th>
            <th class="right" data-tip="${tips.tariff}">${t("Tariff")}</th>
            <th class="right" data-tip="${tips.units}">${t("Units")}</th>
            <th class="right" data-tip="${tips.income}">${t("Revenue")}</th>
          </tr>
        </thead>
        <tbody>${rows.join("")}</tbody>
      </table>`
    : `<i>${t("No production actions recorded")}</i>`;
}

type DemandEntry = Extract<ProductionLogEntry, { category: number }>;

// a category the burg came to cover: its shortage and every good it could cover it with
const getNeedRow = ({ category, shortage, options }: DemandEntry): HistoryRow => {
  const name = DEMAND_PRIORITY[category];
  return {
    type: "NEED",
    goodId: -1,
    units: shortage,
    tax: 0,
    tariff: 0,
    carriage: 0,
    label: `${DEMAND_CATEGORY_ICONS[name]} ${DEMAND_CATEGORY_LABELS[name]}`,
    details: renderDemandOptions(options)
  };
};

/** The debug log can name a market removed since the run */
const loggedMarketName = (marketId: number): string => {
  const market = Markets.get(marketId);
  return market ? Markets.getName(market) : "—";
};

function renderDemandOptions(options: DemandEntry["options"]): string {
  if (!options.length) return `<i>${t("No good that covers it is for sale anywhere")}</i>`;
  const own = pack.cells.market[pack.burgs[activeBurgId]?.cell];
  const items = options.slice(0, 10).map(({ goodId, coverage, costPerCoverage, market, kept }) => {
    const where = kept
      ? t("kept from its own sales")
      : market === own
        ? t("from its own market")
        : t("from {{- market}}", { market: loggedMarketName(market) });
    const per = coverage === 1 ? "" : ` (${t("{{coverage}} per unit", { coverage: rn(coverage, 2) })})`;
    return `<li>${goodDot(goodId)}${escapeHtml(Goods.get(goodId)?.name ?? "")}: ${formatPrice(costPerCoverage)} ${t("per covered need")}${per}, ${where}</li>`;
  });
  const more = options.length > 10 ? `<li>${t("and {{count}} more", { count: options.length - 10 })}</li>` : "";
  return `<div>${t("Goods that could cover the need")}:</div><ul>${items.join("")}${more}</ul>`;
}

/** Every market the burg could have bought the good from, at its door, with the one it chose */
function renderSources(chosen: number, sources: SourceOption[]): string {
  const own = pack.cells.market[pack.burgs[activeBurgId]?.cell];
  const reason = chosen === own ? t("Bought at its own market") : t("Bought from the cheapest other market");
  const open = sources.filter(source => !source.excluded);
  const shown = open.slice(0, 6);
  const picked = open.find(source => source.market === chosen);
  if (picked && !shown.includes(picked)) shown.push(picked);

  const name = (market: number) => {
    const label = escapeHtml(loggedMarketName(market));
    return market === own ? `${label} (${t("own")})` : label;
  };
  const rows = shown.map(
    source => /* html */ `<tr${source.market === chosen ? ' class="chosen"' : ""}>
      <td>${name(source.market)}</td>
      <td class="right">${source.stock}</td>
      <td class="right">${formatPrice(source.price)}</td>
      <td class="right">${formatPrice(source.tax)}</td>
      <td class="right">${tariffCell(source.tariff, source.isImport)}</td>
      <td class="right">${formatPrice(source.carriage)}</td>
      <td class="right">${formatPrice(source.buyPrice)}</td>
    </tr>`
  );
  const count = (reason: SourceOption["excluded"]) => sources.filter(source => source.excluded === reason).length;
  const [none, unreachable, embargoed] = [count("stock"), count("route"), count("embargo")];
  const excluded = [
    none && t("{{count}} have none", { count: none }),
    unreachable && t("{{count}} have no route to the burg", { count: unreachable }),
    embargoed && t("{{count}} are under embargo", { count: embargoed })
  ].filter(Boolean);

  return /* html */ `<div>${reason}.</div>
    <table class="sources">
      <thead><tr><th>${t("Market")}</th><th class="right">${t("Stock")}</th><th class="right">${t("Price")}</th><th class="right">${t("Tax")}</th><th class="right">${t("Tariff")}</th><th class="right">${t("Carriage")}</th><th class="right">${t("At the door")}</th></tr></thead>
      <tbody>${rows.join("")}</tbody>
    </table>
    ${excluded.length ? `<div>${t("Other markets")}: ${excluded.join(", ")}</div>` : ""}`;
}

const TYPE_LABELS: Record<RowType, () => string> = {
  LOCAL: () => t("Local").toUpperCase(),
  BUY: () => t("BUY"),
  MFG: () => t("MFG"),
  SELL: () => t("sell").toUpperCase(),
  KEEP: () => t("Keep").toUpperCase(),
  NEED: () => t("Need").toUpperCase()
};

function renderHistoryLine(row: HistoryRow, expandable: boolean): string {
  if (row.label) return renderLabelLine(row, expandable);
  const good = Goods.get(row.goodId);
  if (!good) return "";

  const purposes = [
    t("Sale to local market"),
    t("Purchase for production"),
    t("Purchase for demand"),
    t("Produced locally and kept to cover the burg's demand")
  ];
  const purpose =
    row.kind !== undefined
      ? row.kind === DEAL_KINDS.surplus ? "Остаток после выполнения заказов" : row.kind === DEAL_KINDS.investment ? "Расширение производства" : purposes[row.kind]
      : row.type === "MFG"
        ? t("Manufacturing step")
        : t("Gathered from the burg's deposit by its workers");
  const covers = row.kind === DEAL_KINDS.demand || row.kind === DEAL_KINDS.kept ? renderCoverage(good, row.units) : "";
  const typeTip = covers ? sentences(purpose, t("Covers demand: {{- demand}}", { demand: covers })) : purpose;
  const badge = `<span class="typeBadge ${row.type.toLowerCase()}">${TYPE_LABELS[row.type]()}</span>`;

  // per unit; green adds to the burg's money, the negative color takes from it
  const isSale = row.type === "SELL";
  const isTrade = row.price !== undefined;
  const income = row.income === undefined ? "" : formatPrice(row.income);
  const context = isTrade && row.kind !== DEAL_KINDS.surplus ? getContext(row) : undefined;
  const tips = context && tradeCellTips({ ...getFigures(row), good, ...context });
  const cell = (content: string, tip?: string) => `<td class="right"${tip ? ` data-tip="${tip}"` : ""}>${content}</td>`;

  return /* html */ `<tr${row.details ? " data-expandable" : ""}>
      ${expandable ? `<td>${row.details ? '<span class="icon-right-open"></span>' : ""}</td>` : ""}
      <td data-tip="${row.goodTip ?? typeTip}">${goodDot(row.goodId)}${escapeHtml(good.name)}${badge}</td>
      <td>${renderMarket(row)}</td>
      ${cell(isTrade ? money(row.price!, isSale) : "", tips?.net)}
      ${cell(isTrade ? money(row.carriage, false) || formatPrice(0) : "", tips?.carriage)}
      ${cell(money(row.tax, false), tips?.tax)}
      ${cell(context ? tariffCell(row.tariff, context.isImport) : "", tips?.tariff)}
      ${cell(String(rn(row.units, 2)), tips?.units)}
      <td class="right ${tone(row.income ?? 0)}" data-tip="${tips?.income ?? ""}">${income}</td>
    </tr>${row.details ? `<tr class="historyDetails" hidden><td></td><td colspan="8">${row.details}</td></tr>` : ""}`;
}

// a row about no single good: only the label, the units and the details
function renderLabelLine(row: HistoryRow, expandable: boolean): string {
  const tip = t("A need the burg covered. Expand for options");
  const badge = `<span class="typeBadge ${row.type.toLowerCase()}">${TYPE_LABELS[row.type]()}</span>`;
  return /* html */ `<tr${row.details ? " data-expandable" : ""}>
      ${expandable ? `<td>${row.details ? '<span class="icon-right-open"></span>' : ""}</td>` : ""}
      <td data-tip="${tip}">${row.label}${badge}</td>
      <td></td><td></td><td></td><td></td><td></td>
      <td class="right">${rn(row.units, 2)}</td>
      <td></td>
    </tr>${row.details ? `<tr class="historyDetails" hidden><td></td><td colspan="8">${row.details}</td></tr>` : ""}`;
}

/** The demand categories the good's units cover, e.g. "🍖 food 2.14, 💎 luxury 0.5" */
function renderCoverage(good: Good, units: number): string {
  return DEMAND_PRIORITY.flatMap(category => {
    const share = good.demandCoverage?.[category] || 0;
    if (!share) return [];
    return `${DEMAND_CATEGORY_ICONS[category]} ${DEMAND_CATEGORY_LABELS[category]} ${rn(units * share, 2)}`;
  }).join(", ");
}

/** The run's trades in money: what the burg paid and got, and the carriage and taxes inside */
function renderTotals(rows: HistoryRow[]): void {
  const sum = (pick: (row: HistoryRow) => number) => rows.reduce((total, row) => total + pick(row), 0);
  const purchases = -sum(row => (row.type === "BUY" ? (row.income ?? 0) : 0));
  const sales = sum(row => (row.type === "SELL" || row.type === "KEEP" ? (row.income ?? 0) : 0));
  const income = sales - purchases;
  const total = (label: string, tip: string, amount: string) =>
    `<div style="margin-left: 12px" data-tip="${tip}">${label}: ${amount}</div>`;

  ensureEl(`${dialogId}Totals`).innerHTML = [
    total(
      t("Purchases"),
      t("Paid for goods bought, carriage and taxes included"),
      money(purchases, false) || formatPrice(0)
    ),
    total(t("Sales"), t("Got for goods sold, carriage and sales tax taken off"), money(sales, true) || formatPrice(0)),
    total(
      t("Carriage"),
      t("Carriage paid in all"),
      formatPrice(
        rn(
          sum(row => row.carriage * row.units),
          2
        )
      )
    ),
    total(
      t("Tax"),
      t("Sales tax paid in all"),
      formatPrice(
        rn(
          sum(row => row.tax * row.units),
          2
        )
      )
    ),
    total(
      t("Tariff"),
      t("Import tariffs paid in all"),
      formatPrice(
        rn(
          sum(row => row.tariff * row.units),
          2
        )
      )
    ),
    total(t("Revenue"), tradeColumnTips().income, `<span class="${tone(income)}">${formatPrice(rn(income, 2))}</span>`)
  ].join("");
}

function renderMarket(row: HistoryRow): string {
  if (row.kind === DEAL_KINDS.surplus) {
    const good = Goods.get(row.goodId);
    return good && isPrivateMetal(good) ? "частный покупатель" : "Сбыт излишков";
  }
  const { marketId } = row;
  const market = Markets.get(marketId);
  if (!market) return "";
  const name = Markets.getName(market);
  const { decimas, isImport } = getContext(row);
  const distance = carriageDistance(decimas);
  const zoomTip = isImport
    ? sentences(t("Import from {{market}}", { market: name }), distance, t("Click to zoom"))
    : sentences(distance, t("Click to zoom"));
  return `<span class="pointer" data-zoom-market="${marketId}" data-tip="${zoomTip}">${escapeHtml(name)}</span>`;
}

const getContext = ({ goodId, marketId = 0, kind = DEAL_KINDS.sale, carriage, tariff }: HistoryRow) =>
  getTradeContext(activeBurgId, marketId, goodId, kind, carriage, tariff);

const getFigures = ({ units, price, carriage, tax, tariff, formula }: HistoryRow) => ({
  units,
  net: price ?? 0,
  carriage,
  tax,
  tariff,
  formula: formula ?? ""
});

function renderStats(burg: Burg): void {
  const population = burg.population || 0;
  const burgs = Production.getTurnOrder(pack.burgs.filter(b => b.i && !b.removed));
  const market = Markets.ofBurg(burg);

  const consumption = Prosperity.getConsumption(burg.i!);
  const { covered, targets } = getDemand(burg);
  const living = Prosperity.getBurg(burg.i!);

  const product = Math.max(0, burg.product || 0);
  const wealth = population > 0 ? product / population : 0;
  const { scale, urbanization } = options.map.units.population;
  const people = rn(population * scale * urbanization.rate);
  const development = pack.cells.development[burg.cell];
  const workshops = isAurora() ? burg.workshops ?? [] : [];
  const idle = workshops.filter(([g]) => !burg.production?.some(([id, n]) => id === g && n > 0));
  const scribes = workshops.some(([g]) => Goods.get(g)?.name === "Books");

  ensureEl(`${dialogId}Stats`).innerHTML = /* html */ `
    <div>
      <span><b>${t("Population")}:</b> ${people}</span>
      <span data-tip="${developmentTip(development)}"><b>${t("Development")}:</b> ${development}</span>
      ${EconomyDebug.get(burg.i!) ? `<span><b>${t("Order")}:</b> ${t("{{rank}} of {{total}}", { rank: burgs.indexOf(burg) + 1, total: burgs.length })}</span>` : ""}
      <span><b>${t("Market")}:</b> ${market ? escapeHtml(Markets.getName(market)) : ""}</span>
      <span data-tip="${EconomyTerms.product()}"><b>${t("Product")}:</b> <span class="positive">${formatPrice(product)}</span></span>
      <span data-tip="${EconomyTerms.wealth()}"><b>${t("Wealth")}:</b> <span class="positive">${formatPrice(wealth)}</span></span>
    </div>
    <div data-tip="${t("Production: goods the burg made today, units a day")}"><b>${t("Production")}:</b> ${renderGoods(burg.production ?? []) || t("None")}</div>
    ${idle.length ? `<div><b>Мастерские без выпуска в этом месяце</b> · ${idle.map(([id]) => escapeHtml(Goods.get(id)?.name ?? String(id))).join(", ")}</div>` : ""}
    ${scribes ? "<div>Книги переписывают вручную. Переписчикам нужны чернила и бумага или кожа.</div>" : ""}
    <div data-tip="${t("Consumption: goods the people bought or kept")}"><b>${t("Consumption")}:</b> ${renderGoods(consumption.flatMap((units, goodId) => (units ? [[goodId, units] as [number, number]] : []))) || t("None")}</div>
    ${living ? `<div class="oneLine" data-tip="${prosperityTip(living.prosperity)}"><b>${t("Prosperity")}:</b> ${renderProsperity(living.prosperity)}, ${renderProsperityParts(living)}</div>` : ""}
    <div class="columns">
      <div>${renderBalance(burg)}</div>
      ${renderDemand(covered, targets)}
    </div>`;
  mountAdjustments(
    ensureEl(`${dialogId}Adjustments`),
    burg.adjustments ?? [],
    sentences(EconomyTerms.burgAdjustments(), t("They take effect when production is regenerated")),
    adjustments => Burgs.setAdjustments(burg.i!, adjustments),
    signed
  );
}

/** An amount with its sign, the coin left to the column's header */
const signed = (value: number) => {
  const rounded = rn(value, 2);
  return rounded > 0 ? `+${rounded}` : rounded < 0 ? `−${-rounded}` : "0";
};

/** The day's money flows adding up to the burg's balance */
function renderBalance(burg: Burg): string {
  const market = Markets.ofBurg(burg);
  const isCenter = market?.centerBurgId === burg.i;
  const { ingredients, investment, sales, consumption, pollTax, license, margin } = getBalance(burg, getFlows());
  const treasury = burg.treasury || 0;

  const line = (label: string, tip: string, value: number, shown = value !== 0) =>
    shown
      ? `<div class="row plain" data-tip="${tip}"><span class="name">${label}</span><span class="right ${value ? tone(value) : ""}">${signed(value)}</span></div>`
      : "";
  const treasuryTip = isCenter
    ? sentences(EconomyTerms.treasury(), t("As its market's center, it also takes the market margin"))
    : EconomyTerms.treasury();

  return /* html */ `<h4><span>${t("Revenue and expenses")}</span><span>🟡</span></h4>
    ${line(t("Ingredients"), t("Paid for goods bought to make others"), ingredients)}
    ${line(t("Sales"), t("Got for goods sold, carriage and sales tax taken off"), sales, true)}
    ${line("Инвестиции", "Материалы для расширения производства", investment)}
    ${line(t("Consumption"), t("Paid for goods the people bought"), consumption)}
    ${line(t("Poll Tax"), t("Poll tax: {{rate}} a head", { rate: pack.states[burg.state || 0]?.economy.pollTax || 0 }), pollTax)}
    ${line(t("Market License"), t("The license its state charges a market's center a day"), license)}
    ${isCenter ? line(t("Market Margin"), t("Market margin: {{rate}}% of every trade at its market", { rate: rn(Markets.getMarginRate(market) * 100, 1) }), margin, true) : ""}
    ${line("Местные группы", "Перераспределение остатка между поселениями рынка", burg.informalBalance || 0)}
    <div id="${dialogId}Adjustments"></div>
    <div class="total">${line(t("Day Balance"), treasuryTip, treasury, true)}</div>`;
}

/** Each demand: a bar of the need covered, and what it bought beyond as wants */
function renderDemand(covered: number[], targets: number[]): string {
  const rows = DEMAND_PRIORITY.map((category, index) => {
    const target = rn(targets[index] || 0, 2);
    const met = rn(Math.min(covered[index] || 0, target), 2);
    const wants = rn(Math.max(0, (covered[index] || 0) - target), 2);
    const share = target ? met / target : 1;
    const tip = `${DEMAND_CATEGORY_LABELS[category]}: ${t("{{covered}} of {{target}} needed", { covered: met, target })}${wants ? `, ${t("{{wants}} more as wants", { wants })}` : ""}`;
    const color = share >= 1 ? "#6a9a3a" : "#d98a32";
    const bar = `<div class="bar"><div style="width: ${share * 100}%; background: ${color}"></div></div>`;
    return /* html */ `<div class="row need" data-tip="${tip}">
        <span class="name">${DEMAND_CATEGORY_ICONS[category]} ${DEMAND_CATEGORY_LABELS[category]}</span>
        ${bar}
        <span class="right ${share < 1 ? "negative" : ""}">${met} / ${target}</span>
        <span class="right positive">${wants ? `+${wants}` : ""}</span>
      </div>`;
  });
  return /* html */ `<div>
      <h4 class="row need" data-tip="${t("Demand: needs covered, plus wants")}">
        <span>${t("Demands")}</span><span></span>
        <span class="right muted">${t("covered / needed")}</span>
        <span class="right muted" data-tip="${t("Bought beyond the need: wants raise prosperity")}">${t("wants")}</span>
      </h4>
      ${rows.join("")}
    </div>`;
}

const SHOWN_GOODS = 8; // the rest are listed on hover

/** Goods as the goods layer's badges with units a day, the most valuable first */
function renderGoods(goods: [goodId: number, units: number][]): string {
  const sorted = goods
    .flatMap(([goodId, units]) => {
      const good = Goods.get(goodId);
      return good ? [{ good, amount: rn(units, 2) }] : [];
    })
    .sort((a, b) => b.amount * b.good.value - a.amount * a.good.value);
  const describe = ({ good, amount }: (typeof sorted)[number]) =>
    t("{{good}}: {{amount}} {{unit}} per day", {
      good: good.name,
      amount,
      unit: unitFor(amount, good.unit)
    });
  const shown = sorted
    .slice(0, SHOWN_GOODS)
    .map(
      item =>
        `<span class="productionGood" data-tip="${describe(item)}"><svg width="1.6em" height="1.6em">${goodBadge(item.good)}</svg>${item.amount}</span>`
    )
    .join(" ");
  const rest = sorted.slice(SHOWN_GOODS);
  return rest.length ? `${shown} +${t("{{count}} more", { count: rest.length })}` : shown;
}

function downloadHistoryCsv(): void {
  const perUnit = (amount: number) => (rn(amount, 2) ? rn(amount, 2) : "");
  const rows = getHistoryRows().map(row => [
    goodName(row),
    row.type,
    marketName(row),
    row.price === undefined ? "" : rn(row.price, 2),
    perUnit(row.carriage),
    perUnit(row.tax),
    perUnit(row.tariff),
    rn(row.units, 2),
    row.income === undefined ? "" : rn(row.income, 2)
  ]);
  const name = pack.burgs[activeBurgId]?.name ?? activeBurgId;
  const headers = ["Good", "Type", "Market", "Net Unit Price", "Carriage", "Tax", "Tariff", "Units", "Revenue"];
  Csv.download(`Production_${name}`, headers, rows);
}

export const BurgEconomyOverview = { open };
