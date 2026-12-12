import { select } from "d3";
import { Controllers } from "@/controllers";
import { offerNamesIn } from "@/controllers/society/named-places";
import { CULTURE_TYPES } from "@/data/culture-types";
import { isRelation, RELATIONS } from "@/data/diplomacy";
import { EXPENSES, type Expense } from "@/data/expenses";
import { CULTURE_TYPE_LABELS, EXPENSE_LABELS } from "@/data/id-labels";
import { Accounts } from "@/model/economy/accounts";
import { Corruption } from "@/model/economy/corruption";
import { StateOrders } from "@/model/economy/state-orders";
import { Icons } from "@/model/icons";
import { Military } from "@/model/political/military-generator";
import { Stability } from "@/model/political/stability";
import { STATE_FORMS, type State, States } from "@/model/political/states-generator";
import { Development } from "@/model/society/development-generator";
import { Meanings } from "@/model/society/names/meanings";
import { Tags } from "@/model/tags";
import { formatPrice, getArea, getAreaUnit } from "@/model/units";
import { removeEmblem } from "@/renderers/draw-emblems";
import { drawRegiment } from "@/renderers/draw-military";
import { EmblemRenderer } from "@/renderers/emblems/renderer";
import { Layers } from "@/renderers/layers";
import { fog, unfog } from "@/renderers/overlays/fogging";
import { speak } from "@/services/speech";
import { eraLabel } from "@/ui/development-view";
import { Dialog } from "@/ui/dialog/dialog";
import { closeEntityDialogs, noteButton, refreshEditors } from "@/ui/dialog/dialog-helpers";
import { EconomyTerms, prosperityLevel, renderProsperityPercent, tone } from "@/ui/economy-view";
import type { FillBoxElement } from "@/ui/elements/fill-box";
import { highlightElement } from "@/ui/map/highlight";
import { zoomTo } from "@/ui/map/zoom";
import { toast } from "@/ui/toasts";
import { sentences, t } from "@/utils/i18n";
import { getAdjective } from "@/utils/language-utils";
import { ensureEl, findEl } from "@/utils/node-utils";
import { rn, si } from "@/utils/number-utils";
import { capitalize, errorText, escapeHtml } from "@/utils/string-utils";

const dialogId = "stateEditor";
const CUSTOM_FORM = "+custom";

let stateId = 0;
const openSections = new Set<string>(); // sections start folded; the ones opened stay open for the session

function open(id: number): void {
  const state = pack.states[id];
  if (options.app.mode || !id || !state || state.removed) return;
  Dialog.closeAll(".stable");
  Layers.show("states", "borders");

  stateId = id;
  renderDialog();
  refresh();

  Dialog.open(dialogId, {
    title: t("Edit State"),
    width: "min(28em, calc(100vw - 20px))",
    maxHeight: window.innerHeight - 20, // all sections open can outgrow the screen
    position: { my: "left top", at: "left+10 top+10", of: "svg" },
    onClose: close,
    onRefresh: refreshKeepingEdit
  });
  window.addEventListener("resize", fitHeight);
}

const fitHeight = () => Dialog.update(dialogId, { maxHeight: window.innerHeight - 20 });

