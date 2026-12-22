import { Pack } from "@/model/graph/pack-generator";
import { territories, rank, isLordship, provinceLevel, type Territory } from "@/model/political/controlled";
import { Accounts, ruralTaxRates } from "@/model/economy/accounts";
import { Deals } from "@/model/economy/deals";
import { Goods } from "@/model/economy/goods-generator";
import {
  PAYOUT_MULTIPLIER,
  calculateIncomeTree,
  formatRpCoins,
  getTaxSettlementRecipient,
  type IncomeTreeNode,
  type IncomeTreeResult
} from "@/model/economy/income-calculator";
import { Markets } from "@/model/economy/markets-generator";
import { Taxes } from "@/model/economy/taxes";
import { Dialog } from "@/ui/dialog/dialog";
import { t } from "@/utils/i18n";
import { ensureEl } from "@/utils/node-utils";
import { rn } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";

type Scope = "state" | "province" | "burg";
type Profile = {
  id: string;
  name: string;
  scope: Scope;
  totalProduct?: number;
  directProduct?: number;
  territoryProduct?: number;
  taxShare?: number;
};
type TaxParts = { salesTax: number; tariffs: number; pollTax: number; marketFees: number };
type SettlementLedger = TaxParts & {
  product: number;
  taxes: number;
  productDetails: string[];
  taxDetails: string[];
};

const PROFILES: Profile[] = [
  { id: "feudalRuler", name: "Feudal ruler", scope: "state", totalProduct: 0.1, directProduct: 0.3, taxShare: 0.25 },
  {
    id: "nonfeudalRuler",
    name: "Non-feudal ruler",
    scope: "state",
    totalProduct: 0.4,
    directProduct: 0.7,
    taxShare: 0.4
  },
  { id: "feudalCounty", name: "Feudal count", scope: "province", territoryProduct: 0.2, taxShare: 0.25 },
  { id: "feudalBaron", name: "Feudal baron", scope: "province", territoryProduct: 0.3, taxShare: 0.25 },
  { id: "feudalLord", name: "Feudal lord", scope: "province", territoryProduct: 0.4, taxShare: 0.25 },
  { id: "governorCounty", name: "Governor (county)", scope: "province", territoryProduct: 0.3, taxShare: 0.3 },
  { id: "governorBaron", name: "Governor (barony)", scope: "province", territoryProduct: 0.2, taxShare: 0.2 },
  { id: "governorLord", name: "Governor (lordship)", scope: "province", territoryProduct: 0.1, taxShare: 0.1 },
  { id: "burgOwner", name: "Burg owner", scope: "burg" }
];

const dialogId = "incomeCalculator";

function open(): void {
  if (options.app.mode) return;
  Dialog.destroy(dialogId);
  ensureEl("dialogs").insertAdjacentHTML(
    "beforeend",
    `<div id="${dialogId}" class="dialog">
      <style>
        #${dialogId} { width: min(36em, calc(100vw - 24px)); }
        #${dialogId} .field { display: grid; grid-template-columns: 10em 1fr; gap: .5em; align-items: center; margin: .45em 0; }
        #${dialogId} .field[hidden] { display: none; }
        #${dialogId} select { width: 100%; }
        #${dialogId} .result { margin-top: .8em; padding-top: .5em; border-top: 1px solid var(--dark-solid); }
        #${dialogId} .result p { margin: .35em 0; }
        #${dialogId} .total { font-weight: bold; font-size: 1.15em; }
        #${dialogId} .muted { opacity: .75; font-size: .9em; }
      </style>
      <div class="field" id="incomeStateRow"><label for="incomeState">${t("State")}</label><select id="incomeState"></select></div>
      <div class="field"><label for="incomeProfile">${t("Role")}</label><select id="incomeProfile"></select></div>
      <div class="field" id="incomeProvinceRow"><label for="incomeProvince">${t("Territory")}</label><select id="incomeProvince"></select></div>
      <div class="field" id="incomeBurgRow"><label for="incomeBurg">${t("Settlement")}</label><select id="incomeBurg"></select></div>
      <button id="incomeCalculate" type="button" class="icon-bank">${t("Calculate")}</button>
      <button id="incomeReport" type="button" disabled>${t("Download detailed report")}</button>
      <div id="incomeResult" class="result" aria-live="polite"></div>
    </div>`
  );

  populateStates();
  populateProfiles();
  refreshTargets();
  let reportContent = "";
  for (const id of ["incomeProfile", "incomeState", "incomeProvince", "incomeBurg"]) {
    ensureEl(id).addEventListener("change", () => {
      reportContent = "";
      if (id === "incomeState") populateProfiles();
      refreshTargets();
    });
  }
  const panel = ensureEl(dialogId);
  const report = ensureEl<HTMLButtonElement>("incomeReport");
  const button = ensureEl<HTMLButtonElement>("incomeCalculate");
  const burg = ensureEl<HTMLSelectElement>("incomeBurg");
  let revision = Pack.revision;
  let deals = pack.deals;

  function recalculate(): void {
    reportContent = "";
    report.disabled = true;
    if (button.disabled) return;
    const calculation = calculate();
    if (!calculation) return;
    reportContent = createReport(calculation);
    report.disabled = false;
  }

  function synchronize(): void {
    if (revision === Pack.revision && deals === pack.deals) return;
    revision = Pack.revision;
    deals = pack.deals;
    const previous = burg.value;
    const formerTarget = ensureEl<HTMLSelectElement>("incomeProvince").value;
    populateProfiles();
    const hadResult = Boolean(reportContent);
    reportContent = "";
    refreshTargets();
    if (formerTarget.startsWith("controlled-") && formerTarget !== ensureEl<HTMLSelectElement>("incomeProvince").value) {
      ensureEl<HTMLSelectElement>("incomeProvince").selectedIndex = -1;
      button.disabled = true;
      showResultMessage(ensureEl("incomeResult"), t("Choose a territory to calculate income."));
    } else if (previous && previous !== burg.value) {
      // Never substitute another owner's income for a deleted settlement.
      burg.selectedIndex = -1;
      button.disabled = true;
      showResultMessage(ensureEl("incomeResult"), t("Choose a settlement to calculate income."));
    } else if (hadResult) recalculate();
  }

  // Check only while this dialog exists, after all mutations in the current turn.
  function watch(): void {
    if (!panel.isConnected) return;
    synchronize();
    requestAnimationFrame(watch);
  }
  requestAnimationFrame(watch);
  button.addEventListener("click", () => {
    synchronize();
    recalculate();
  });
  report.addEventListener("click", () => {
    synchronize();
    if (reportContent) downloadReport(reportContent);
  });
  Dialog.open(dialogId, {
    title: t("Income Calculator"),
    position: { my: "left bottom", at: "left+12 bottom-55", of: window },
    onClose: () => {
      reportContent = "";
      Dialog.destroy(dialogId);
    }
  });
}