function renderDialog(): void {
  Dialog.destroy(dialogId);
  const html = /* html */ `<div id="${dialogId}" class="dialog">
    <style>
      #stateEditorHeader { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 0.8em; align-items: center }
      #stateEditorTitle { display: flex; align-items: center; gap: 0.3em; font-size: 1.3em; font-weight: bold }
      #stateEditorTable { width: 100%; border-collapse: collapse; margin-top: 0.4em }
      #stateEditorTable td { padding: 0.1em 0.3em; line-height: 1.6; vertical-align: middle }
      #stateEditorTable td:first-child { color: #555; white-space: nowrap; width: 7.5em }
      #stateEditorTable td:nth-child(2) { text-align: right }
      #stateEditorTable td.act { width: 1.6em; padding: 0; text-align: center }
      #stateEditorTable .note { font-size: 0.85em; color: #666; margin-right: 0.4em }
      #stateEditorTable .editing .note { display: none }
      #stateEditorTable .band td { background: #eee; color: #333; font-weight: bold; border-top: 1px solid #ccc; line-height: 1.5; cursor: pointer; text-align: left }
      #stateEditorTable .band td > span:last-child { float: right; display: flex; gap: 2px; font-weight: normal }
      #stateEditorTable button { padding: 0 3px; font-size: 0.8em }
      #stateEditorTable .band .summary { font-weight: normal; color: #666 }
      #stateEditorTable .band .summary:not(:empty)::before { content: " · " }
      #stateEditorTable tbody:not(.closed) .summary, #stateEditorTable .closed tr:not(.band) { display: none }
      #stateEditorTable .band td::before { content: "▾ " }
      #stateEditorTable .closed .band td::before { content: "▸ " }
      #stateEditorTable .total td { font-weight: bold; border-top: 1px solid #ccc }
      #stateEditorTable .name { display: inline-block; max-width: 12em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; vertical-align: bottom }
      #stateEditorTable .swatch { display: inline-block; width: 0.8em; height: 0.8em; margin-right: 0.25em; vertical-align: middle; outline: 1px solid #0003 }
      #stateEditorTable .edit { display: flex; gap: 0.3em; align-items: center; flex: 1 }
      #stateEditorTable .edit > select, #stateEditorTable .edit > input { flex: 1; min-width: 0 }
      #${dialogId} .editable:not(.editing) .edit, #${dialogId} .editing .read { display: none }
      #${dialogId} .editable:not(.editing):hover { background: #f4eef1; cursor: text }
      #stateEditorTable tr[data-action]:hover { background: #f4eef1; cursor: pointer }
    </style>
    <div id="stateEditorHeader">
      <svg id="stateEditorEmblem" data-tip="${t("Edit Emblem")}" class="pointer" viewBox="0 0 200 200" width="5em" height="5em">
        <use id="stateEditorEmblemUse"></use>
      </svg>
      <div style="min-width: 0">
        <div id="stateEditorTitle">
          <fill-box id="stateEditorColor" data-tip="${sentences(t("Color"), t("Click to change"))}"></fill-box>
          <span id="stateEditorFullTitle"></span>
        </div>
      </div>
    </div>
    <table id="stateEditorTable"></table>
    <div id="stateEditorBottom" style="margin-top: 0.5em; display: flex; gap: 2px">
      <button id="stateEditorRefresh" data-tip="${t("Refresh")}" class="icon-cw"></button>
      <button id="stateEditorLabel" data-tip="${t("Edit Label")}" class="icon-font"></button>
      <button id="stateEditorLocate" data-tip="${t("Locate on map")}" class="icon-target"></button>
      <button id="stateEditorFocus" data-tip="${t("Toggle state focus")}" class="icon-pin"></button>
      ${noteButton("stateEditorNotes", t("Edit free text notes (legend)"))}
      <button id="stateEditorLock" class="icon-lock-open" data-lock-tip></button>
      <button id="stateEditorRemove" data-tip="${t("Remove")}" data-shortcut="Delete" class="icon-trash fastDelete" style="margin-left: auto"></button>
    </div>
  </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);

  const root = ensureEl(dialogId);
  root.addEventListener("click", onClick);
  root.addEventListener("change", onFieldChange);
  root.addEventListener("keydown", onKeydown);
  root.addEventListener("keyup", onKeyup);
  root.addEventListener("focusout", onFocusout);
  root.addEventListener("mousedown", event => {
    if ((event.target as HTMLElement).closest(".keepFocus")) event.preventDefault(); // the field being edited keeps the focus
  });

  ensureEl("stateEditorEmblem").addEventListener("click", editEmblem);
  ensureEl("stateEditorColor").addEventListener("click", changeColor);
  ensureEl("stateEditorRefresh").addEventListener("click", refreshKeepingEdit);
  ensureEl("stateEditorLabel").addEventListener("click", editLabel);
  ensureEl("stateEditorLocate").addEventListener("click", locate);
  ensureEl("stateEditorFocus").addEventListener("click", toggleFocus);
  ensureEl("stateEditorNotes").addEventListener(
    "click",
    () => void Controllers.NotesEditor.open({ type: "state", id: stateId })
  );
  ensureEl("stateEditorLock").addEventListener("click", toggleLock);
  ensureEl("stateEditorRemove").addEventListener("click", () => remove(stateId));
}

const getState = (): State => pack.states[stateId];

/** Show the state anew; a removed one closes the editor */
function refresh(): void {
  const state = getState();
  if (!state || state.removed) return void Dialog.close(dialogId);
  States.collectStatistics();
  ensureEl(dialogId).dataset.entity = `state:${stateId}`;

  ensureEl<FillBoxElement>("stateEditorColor").fill = state.color ?? "#ffffff";
  ensureEl("stateEditorFullTitle").textContent = state.fullName || state.name;
  EmblemRenderer.trigger(`stateCOA${stateId}`, state.coa);
  ensureEl("stateEditorEmblemUse").setAttribute("href", `#stateCOA${stateId}`);

  const lock = ensureEl("stateEditorLock");
  lock.classList.toggle("icon-lock", Boolean(state.lock));
  lock.classList.toggle("icon-lock-open", !state.lock);
  ensureEl("stateEditorFocus").classList.toggle("pressed", isFocused());

  ensureEl("stateEditorTable").innerHTML = [
    renderState(state),
    renderTerritory(state),
    renderPeople(state),
    renderEconomy(),
    renderBudget(state),
    renderDiplomacy(state),
    renderMilitary(state)
  ].join("");
}