function populateProfiles(): void {
  const select = ensureEl<HTMLSelectElement>("incomeProfile");
  const previous = select.value;
  const profiles = availableProfiles();
  select.replaceChildren(...profiles.map(p => new Option(profileName(p), p.id)));
  if (profiles.some(p => p.id === previous)) select.value = previous;
}

// Campaign classifications from the income workbook. Separate from territorial eligibility.
const feudal = new Set(
  "Азур|Айдо|Арагорн|Валлирия|Маркманштат|Ароса|Торак|Лао|Лирон|Малая Халдия|Мидория|Нордхельм|Октавия|Северная Халдия|Южная Халдия|Хильдхельм|Этельхельд|Королевство Горов".split(
    "|"
  )
);
const centralized = new Set("Восточная Халдия|Визнения|Гудрика|Йотунхельм|Каора|Кидо|Элей".split("|"));
const regional = (id: string, name: string, territoryProduct: number, taxShare: number): Profile => ({
  id,
  name,
  scope: "province",
  territoryProduct,
  taxShare
});
function stateProfiles(): Profile[] {
  const stateId = +ensureEl<HTMLSelectElement>("incomeState").value;
  const name = pack.states[stateId]?.name || "";
  const city = PROFILES.filter(p => p.scope === "burg");
  if (feudal.has(name)) return [...PROFILES.filter(p => p.id.startsWith("feudal")), ...city];
  if (centralized.has(name))
    return [...PROFILES.filter(p => p.id === "nonfeudalRuler" || p.id.startsWith("governor")), ...city];
  const count = pack.provinces.filter(p => p?.i && !p.removed && p.state === stateId).length;
  switch (name) {
    case "Алтай":
      const tark = regional("tark", "Глава клана", 0.15, 0.01 / Math.max(1, count));
      return [tark, { ...tark, id: "tarkEstate", name: "Знать клана — отдельное поселение", scope: "burg" }];
    case "Великая Орда":
      return [
        regional("clan", "Глава клана", 0.15, 1),
        regional("headman", "Староста Драконьих хребтов", 1, 0.25),
        { ...regional("clanEstate", "Знать клана — отдельное поселение", 0.15, 1), scope: "burg" }
      ];
    case "Визалия":
      return [
        regional("kgosi", "Кгоси", 0.2, 0.2),
        regional("chief", "Вождь", 0.3, 0.3),
        regional("rehir", "Рехир", 0.5, 0.5)
      ];
    case "Кёрсед":
      return [{ id: "kersed", name: "Властитель — доход выбранного города", scope: "burg", taxShare: 0 }];
    case "Элдия":
      return [{ id: "elder", name: "Старейшина города", scope: "burg" }];
    case "Миротворцы":
      return [regional("peace", "Глава Миротворцев", 1, 1), regional("order", "Глава Ордена", 1, 1)];
    default:
      return city;
  }
}
type Holding = (typeof pack.provinces)[number];
const ranks: Record<string, string[]> = {
  kgosi: ["кгоси"],
  chief: ["вождь"],
  rehir: ["рехир"]
};
function eligibleHolding(p: Holding, profile: Profile): boolean {
  if (profile.id === "clanEstate") return p.formName === "Clan";
  if (profile.scope === "burg") return true;
  if (pack.states[p.state]?.name === "Йотунхельм" && p.name === "Галич") return false;
  if (profile.id === "clan") return p.formName === "Clan";
  if (profile.id === "headman") return p.name === "Драконьи хребты";
  if (["feudalBaron","feudalLord","governorBaron","governorLord"].includes(profile.id)) {
    const level = profile.id.endsWith("Lord") ? 2 : 1;
    return provinceLevel(p.i) === level && territorialRole(p, level) === profile.id;
  }
  const forms = ranks[profile.id];
  if (forms) {
    if (pack.states[p.state]?.name === "Визалия" && p.formName === "Tribe" && !p.tags?.length) return true;
    return forms.some(form => p.formName === form || p.tags?.includes(form));
  }
  if (profile.id === "order") return p.name === "Орден";
  if (profile.id === "peace") return p.name === "Миротворцы";
  if (profile.id === "governorCounty" || profile.id === "feudalCounty")
    return !provinceLevel(p.i) && (!p.liege || ["County", "Earldom"].includes(p.formName));
  return profile.scope !== "state" || !p.liege;
}

function territorialRole(province: Holding, level: number) {
  const name = pack.states[province.state].name;
  if (name === "Визалия") return level === 1 ? "chief" : "rehir";
  const title = level === 1 ? "Baron" : "Lord";
  if (feudal.has(name)) return "feudal" + title;
  return centralized.has(name) ? "governor" + title : "";
}

function controlledFor(profile: Profile, state: number) {
  return territories().filter(area => {
    const province = pack.provinces[area.province];
    return province.state === state && territorialRole(province, isLordship(area) ? 2 : 1) === profile.id;
  });
}

function availableProfiles(): Profile[] {
  const state = +ensureEl<HTMLSelectElement>("incomeState").value;
  const holdings = pack.provinces.filter(p => p?.i && !p.removed && p.state === state);
  return stateProfiles().flatMap<Profile>(profile => {
    if (!["feudalLord", "feudalBaron", "governorLord", "governorBaron"].includes(profile.id)) return [profile];
    const estate: Profile = {
      ...profile, id: profile.id + "Estate", scope: "burg", name: profileName(profile) + " — отдельное поселение"
    };
    return holdings.some(p => eligibleHolding(p, profile)) || controlledFor(profile,state).length ? [profile, estate] : [estate];
  });
}

function populateStates(): void {
  const select = ensureEl<HTMLSelectElement>("incomeState");
  const current = select.value;
  select.replaceChildren(
    ...pack.states
      .filter(state => state?.i && !state.removed)
      .map(state => new Option(state.fullName || state.name, String(state.i)))
  );
  if (Array.from(select.options).some(option => option.value === current)) select.value = current;
}

function refreshTargets(): void {
  const profile = getProfile();
  const ruler = profile.scope === "state";
  const owner = profile.scope === "burg";
  const clanEstate = profile.id === "clanEstate";
  ensureEl("incomeBurgRow").hidden = !owner;
  ensureEl("incomeProvinceRow").querySelector("label")!.textContent = ruler ? t("Direct holding") : t("Territory");

  const stateId = +ensureEl<HTMLSelectElement>("incomeState").value;
  const provinceSelect = ensureEl<HTMLSelectElement>("incomeProvince");
  const currentProvince = provinceSelect.value;
  const provinces = pack.provinces.filter(province => province?.i && !province.removed && province.state === stateId);
  const eligible = provinces.filter(province => eligibleHolding(province, profile));
  provinceSelect.replaceChildren(
    ...(ruler ? [new Option(t("No direct holding"), "")] : owner && !clanEstate ? [new Option("Все территории (фильтр)", "")] : []),
    ...eligible.map(province => new Option(province.fullName || province.name, String(province.i)))
  );
  for (const area of controlledFor(profile,stateId)) {
    const parent = options.map.controlledTerritories?.find(t => t.id === area.parent);
    const path = [pack.provinces[area.province].name, parent?.name, area.name].filter(Boolean).join(" → ");
    provinceSelect.add(new Option(rank(area)+" · "+path, "controlled-"+area.id));
  }
  if (provinceSelect.dataset.scope === profile.scope && Array.from(provinceSelect.options).some(o=>o.value===currentProvince))
    provinceSelect.value = currentProvince;
  provinceSelect.dataset.scope = profile.scope;

  const burgSelect = ensureEl<HTMLSelectElement>("incomeBurg");
  const currentBurg = burgSelect.value;
  burgSelect.replaceChildren();
  if (owner && (!clanEstate || provinceSelect.value)) {
    const ids = provinceSelect.value ? getTerritoryIds(+provinceSelect.value, stateId) : null;
    const burgs = pack.burgs.filter(
      burg => burg?.i && !burg.removed && burg.state === stateId && (!ids || ids.has(pack.cells.province[burg.cell]))
    );
    burgSelect.replaceChildren(...burgs.map(burg => new Option(burg.name || `Burg ${burg.i}`, String(burg.i))));
    if (burgs.some(b => String(b.i) === currentBurg)) burgSelect.value = currentBurg;
  }
  const empty = owner ? !burgSelect.value : !ruler && !provinceSelect.value;
  ensureEl<HTMLButtonElement>("incomeCalculate").disabled = empty || !stateId;
  ensureEl("incomeResult").replaceChildren();
  if (empty)
    showResultMessage(
      ensureEl("incomeResult"),
      owner ? t("No settlements in this selection.") : t("No mapped holding for this role.")
    );
  ensureEl<HTMLButtonElement>("incomeReport").disabled = true;
}