/** Other editors refresh this one by its Refresh button: the field being edited stays open with what was typed */
function refreshKeepingEdit(): void {
  const editing = findEl(dialogId)?.querySelector<HTMLElement>(".editing");
  const draft = editing?.querySelector<HTMLInputElement | HTMLSelectElement>(".edit input, .edit select");
  refresh();
  if (!editing || !draft) return;
  const row = findEl(dialogId)?.querySelector<HTMLElement>(`[data-field="${editing.dataset.field}"]`);
  const control = row?.querySelector<HTMLInputElement | HTMLSelectElement>(".edit input, .edit select");
  if (!row || !control) return;
  row.classList.add("editing");
  control.value = draft.value;
  control.focus();
  if (draft instanceof HTMLInputElement && control instanceof HTMLInputElement && draft.selectionStart !== null)
    control.setSelectionRange(draft.selectionStart, draft.selectionEnd);
}

function renderState(state: State): string {
  const development = Development.getAverages(pack.cells.state)[stateId];
  const typeLabel = CULTURE_TYPE_LABELS[state.type] ?? state.type;
  const capital = pack.burgs[state.capital];
  const says = state.meaning && (state.meaning.pattern !== "proper" || state.meaning.gloss);
  const types = CULTURE_TYPES.map(
    type =>
      `<option value="${type}" ${type === state.type ? "selected" : ""}>${CULTURE_TYPE_LABELS[type] ?? type}</option>`
  ).join("");
  return section("state", t("State"), [state.formName, typeLabel].filter(Boolean).join(" · "), "", [
    row(t("Name"), escapeHtml(state.name), {
      action: "rename",
      button: actionButton("rename", "icon-pencil", t("Rename")),
      tip: t("Rename")
    }),
    says ? row(t("Meaning"), `<i>${escapeHtml(Meanings.gloss(state.meaning!))}</i>`) : "",
    field(
      "fullName",
      t("Full name"),
      escapeHtml(state.fullName ?? ""),
      `<input id="stateEditorFullName" value="${escapeHtml(state.fullName ?? "")}" autocorrect="off" spellcheck="false" />
        <span data-action="speakFullName" class="speaker keepFocus" data-tip="${sentences(t("Speak the name"), t("You can change voice and language in options"))}">🔊</span>
        <span data-action="regenerateFullName" data-tip="${t("Click to re-generate full name")}" class="icon-arrows-cw pointer keepFocus"></span>`,
      t("Type to change the full name")
    ),
    field(
      "form",
      t("Form name"),
      escapeHtml(state.formName ?? ""),
      formSelect(state.formName ?? ""),
      t("Select form name")
    ),
    row(
      t("Capital"),
      capital
        ? `<span class="pointer" data-action="capital" data-tip="${t("Edit Burg")}">${escapeHtml(capital.name ?? "")}</span>`
        : "",
      {
        button: capital
          ? actionButton("capitalZoom", "icon-star-empty", sentences(t("State capital"), t("Click to zoom")))
          : ""
      }
    ),
    field(
      "type",
      t("Type"),
      typeLabel,
      `<select>${types}</select>`,
      sentences(t("State type"), t("Defines growth model"))
    ),
    row(t("Development"), development === undefined ? "" : String(rn(development)), {
      note: development === undefined ? "" : eraLabel(development),
      tip: t("Development: the people's average technology, 0–100, and its era")
    }),
    field(
      "tags",
      t("Tags"),
      escapeHtml(Tags.format(state.tags)),
      `<input value="${escapeHtml(Tags.format(state.tags))}" autocorrect="off" spellcheck="false" />`,
      sentences(t("State tags"), t("Comma-separated list of tags"))
    )
  ]);
}

function renderTerritory(state: State): string {
  const area = `${si(getArea(state.area || 0))} ${getAreaUnit()}`;
  const provinces = (state.provinces ?? []).filter(p => pack.provinces[p] && !pack.provinces[p].removed).length;
  return section(
    "territory",
    t("Territory"),
    `${area} · ${t("Provinces")}: ${provinces} · ${t("Burgs")}: ${state.burgs || 0}`,
    "",
    [
      row(t("Area"), area, { note: `${t("Cells")}: ${state.cells || 0}`, tip: t("State area") }),
      field(
        "expansionism",
        t("Expansion"),
        String(state.expansionism),
        `<input type="number" min="0" max="99" step=".1" value="${state.expansionism}" />`,
        sentences(t("State expansionism"), t("Applies when states are recalculated"))
      ),
      row(t("Provinces"), String(provinces), {
        button: actionButton("provinces", "icon-flag-empty", t("Provinces Editor"))
      }),
      row(t("Burgs"), String(state.burgs || 0), {
        button: actionButton("burgs", "icon-dot-circled", t("Click to overview state burgs")),
        tip: t("Number of burgs")
      })
    ]
  );
}