function getTerritoryIds(rootId: number, stateId: number): Set<number> {
  const ids = new Set([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const province of pack.provinces) {
      if (!province?.i || province.removed || province.state !== stateId || ids.has(province.i)) continue;
      if (province.liege && ids.has(province.liege)) {
        ids.add(province.i);
        changed = true;
      }
    }
  }
  return ids;
}

function calculate(): IncomeTreeResult | null {
  const profile = getProfile();
  const result = ensureEl("incomeResult");
  if (profile.id !== ensureEl<HTMLSelectElement>("incomeProfile").value) return null;
  if (profile.scope === "burg") return calculateBurg(result, profile);

  const stateId = +ensureEl<HTMLSelectElement>("incomeState").value;
  const state = pack.states[stateId];
  const accounts = Accounts.ofState(stateId);
  if (!state || !accounts) {
    showResultMessage(result, t("Run the economy regeneration before calculating income."));
    return null;
  }
  const target = ensureEl<HTMLSelectElement>("incomeProvince").value;
  if (target.startsWith("controlled-")) {
    const area = controlledFor(profile,stateId).find(t => "controlled-"+t.id === target);
    if (!area) {
      showResultMessage(result, t("Choose a territory to calculate income."));
      return null;
    }
    const calculation = calculateIncomeTree(buildControlledTree(area,profile));
    renderSummary(result,calculation);
    return calculation;
  }
  const provinceId = +target || 0;
  const province = pack.provinces[provinceId];
  if (
    provinceId
      ? !province || province.removed || province.state !== stateId || !eligibleHolding(province, profile)
      : profile.scope === "province"
  ) {
    showResultMessage(result, t("Choose a territory to calculate income."));
    return null;
  }
  const ledger = buildSettlementLedger();
  const areas = buildTerritoryAreaIndex(stateId);
  const root =
    profile.scope === "state"
      ? buildStateTree(stateId, profile, provinceId, ledger, areas)
      : buildProvinceTree(provinceId, stateId, profile, provinceId, ledger, areas);
  if (!root) {
    showResultMessage(result, t("Choose a territory to calculate income."));
    return null;
  }
  const calculation = calculateIncomeTree(root);
  renderSummary(result, calculation);
  return calculation;
}

function calculateBurg(result: HTMLElement, profile: Profile): IncomeTreeResult | null {
  const burgId = +ensureEl<HTMLSelectElement>("incomeBurg").value;
  const burg = pack.burgs[burgId];
  const stateId = +ensureEl<HTMLSelectElement>("incomeState").value;
  const filterId = +ensureEl<HTMLSelectElement>("incomeProvince").value;
  if (
    !burgId ||
    !burg ||
    burg.removed ||
    burg.state !== stateId ||
    (profile.id === "clanEstate" && pack.provinces[filterId]?.formName !== "Clan") ||
    (filterId && !isInTerritory(pack.cells.province[burg.cell], filterId, stateId))
  ) {
    showResultMessage(result, t("Choose a settlement to calculate income."));
    return null;
  }
  if (!Accounts.ofState(burg.state || 0)) {
    showResultMessage(result, t("Run the economy regeneration before calculating income."));
    return null;
  }
  const node = buildSettlementNode(
    burgId,
    profile,
    false,
    "",
    buildSettlementLedger(),
    buildTerritoryAreaIndex(burg.state || 0)
  );
  if (profile.id === "elder") {
    const capitalElder = burg.name?.toLowerCase() === "аланлагос";
    node.taxRate = capitalElder ? 0.64 : 0.01;
    if (capitalElder) {
      const territory = Accounts.ofProvince(pack.cells.province[burg.cell]);
      if (territory) {
        node.taxesBase = sumTaxParts([territory.taxes]);
        node.taxSource = taxBreakdown(territory.taxes);
      }
    } else {
      node.taxesBase = sumTaxParts([Accounts.getBudget(stateId)]);
      node.taxSource = t("State taxes");
    }
  }
  const calculation = calculateIncomeTree(node);
  renderSummary(result, calculation);
  return calculation;
}