/** Population, the state's culture with its share of the people, the main faith, and everyone outside both */
function renderPeople(state: State): string {
  const { cells, burgs, cultures, religions } = pack;
  const { scale, urbanization } = options.map.units.population;
  const rural = (state.rural || 0) * scale;
  const urban = (state.urban || 0) * scale * urbanization.rate;

  const peopled: { cell: number; people: number }[] = [];
  for (let cell = 0; cell < cells.i.length; cell++) {
    if (cells.state[cell] !== stateId) continue;
    const burg = cells.burg[cell] ? burgs[cells.burg[cell]] : undefined;
    const townsfolk = burg && !burg.removed ? (burg.population || 0) * urbanization.rate : 0;
    peopled.push({ cell, people: cells.pop[cell] + townsfolk });
  }
  const total = peopled.reduce((sum, { people }) => sum + people, 0);
  const count = (test: (cell: number) => boolean) =>
    peopled.reduce((sum, { cell, people }) => sum + (test(cell) ? people : 0), 0);
  const shares = new Map<number, number>();
  for (const { cell, people } of peopled)
    shares.set(cells.religion[cell], (shares.get(cells.religion[cell]) ?? 0) + people);
  const [religion, believers] = [...shares].reduce((a, b) => (b[1] > a[1] ? b : a), [0, 0]);
  const share = (part: number) => (total ? `${rn((part / total) * 100)}%` : "");
  const named = (entity: { name: string; color?: string } | undefined) =>
    entity
      ? `<span class="swatch" style="background: ${entity.color ?? "#ccc"}"></span><span class="name">${escapeHtml(entity.name)}</span>`
      : "";

  const culture = cultures[state.culture];
  const cultured = count(cell => cells.culture[cell] === state.culture);
  const minorities = count(cell => cells.culture[cell] !== state.culture || cells.religion[cell] !== religion);
  const cultureOptions = cultures
    .filter(c => c.i && !c.removed)
    .map(c => `<option value="${c.i}" ${c.i === state.culture ? "selected" : ""}>${escapeHtml(c.name)}</option>`)
    .join("");
  const summary = `${si(rural + urban)} · ${escapeHtml(culture?.name ?? "")} ${share(cultured)}`;
  return section("people", t("People"), summary, "", [
    row(t("Population"), si(rural + urban), {
      note: `${t("Urban")}: ${share(urban / scale)}`,
      button: actionButton("population", "icon-pencil", t("Change state population")),
      tip: t("Rural: {{rural}}, urban: {{urban}}", { rural: si(rural), urban: si(urban) })
    }),
    field("culture", t("Culture"), named(culture), `<select>${cultureOptions}</select>`, t("Dominant culture"), {
      note: share(cultured),
      button: actionButton("cultures", "icon-users", t("Cultures Editor"))
    }),
    row(t("Religion"), named(religions[religion]), {
      note: share(believers),
      button: actionButton("religions", "icon-chess-bishop", t("Religions Editor"))
    }),
    row(t("Minorities"), share(minorities), { tip: t("Share of other cultures and faiths") })
  ]);
}

function renderEconomy(): string {
  const accounts = Accounts.ofState(stateId);
  const stability = Stability.get(stateId);
  const { markets } = Accounts.getBudget(stateId);
  const prosperity = accounts?.prosperity;
  const sources = accounts
    ? t("Rural produce: {{rural}}, crafts: {{crafts}}, trade: {{trade}}", {
        rural: formatPrice(accounts.rural),
        crafts: formatPrice(accounts.manufacturing),
        trade: formatPrice(accounts.trade)
      })
    : "";
  const product = formatPrice(accounts?.product ?? 0);
  const summary = prosperity == null ? product : `${product} · ${prosperityLevel(prosperity)}`;
  return section("economy", t("Economy"), summary, actionButton("economy", "icon-chart-bar", EconomyTerms.open()), [
    row(t("Product"), formatPrice(accounts?.product ?? 0), { tip: sentences(EconomyTerms.stateProduct(), sources) }),
    row(t("Wealth"), formatPrice(accounts?.wealth ?? 0), { tip: EconomyTerms.wealth() }),
    row(t("Prosperity"), prosperity == null ? "" : renderProsperityPercent(prosperity), {
      note: prosperity == null ? "" : prosperityLevel(prosperity),
      tip: EconomyTerms.prosperity()
    }),
    row(t("Stability"), stability ? `${rn(stability.stability * 100)}%` : "", {
      button: actionButton("stability", "icon-balance-scale", t("Click to open the stability overview")),
      tip: EconomyTerms.stability()
    }),
    row(t("Markets"), String(markets), { tip: t("Markets centered in the state") })
  ]);
}

/** The last run's taxes, what each expense took, what officials pocketed, and the day's balance */
function renderBudget(state: State): string {
  const { salesTax, tariffs, pollTax, marketFees, adjustments, corruption } = Accounts.getBudget(stateId);
  const { budget, spent, treasury, collected } = state.economy;
  const accounts = Accounts.ofState(stateId);
  const revenue = salesTax + tariffs + pollTax + marketFees + adjustments;
  const burden = accounts?.product ? rn((accounts.taxes / accounts.product) * 100, 1) : 0;
  const sources = t(
    "Sales tax: {{sales}}, poll tax: {{poll}}, market licenses: {{fees}}, import tariffs: {{tariffs}}",
    {
      sales: formatPrice(salesTax),
      poll: formatPrice(pollTax),
      fees: formatPrice(marketFees),
      tariffs: formatPrice(tariffs)
    }
  );
  const served = (expense: Expense) =>
    expense === "court" || expense === "infrastructure"
      ? `, ${t("served: {{share}}%", { share: rn(StateOrders.getProvision(state, expense) * 100) })}`
      : "";
  const money = (value: number, className = tone(value)) => `<span class="${className}">${formatPrice(value)}</span>`;
  const button = actionButton("budget", "icon-bank", t("Set the state's taxes, budget and tariffs"));

  return section("budget", t("Budget"), money(treasury), button, [
    row(t("Revenue"), money(revenue, "positive"), {
      note: t("Tax burden: {{burden}}%", { burden }),
      tip: sources
    }),
    ...EXPENSES.map(expense =>
      row(EXPENSE_LABELS[expense], money(-spent[expense], "negative"), {
        note: `${budget[expense]}%${served(expense)}`,
        tip: EconomyTerms.expenseTip(expense)
      })
    ),
    row(t("Corruption"), money(-corruption, "negative"), {
      note: `${rn(Corruption.ofState(state, collected))}%`,
      tip: EconomyTerms.corruption()
    }),
    row(t("Day Balance"), money(treasury), { tip: EconomyTerms.stateTreasury(), total: true })
  ]);
}

/** The other states by what they are to this one, war first */
function renderDiplomacy(state: State): string {
  const groups = new Map<string, State[]>();
  for (const other of pack.states) {
    if (!other.i || other.removed || other.i === stateId) continue;
    const relation = other.diplomacy?.[stateId];
    if (!relation || relation === "Neutral" || relation === "Unknown" || !isRelation(relation)) continue;
    groups.set(relation, [...(groups.get(relation) ?? []), other]);
  }
  const relations = ["Enemy", "Rival", "Suspicion", "Ally", "Friendly", "Suzerain", "Vassal"].filter(relation =>
    groups.has(relation)
  );
  const summary = ["Enemy", "Ally"]
    .filter(relation => groups.has(relation))
    .map(relation => `${RELATIONS[relation].label}: ${groups.get(relation)!.length}`)
    .join(" · ");
  const rows = relations.map(relation => {
    const { label, color, tip, describe } = RELATIONS[relation];
    const names = groups
      .get(relation)!
      .map(
        other =>
          `<span class="pointer" data-action="state" data-id="${other.i}" data-tip="${describe(other.name, state.name)}">${escapeHtml(other.name)}</span>`
      )
      .join(", ");
    return row(`<span class="swatch" style="background: ${color}"></span>${label}`, names, { tip });
  });
  return section(
    "diplomacy",
    t("Diplomacy"),
    summary,
    actionButton("diplomacy", "icon-globe", t("Diplomacy Overview")),
    rows
  );
}

function renderMilitary(state: State): string {
  const regiments = state.military ?? [];
  const computed = rn(Military.getComputedUpkeep(stateId) * 100);
  const troops = Military.getTroops(regiments.reduce((sum, regiment) => sum + regiment.a, 0));
  const units = options.map.military.units
    .map(unit => ({ unit, points: regiments.reduce((sum, regiment) => sum + (regiment.u[unit.name] || 0), 0) }))
    .filter(({ points }) => points > 0)
    .map(({ unit, points }) =>
      row(`${Icons.html(unit.icon || "")} ${capitalize(unit.name.replace(/_/g, " "))}`, si(Military.getTroops(points)))
    );
  return section("military", t("Military"), `${si(troops)} · ${t("Regiments")}: ${regiments.length}`, "", [
    row(t("Total forces"), si(troops), { tip: t("Total military forces") }),
    row(t("Regiments"), String(regiments.length), {
      button: actionButton("regiments", "icon-list-bullet", t("Regiments Overview"))
    }),
    ...units,
    field(
      "upkeep",
      t("Upkeep"),
      `${rn(Military.getUpkeep(stateId) * 100)}%`,
      `<input type="number" min="0" max="100" step="1" value="${state.upkeep === undefined ? "" : rn(state.upkeep * 100)}" placeholder="${computed}" />%`,
      sentences(EconomyTerms.upkeep(), t("Leave empty to use the calculated value")),
      { note: state.upkeep === undefined ? "" : t("calculated: {{value}}%", { value: computed }) }
    ),
    field(
      "alert",
      t("War Alert"),
      String(rn(state.alert ?? 0, 2)),
      `<input type="number" min="0" step=".01" value="${rn(state.alert ?? 0, 2)}" />`,
      t("Modifier to military forces number, depends on political situation")
    )
  ]);
}