function buildStateTree(
  stateId: number,
  profile: Profile,
  directProvinceId: number,
  ledger: Map<number, SettlementLedger>,
  areas: Map<number, number>
): IncomeTreeNode {
  const state = pack.states[stateId];

  const provinces = pack.provinces.filter(province => province?.i && !province.removed && province.state === stateId);
  const roots = provinces.filter(
    province => !provinces.some(other => other.i === province.liege) && eligibleHolding(province, profile)
  );
  const children = roots
    .map(province => buildProvinceTree(province.i, stateId, profile, directProvinceId, ledger, areas))
    .filter((node): node is IncomeTreeNode => Boolean(node));
  const provinceAccounts = provinces
    .map(province => Accounts.ofProvince(province.i))
    .filter((account): account is NonNullable<typeof account> => Boolean(account));
  const assigned = new Set(provinces.map(p => p.i));
  const unassignedProduct = pack.burgs
    .filter(b => b?.i && !b.removed && b.state === stateId && !assigned.has(pack.cells.province[b.cell]))
    .reduce((total, b) => total + (ledger.get(b.i)?.product ?? 0), 0);
  const provinceTaxes = sumTaxBreakdown(provinceAccounts.map(account => account.taxes));
  const budget = Accounts.getBudget(stateId);
  const remainder = {
    salesTax: budget.salesTax - provinceTaxes.salesTax,
    tariffs: budget.tariffs - provinceTaxes.tariffs,
    pollTax: budget.pollTax - provinceTaxes.pollTax,
    marketFees: budget.marketFees - provinceTaxes.marketFees
  };
  const landArea = roots.reduce((total, province) => total + (areas.get(province.i) || 0), 0);
  const stateArea = state.area || 0;
  return {
    name: state.fullName || state.name,
    kind: t("Country"),
    parent: "",
    productBase: unassignedProduct,
    productSource: t("Settlements outside provinces"),
    productRate: profile.totalProduct || 0,
    taxesBase: sumTaxParts([remainder]),
    taxSource: taxBreakdown(remainder),
    taxRate: profile.taxShare || 0,
    explanation: t("State income is the recursive sum of its regions and the unassigned state balance."),
    details: [
      t(
        "Territory shares are based on mapped land area; settlements are valued by their own recorded product, not by the count of settlements."
      ),
      `${t("Area covered by provinces")}: ${rn(landArea, 2)} / ${rn(stateArea, 2)}`
    ],
    children
  };
}

function buildProvinceTree(
  provinceId: number,
  stateId: number,
  profile: Profile,
  directProvinceId: number,
  ledger: Map<number, SettlementLedger>,
  areas: Map<number, number>
): IncomeTreeNode | null {
  const province = pack.provinces[provinceId];
  const accounts = Accounts.ofProvince(provinceId);
  if (!province || province.removed || !accounts) return null;
  if (profile.scope === "state" && pack.states[stateId].name === "Йотунхельм" && province.name === "Галич") return null;
  const subProvinces = pack.provinces.filter(
    child => child?.i && !child.removed && child.state === stateId && child.liege === provinceId
  );
  const burgs = pack.burgs.filter(burg => burg?.i && !burg.removed && pack.cells.province[burg.cell] === provinceId);
  const children = [
    ...burgs.map(burg =>
      buildSettlementNode(
        burg.i,
        profile,
        isDirectTerritory(provinceId, directProvinceId, stateId),
        province.fullName || province.name,
        ledger,
        areas
      )
    ),
    ...subProvinces
      .map(child => buildProvinceTree(child.i, stateId, profile, directProvinceId, ledger, areas))
      .filter((node): node is IncomeTreeNode => Boolean(node))
  ];

  const burgTaxes = sumTaxBreakdown(burgs.map(burg => ledger.get(burg.i)));
  const localTaxes = {
    salesTax: accounts.taxes.salesTax - burgTaxes.salesTax,
    tariffs: accounts.taxes.tariffs - burgTaxes.tariffs,
    pollTax: accounts.taxes.pollTax - burgTaxes.pollTax,
    marketFees: accounts.taxes.marketFees - burgTaxes.marketFees
  };
  const direct = isDirectTerritory(provinceId, directProvinceId, stateId);
  const rates = ratesFor(profile, direct);
  const area = areas.get(provinceId) || 0;
  const parentArea = province.liege ? areas.get(province.liege) || 0 : pack.states[stateId].area || 0;
  return {
    name: province.fullName || province.name,
    kind: t("Region"),
    parent: province.liege
      ? pack.provinces[province.liege]?.fullName || pack.provinces[province.liege]?.name || ""
      : "",
    productBase: 0,
    productSource: t("Settlement product is included in settlement rows."),
    productRate: rates.product,
    taxesBase: sumTaxParts([localTaxes]),
    taxSource: taxBreakdown(localTaxes),
    taxRate: rates.tax,
    explanation: t("Region income is calculated locally, then added to subordinate regions recursively."),
    details: [
      t("Rural income and rural poll tax remain in the region balance and are not duplicated in settlement rows."),
      t(
        "Sales tax belongs to the seller state, tariffs to the importer, unpaid poll tax is excluded, and market fees belong to the market-center state."
      ),
      `${t("Area share within liege territory")}: ${rn(parentArea ? (area / parentArea) * 100 : 0, 2)}%`,
      t("Settlement rows use their own product and credited taxes; no equal-per-settlement division is used.")
    ],
    children
  };
}