/** A folding section: a band with its title, a summary shown while folded, and its buttons */
const section = (id: string, title: string, summary: string, buttons: string, rows: string[]) =>
  `<tbody data-section="${id}" class="${openSections.has(id) ? "" : "closed"}"><tr class="band"><td colspan="3">${title}<span class="summary">${summary}</span><span>${buttons}</span></td></tr>${rows.join("")}</tbody>`;

type RowOptions = { note?: string; button?: string; tip?: string; total?: boolean; action?: string };

/** Label, the value with its note before it, and an action button at the row's end */
const row = (name: string, value: string, { note = "", button = "", tip = "", total, action }: RowOptions = {}) =>
  `<tr${total ? ` class="total"` : ""}${action ? ` data-action="${action}"` : ""}${tip ? ` data-tip="${tip}"` : ""}><td>${name}</td>${cells(value, note, button)}</tr>`;

/** A row whose value turns into its control when clicked */
const field = (key: string, name: string, value: string, control: string, tip: string, options: RowOptions = {}) =>
  `<tr class="editable" data-field="${key}" data-tip="${sentences(tip, t("Click to edit"))}"><td>${name}</td>${cells(
    `<span class="read">${value}</span><span class="edit">${control}</span>`,
    options.note ?? "",
    options.button ?? ""
  )}</tr>`;

const cells = (value: string, note: string, button: string) =>
  `<td>${note ? `<span class="note">${note}</span>` : ""}${value}</td><td class="act">${button}</td>`;

const actionButton = (action: string, icon: string, tip: string) =>
  `<button type="button" data-action="${action}" class="${icon}" data-tip="${tip}"></button>`;

function formSelect(current: string): string {
  const forms = Object.entries(STATE_FORMS)
    .map(
      ([form, names]) =>
        `<optgroup label="${form}">${names.map(name => `<option ${name === current ? "selected" : ""}>${name}</option>`).join("")}</optgroup>`
    )
    .join("");
  const listed = !current || Object.values(STATE_FORMS).some(names => (names as readonly string[]).includes(current));
  const own = listed ? "" : `<option selected>${escapeHtml(current)}</option>`;
  return `<select><option value="">${t("blank")}</option>${own}${forms}<option value="${CUSTOM_FORM}">${t("Custom")}…</option></select>`;
}

function onClick(event: MouseEvent): void {
  const target = event.target as HTMLElement;
  const actor = target.closest<HTMLElement>("[data-action]");
  if (actor?.dataset.action === "state") return void open(+actor.dataset.id!);
  if (actor) return void onAction(actor.dataset.action!);

  const band = target.closest(".band");
  if (band) {
    const body = band.parentElement as HTMLElement;
    body.classList.toggle("closed");
    const id = body.dataset.section!;
    if (body.classList.contains("closed")) openSections.delete(id);
    else openSections.add(id);
    return;
  }

  const editable = target.closest<HTMLElement>(".editable");
  if (!editable || editable.classList.contains("editing") || target.closest("fill-box, .pointer, button")) return;
  editable.classList.add("editing");
  editable.querySelector<HTMLElement>(".edit input, .edit select")?.focus();
}

function onAction(action: string): void {
  if (action === "speakFullName")
    speak(findEl<HTMLInputElement>("stateEditorFullName")?.value || getState().fullName || "");
  else if (action === "regenerateFullName") regenerateFullName();
  else if (action === "rename") editName();
  else if (action === "capital") void Controllers.BurgEditor.open(getState().capital);
  else if (action === "capitalZoom") zoomToCapital();
  else if (action === "burgs") Controllers.BurgsOverview.open({ stateId });
  else if (action === "population") changePopulation(stateId);
  else if (action === "provinces") void Controllers.ProvincesEditor.open();
  else if (action === "economy") Controllers.EconomyOverview.open("state", stateId);
  else if (action === "budget") void Controllers.StateBudgetEditor.open(stateId, refreshAll);
  else if (action === "stability") Controllers.StabilityOverview.open(stateId);
  else if (action === "regiments") void Controllers.RegimentsOverview.open(stateId);
  else if (action === "diplomacy") void Controllers.DiplomacyOverview.open(stateId);
  else if (action === "cultures") void Controllers.CulturesEditor.open();
  else if (action === "religions") void Controllers.ReligionsEditor.open();
}

function onFieldChange(event: Event): void {
  const control = event.target as HTMLInputElement | HTMLSelectElement;
  const key = control.closest<HTMLElement>("[data-field]")?.dataset.field ?? control.dataset.field;
  if (key === "fullName") changeFullName(control.value);
  else if (key === "form") changeForm(control.value);
  else if (key === "type") changeType(control.value);
  else if (key === "expansionism") changeExpansionism((control as HTMLInputElement).valueAsNumber);
  else if (key === "tags") changeTags(control.value);
  else if (key === "culture") changeCulture(+control.value);
  else if (key === "upkeep") changeUpkeep(control.value);
  else if (key === "alert") changeAlert((control as HTMLInputElement).valueAsNumber);
}

/** Enter keeps the value, Escape drops it; both turn the field back into text. Escape is the field's, not the dialog's */
function onKeydown(event: KeyboardEvent): void {
  if (!(event.target as HTMLElement).closest(".editing")) return;
  if (event.key === "Escape") event.preventDefault();
  else if (event.key === "Enter") (event.target as HTMLElement).blur();
}

function onKeyup(event: KeyboardEvent): void {
  if (event.key !== "Escape" || !(event.target as HTMLElement).closest(".editing")) return;
  event.stopPropagation(); // hotkeys close all dialogs on Escape
  refresh();
}

function onFocusout(event: FocusEvent): void {
  const editing = (event.target as HTMLElement).closest(".editing");
  if (editing && !editing.contains(event.relatedTarget as Node | null)) editing.classList.remove("editing");
}

/** This editor and the States Overview, after a change */
function refreshAll(): void {
  if (findEl(dialogId)) refresh();
  if (findEl("statesOverview")) void Controllers.StatesOverview.refresh();
}

function editName(): void {
  void Controllers.NameEditor.openPlace("state", stateId, {
    owner: dialogId,
    onApply: () => {
      Layers.draw("labels");
      refreshAll();
    }
  });
}

/** A new form or full name puts the label back to the state's own name */
function onFullNameChange(): void {
  const state = getState();
  if (state.label?.text) delete state.label.text;
  Layers.draw("labels");
  refreshAll();
}

function changeForm(form: string): void {
  if (form === CUSTOM_FORM) return void addCustomForm();
  States.setForm(stateId, form);
  onFullNameChange();
}

function addCustomForm(): void {
  refresh(); // the list shows the current form again until a new one is given
  const id = stateId;
  Dialog.prompt(t("Enter custom form name"), { default: "" }, form => {
    if (!form.trim() || id !== stateId) return; // the editor was closed or shows another state by now
    States.setForm(stateId, form);
    onFullNameChange();
  });
}

function changeFullName(value: string): void {
  const fullName = value.trim();
  if (!fullName || fullName === getState().fullName) return void refresh();
  States.setFullName(stateId, fullName);
  onFullNameChange();
}

/** Switch between "Duchy of Orwin" and "Orwinian Duchy" */
function regenerateFullName(): void {
  const { name, formName, fullName } = getState();
  const variants = formName ? [`${formName} of ${name}`, `${getAdjective(name)} ${formName}`] : [name];
  States.setFullName(stateId, variants.find(variant => variant !== fullName) ?? variants[0]);
  onFullNameChange();
}

function changeColor(this: FillBoxElement): void {
  void Controllers.ColorPicker.open(this.fill || "#ffffff", fill => {
    this.fill = fill;
    getState().color = fill; // hatched fills are kept, which recolor rejects
    Layers.draw("states", "military");
    if (findEl("statesOverview")) void Controllers.StatesOverview.refresh();
  });
}

function zoomToCapital(): void {
  const { x, y } = pack.burgs[getState().capital];
  zoomTo(x, y, 8, 2000);
}

function changeCulture(culture: number): void {
  const { base } = pack.cultures[getState().culture];
  States.setCulture(stateId, culture);
  offerNamesIn([{ type: "state", id: stateId }], base, () => {
    Layers.draw("labels");
    refreshAll();
  });
  refreshAll();
}

function changeType(type: string): void {
  States.setType(stateId, type);
  refreshAll();
}

function changeExpansionism(expansionism: number): void {
  if (expansionism >= 0 && expansionism <= 99) States.setExpansionism(stateId, expansionism);
  refreshAll();
}

/** A percent fixes the upkeep; empty computes it again */
function changeUpkeep(value: string): void {
  const percent = Number(value);
  if (!value.trim()) Military.setUpkeep(stateId, null);
  else if (percent >= 0) Military.setUpkeep(stateId, Math.min(100, percent) / 100);
  refreshAll();
}