// A barony already includes all cells of its lordships. Never add them twice.
function buildControlledTree(area: Territory, profile: Profile): IncomeTreeNode {
  const province = pack.provinces[area.province];
  const parent = options.map.controlledTerritories?.find(t => t.id === area.parent);
  const ledger = buildSettlementLedger();
  const rates = ratesFor(profile,true);
  const paid = ruralTaxRates();
  const cells = new Set(area.cells);
  const size = area.cells.reduce((sum,c)=>sum+pack.cells.area[c],0);
  const areas = new Map([[area.province,size]]);
  const pollTax = area.cells.reduce((sum,c) => sum + (pack.cells.pop[c] || 0) *
    (paid.get(pack.cells.market[c])?.get(province.state) || 0), 0);
  return {
    name: area.name, kind: rank(area), parent: parent?.name ?? province.name,
    productBase: 0, productRate: rates.product,
    productSource: t("Settlement product is included in settlement rows."),
    taxesBase: pollTax, taxRate: rates.tax,
    taxSource: t("Poll tax"),
    explanation: "Сельская подать распределена по населению внутри рынка. Города учтены по одному разу.",
    children: pack.burgs.filter(b=>b?.i && !b.removed && b.state===province.state && cells.has(b.cell))
      .map(b=>buildSettlementNode(b.i,profile,true,area.name,ledger,areas))
  };
}

function buildTerritoryAreaIndex(stateId: number): Map<number, number> {
  const provinces = pack.provinces.filter(province => province?.i && !province.removed && province.state === stateId);
  const provinceIds = new Set(provinces.map(province => province.i));
  const directArea = new Map<number, number>();
  for (const cellId of pack.cells.i) {
    const provinceId = pack.cells.province[cellId];
    if (provinceIds.has(provinceId))
      directArea.set(provinceId, (directArea.get(provinceId) || 0) + pack.cells.area[cellId]);
  }
  const children = new Map<number, number[]>();
  for (const province of provinces) {
    if (!province.liege || !provinceIds.has(province.liege)) continue;
    const ids = children.get(province.liege) || [];
    ids.push(province.i);
    children.set(province.liege, ids);
  }
  const totals = new Map<number, number>();
  const sumArea = (provinceId: number, visiting: Set<number>): number => {
    if (totals.has(provinceId)) return totals.get(provinceId)!;
    if (visiting.has(provinceId)) return 0;
    visiting.add(provinceId);
    const total =
      (directArea.get(provinceId) || 0) +
      (children.get(provinceId) || []).reduce((sum, childId) => sum + sumArea(childId, visiting), 0);
    visiting.delete(provinceId);
    totals.set(provinceId, total);
    return total;
  };
  for (const province of provinces) sumArea(province.i, new Set());
  return totals;
}

function buildSettlementNode(
  burgId: number,
  profile: Profile,
  direct: boolean,
  parent: string,
  ledger: Map<number, SettlementLedger>,
  areas: Map<number, number>
): IncomeTreeNode {
  const burg = pack.burgs[burgId];
  const settlement = ledger.get(burgId)!;
  const rates = ratesFor(profile, direct);
  const cellArea = pack.cells.area[burg.cell] || 0;
  const provinceId = pack.cells.province[burg.cell];
  const area = provinceId ? areas.get(provinceId) || 0 : pack.states[burg.state || 0]?.area || 0;
  return {
    name: burg.name || `Burg ${burgId}`,
    kind: t("Settlement"),
    parent,
    productBase: settlement.product,
    productSource: t("Settlement net product and market margins credited to its market center."),
    productRate: rates.product,
    taxesBase: settlement.taxes,
    taxSource: taxBreakdown(settlement),
    taxRate: rates.tax,
    explanation: t("Settlement income uses its own last-run product and taxes credited by the economy model."),
    details: [
      `${t("Net product from last economy run")}: ${reportNumber(burg.product || 0)} (${t("sales less production inputs")}).`,
      `${t("Settlement cell area")}: ${rn(cellArea, 2)}; ${t("share of territory area")}: ${rn(area ? (cellArea / area) * 100 : 0, 2)}%.`,
      ...settlement.productDetails,
      ...settlement.taxDetails
    ],
    children: []
  };
}