/** Every regiment's troops scale with the alert */
function changeAlert(alert: number): void {
  if (alert >= 0) Military.setAlert(stateId, alert);
  for (const regiment of getState().military ?? []) drawRegiment(regiment, stateId);
  refreshAll();
}

function changeTags(value: string): void {
  Tags.set(getState(), value);
  refreshAll();
}

/** Change the people of all the state's cells, rural and urban, in a window of its own */
function changePopulation(id: number): void {
  const state = pack.states[id];
  if (!state.cells) {
    toast(t("No cells, cannot change population"), "error");
    return;
  }

  const rural = rn((state.rural || 0) * options.map.units.population.scale);
  const urban = rn(
    (state.urban || 0) * options.map.units.population.scale * options.map.units.population.urbanization.rate
  );
  const total = rural + urban;
  const format = (n: number) => Number(n).toLocaleString();

  Dialog.message({
    message: /* html */ `<div>
    <i>${t("Change population of all cells assigned to the state")}</i>
    <div style="margin: 0.5em 0">
      ${t("Rural")}: <input type="number" min="0" step="1" id="ruralPop" value=${rural} style="width:6em" />
      ${t("Urban")}: <input type="number" min="0" step="1" id="urbanPop" value=${urban} style="width:6em" />
    </div>
    <div>${t("Total population")}: ${format(total)} ⇒ <span id="totalPop">${format(total)}</span>
      (<span id="totalPopPerc">100</span>%)
    </div>
  </div>`,
    title: t("Change state population"),
    width: "24em",
    buttons: [
      {
        label: t("Apply"),
        onClick: () => {
          applyPopulationChange();
        }
      },
      { label: t("Cancel") }
    ]
  });

  const ruralPop = ensureEl<HTMLInputElement>("ruralPop");
  const urbanPop = ensureEl<HTMLInputElement>("urbanPop");
  const totalPop = ensureEl("totalPop");
  const totalPopPerc = ensureEl("totalPopPerc");

  const update = () => {
    const totalNew = ruralPop.valueAsNumber + urbanPop.valueAsNumber;
    if (Number.isNaN(totalNew)) return;
    totalPop.innerHTML = format(totalNew);
    totalPopPerc.innerHTML = String(rn((totalNew / total) * 100));
  };

  ruralPop.oninput = () => update();
  urbanPop.oninput = () => update();

  function applyPopulationChange() {
    try {
      States.setPopulation(id, +ruralPop.value || 0, +urbanPop.value || 0);
    } catch (error) {
      toast(errorText(error), "error");
      return;
    }
    Layers.draw("population");
    refreshAll();
  }
}

function editLabel(): void {
  const id = stateId;
  Dialog.close(dialogId);
  Controllers.LabelsEditor.open("state", id);
}

function editEmblem(): void {
  void Controllers.EmblemsEditor.open("state", `stateCOA${stateId}`, getState());
}

const getStatePath = () => select(Layers.get("states").find()).select<SVGPathElement>(`#state${stateId}`);

function locate(): void {
  highlightElement(getStatePath().node(), 4);
}

const isFocused = () => select("#deftemp").select(`#fog #focusState${stateId}`).size() > 0;

function toggleFocus(): void {
  const id = `focusState${stateId}`;
  if (isFocused()) unfog(id);
  else fog(id, getStatePath().attr("d"));
  ensureEl("stateEditorFocus").classList.toggle("pressed", isFocused());
  if (findEl("statesOverview")) void Controllers.StatesOverview.refresh();
}

function toggleLock(): void {
  States.setLocked(stateId, !getState().lock);
  refreshAll();
}

/** Ask, then remove the state with its emblems, focus and highlight */
function remove(id: number): void {
  if (options.app.mode) return;
  Dialog.confirm({
    title: t("Remove"),
    message: `${t("Are you sure you want to remove the state?")}<br>${t("This action cannot be reverted")}`,
    confirm: t("Remove"),
    onConfirm: () => {
      unfog(`focusState${id}`);
      removeEmblem("state", id);
      for (const province of pack.states[id].provinces || []) removeEmblem("province", province);
      States.remove(id);
      closeEntityDialogs();
      if (stateId === id) Dialog.close(dialogId);
      select(Layers.get("debug").find()).selectAll(".highlight").remove();
      Layers.draw("burgIcons", "labels", "military", "borders", "provinces", "states");
      refreshEditors(); // the States Overview, the history and relations, which changed too
    }
  });
}

function close(): void {
  window.removeEventListener("resize", fitHeight);
  Controllers.ColorPicker.close();
  stateId = 0;
  Dialog.destroy(dialogId);
}

export const StateEditor = { open, remove };