function buildSettlementLedger(): Map<number, SettlementLedger> {
  const ledger = new Map<number, SettlementLedger>();
  const marketMargins = new Map<number, Map<number, { amount: number; deals: number }>>();
  const get = (burgId: number) => {
    let row = ledger.get(burgId);
    if (!row) {
      row = {
        product: pack.burgs[burgId]?.product || 0,
        salesTax: 0,
        tariffs: 0,
        pollTax: pack.burgs[burgId]?.pollTaxPaid || 0,
        marketFees: 0,
        taxes: 0,
        productDetails: [],
        taxDetails: []
      };
      ledger.set(burgId, row);
    }
    return row;
  };
  for (const burg of pack.burgs) if (burg?.i && !burg.removed) get(burg.i);

  for (const [index, deal] of pack.deals.entries()) {
    const [traderId, marketId, goodId, , , , tax, tariff] = deal;
    const trader = pack.burgs[traderId];
    const market = Markets.get(marketId);
    const centerId = market?.centerBurgId || 0;
    const margin = Deals.getMargin(deal);
    if (margin && centerId) {
      get(centerId).product += margin;
      const byMarket = marketMargins.get(centerId) || new Map<number, { amount: number; deals: number }>();
      const item = byMarket.get(marketId) || { amount: 0, deals: 0 };
      item.amount += margin;
      item.deals++;
      byMarket.set(marketId, item);
      marketMargins.set(centerId, byMarket);
    }
    if (!tax && !tariff) continue;
    const { taxState, tariffState } = Taxes.getTaxStates(deal);
    const traderState = trader?.state || 0;
    const taxRecipient = getTaxSettlementRecipient(traderId, traderState, taxState, centerId);
    const tariffRecipient = getTaxSettlementRecipient(traderId, traderState, tariffState, centerId);
    if (tax && taxRecipient) {
      const recipient = get(taxRecipient);
      recipient.salesTax += tax;
      recipient.taxDetails.push(
        `${t("Deal")} ${index + 1}, ${Goods.get(goodId)?.name || `${t("Good")} ${goodId}`}: ${t("Sales tax")}: ${reportNumber(tax)}. ${traderState === taxState ? t("Credited to the seller burg in its own state.") : t("Credited to the market center for the seller state.")}`
      );
    }
    if (tariff && tariffRecipient) {
      const recipient = get(tariffRecipient);
      recipient.tariffs += tariff;
      recipient.taxDetails.push(
        `${t("Deal")} ${index + 1}, ${Goods.get(goodId)?.name || `${t("Good")} ${goodId}`}: ${t("Tariff")}: ${reportNumber(tariff)}. ${traderState === tariffState ? t("Credited to the burg in the importing state.") : t("Credited to the market center for the importing state.")}`
      );
    }
  }

  for (const [burgId, byMarket] of marketMargins) {
    for (const [marketId, item] of byMarket) {
      const market = Markets.get(marketId);
      get(burgId).productDetails.push(
        `${t("Market margin")}: ${market?.name || marketId}, ${item.deals} ${t("deals")}, ${reportNumber(item.amount)}; ${t("credited to the market-center settlement")}.`
      );
    }
  }
  for (const market of pack.markets) {
    const centerId = market?.centerBurgId;
    if (!centerId) continue;
    const row = get(centerId);
    const ruralMargin = market.rural?.margin || 0;
    const fee = market.feePaid || 0;
    row.product += ruralMargin;
    row.marketFees += fee;
    if (ruralMargin)
      row.productDetails.push(
        `${t("Rural market margin")}: ${market.name || market.i}, ${reportNumber(ruralMargin)}; ${t("credited to the market-center settlement")}.`
      );
    if (fee)
      row.taxDetails.push(
        `${t("Market fee")}: ${market.name || market.i}, ${reportNumber(fee)}; ${t("credited to the market-center state")}.`
      );
  }
  for (const row of ledger.values()) {
    if (row.pollTax)
      row.taxDetails.push(`${t("Poll tax paid")}: ${reportNumber(row.pollTax)}; ${t("unpaid amounts are excluded")}.`);
    row.taxes = row.salesTax + row.tariffs + row.pollTax + row.marketFees;
  }
  return ledger;
}

function sumTaxParts(parts: Array<TaxParts | undefined>): number {
  return parts.reduce(
    (total, row) => total + (row?.salesTax || 0) + (row?.tariffs || 0) + (row?.pollTax || 0) + (row?.marketFees || 0),
    0
  );
}

function sumTaxBreakdown(parts: Array<TaxParts | undefined>): TaxParts {
  const total = { salesTax: 0, tariffs: 0, pollTax: 0, marketFees: 0 };
  for (const row of parts) {
    if (!row) continue;
    total.salesTax += row.salesTax;
    total.tariffs += row.tariffs;
    total.pollTax += row.pollTax;
    total.marketFees += row.marketFees;
  }
  return total;
}

function taxBreakdown(row: TaxParts): string {
  return `${t("Sales tax")}: ${reportNumber(row.salesTax)}; ${t("Tariffs")}: ${reportNumber(row.tariffs)}; ${t("Poll tax")}: ${reportNumber(row.pollTax)}; ${t("Market fees")}: ${reportNumber(row.marketFees)}`;
}

function reportNumber(value: number): string {
  return formatRpCoins(value);
}

function ratesFor(profile: Profile, direct: boolean): { product: number; tax: number } {
  const product =
    profile.scope === "burg"
      ? profile.territoryProduct ?? 1
      : profile.scope === "state"
        ? (profile.totalProduct || 0) + (direct ? profile.directProduct || 0 : 0)
        : profile.territoryProduct || 0;
  return { product, tax: profile.taxShare ?? (profile.scope === "burg" ? 1 : 0) };
}

function isInTerritory(provinceId: number, territoryId: number, stateId: number): boolean {
  if (!territoryId) return false;
  let current: (typeof pack.provinces)[number] | undefined = pack.provinces[provinceId];
  const visited = new Set<number>();
  while (current && !current.removed && current.state === stateId && !visited.has(current.i)) {
    visited.add(current.i);
    if (current.i === territoryId) return true;
    current = current.liege ? pack.provinces[current.liege] : undefined;
  }
  return false;
}

function isDirectTerritory(provinceId: number, territoryId: number, stateId: number): boolean {
  return isInTerritory(provinceId, territoryId, stateId) && !pack.provinces[provinceId]?.liege;
}

function renderSummary(result: HTMLElement, calculation: IncomeTreeResult): void {
  const total = calculation.total;
  result.innerHTML = [
    row(t("Product base from recursive sum"), total.productBase),
    row(t("Tax base from recursive sum"), total.taxesBase),
    note(`Доход от продукта ×${PAYOUT_MULTIPLIER} · налоги по ставке роли`),
    row(t("Product income from all rows"), total.productIncome),
    row(t("Tax income from all rows"), total.taxIncome),
    totalRow(t("Income per game month"), total.monthly),
    note(t("The report explains settlement, region and state rows, area shares, rates and tax attribution."))
  ].join("");
}

function createReport(calculation: IncomeTreeResult): string {
  const rows: string[][] = [];
  const addNode = (result: IncomeTreeResult, depth = 0) => {
    const { node, own, total } = result;
    rows.push([
      node.kind,
      `${"  ".repeat(depth)}${node.name}`,
      node.parent,
      reportNumber(own.productBase),
      node.productSource,
      `${rn(node.productRate * 100, 2)}%`,
      reportNumber(own.productIncome),
      reportNumber(own.taxesBase),
      node.taxSource,
      `${rn(node.taxRate * 100, 2)}%`,
      reportNumber(own.taxIncome),
      reportNumber(own.monthly),
      node.explanation
    ]);
    for (const detail of node.details || [])
      rows.push([
        t("Calculation source"),
        `${"  ".repeat(depth + 1)}${detail}`,
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        ""
      ]);
    for (const child of result.children) addNode(child, depth + 1);
    if (node.children.length)
      rows.push([
        t("Recursive subtotal"),
        node.name,
        "",
        reportNumber(total.productBase),
        "",
        "",
        reportNumber(total.productIncome),
        reportNumber(total.taxesBase),
        "",
        "",
        reportNumber(total.taxIncome),
        reportNumber(total.monthly),
        t("Subtotal adds the local row and all recursively calculated children.")
      ]);
  };
  addNode(calculation);
  const profile = getProfile();
  const stateName = ensureEl<HTMLSelectElement>("incomeState").selectedOptions[0]?.textContent || "";
  const territoryName = ensureEl<HTMLSelectElement>("incomeProvince").selectedOptions[0]?.textContent || "";
  const burgName = ensureEl<HTMLSelectElement>("incomeBurg").selectedOptions[0]?.textContent || "";
  const headers = [
    t("Row type"),
    t("Entity"),
    t("Parent entity"),
    t("Product base"),
    t("Product source"),
    t("Product rate"),
    t("Product income"),
    t("Tax base"),
    t("Tax source and attribution"),
    t("Tax rate"),
    t("Tax income"),
    t("Total per game month"),
    t("Why this value is included")
  ];
  return [
    [t("Income report"), ""],
    ["Множитель дохода от продукта", `×${PAYOUT_MULTIPLIER}`],
    [t("Role"), profileName(profile)],
    [t("State"), stateName],
    [profile.scope === "state" ? t("Direct holding") : t("Territory"), territoryName],
    [t("Settlement"), profile.scope === "burg" ? burgName : ""],
    [
      t("Calculation target"),
      profile.scope === "burg"
        ? t("Individual settlement")
        : profile.scope === "state"
          ? t("Entire state")
          : t("Entire region")
    ],
    [t("Currency units"), t("Amounts are RP coin counts: 1 gold coin = 100 silver coins = 10,000 copper coins.")],
    [
      t("Economy run"),
      t("The report uses the most recent economy regeneration and the model's tax attribution rules.")
    ],
    headers,
    ...rows
  ]
    .map(row => row.map(csvCell).join(";"))
    .join("\r\n");
}

function csvCell(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

function downloadReport(report: string): void {
  if (!report) return;
  const url = URL.createObjectURL(new Blob(["\uFEFF", report], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "income-calculation-report.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getProfile(): Profile {
  const profiles = availableProfiles();
  return profiles.find(profile => profile.id === ensureEl<HTMLSelectElement>("incomeProfile").value) || profiles[0];
}

function profileName(profile: Profile): string {
  const labels: Record<string, string> = {
    feudalRuler: "Feudal ruler",
    nonfeudalRuler: "Non-feudal ruler",
    feudalCounty: "Feudal count",
    feudalBaron: "Feudal baron",
    feudalLord: "Feudal lord",
    governorCounty: "Governor (county)",
    governorBaron: "Governor (barony)",
    governorLord: "Governor (lordship)",
    burgOwner: "Burg owner"
  };
  return labels[profile.id] ? t(labels[profile.id]) : profile.name;
}

function row(label: string, value: number): string {
  return `<p><span>${escapeHtml(label)}</span><strong style="float:right">${escapeHtml(formatRpCoins(value))}</strong></p>`;
}

function totalRow(label: string, value: number): string {
  return `<p class="total"><span>${escapeHtml(label)}</span><strong style="float:right">${escapeHtml(formatRpCoins(value))}</strong></p>`;
}

function note(message: string): string {
  return `<p class="muted">${escapeHtml(message)}</p>`;
}

function showResultMessage(result: HTMLElement, message: string): void {
  result.innerHTML = note(message);
}

export const IncomeCalculator = { open };
