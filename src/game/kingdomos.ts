import { Accounts } from "@/model/economy/accounts";
import { Markets } from "@/model/economy/markets-generator";
import { Production } from "@/model/economy/production-generator";
import { Routes } from "@/model/economy/routes-generator";
import { Pack } from "@/model/graph/pack-generator";
import { Burgs } from "@/model/political/burgs-generator";
import { Military } from "@/model/political/military-generator";
import { Stability } from "@/model/political/stability";
import { States, type State } from "@/model/political/states-generator";
import { Cultures } from "@/model/society/cultures-generator";
import { Development } from "@/model/society/development-generator";
import { Religions } from "@/model/society/religions-generator";
import { Events } from "@/model/story/events";
import { Layers } from "@/renderers/layers";
import { Load } from "@/services/io/load";
import { Save } from "@/services/io/save";
import { advanceClock, canPay, creditTurn, frontier, nation, newCampaign, pay, price, random, type Campaign, type Card } from "./rules";
import "./kingdomos.css";

type SaveFile = { format: "kingdomos-campaign"; world: string; campaign: Campaign };
type Action = { card: Card; label: string; detail: string; run: () => void };
let campaign: Campaign | null = null;
let pending: SaveFile | null = null;
let pendingTimer: ReturnType<typeof setTimeout> | undefined;
let selectedCell = -1;
let panel: HTMLElement;
let status = "";
let busy = false;
let targetState = 0;
let brush = 8;
let society = 0;
let unit = "levies";
let sourceBurg = 0;
let mapReady = false;
let collapsed = false;
const nfmt = (n: number) => Math.round(n).toLocaleString();
const pct = (n: number | null | undefined) => n == null ? "—" : Math.round(n * 100) + "%";
const living = () => pack.states.filter(s => s.i && !s.removed);
const current = () => campaign && pack.states[campaign.active]?.i && !pack.states[campaign.active].removed ? pack.states[campaign.active] : null;
const requireGame = () => { if (!campaign) throw new Error("Start a campaign first"); return campaign; };
const requireState = () => { const s = current(); if (!s) throw new Error("Select a nation first"); return s; };
const cell = () => { if (selectedCell < 0 || pack.cells.h[selectedCell] < 20) throw new Error("Click a land cell on the map first"); return selectedCell; };
const owned = (s: State) => { const i = cell(); if (pack.cells.state[i] !== s.i) throw new Error("Choose a cell inside your nation"); return i; };
const burgAt = (s: State) => { const i = owned(s); const b = pack.cells.burg[i]; if (!b) throw new Error("Select one of your burgs"); return b; };
function record(message: string, ids: number[] = []): void {
  const c = requireGame();
  c.log.unshift("Year " + c.year + " — " + message);
  c.log = c.log.slice(0, 300);
  Events.add({ type: "custom", name: message, start: String(c.year), end: String(c.year), states: ids });
}
function redraw(): void {
  Pack.markChanged();
  Layers.draw("states", "borders", "provinces", "burgIcons", "labels", "emblems", "cultures", "religions", "military", "routes", "goods", "markets", "trade", "population");
}
function refreshEconomy(): void {
  Pack.markChanged();
  Production.regenerate();
  Pack.markChanged();
}
function safe(fn: () => void): void {
  if (busy || !mapReady || options.map.viewOnly || options.app.mode) return;
  try { status = ""; fn(); } catch (e) { status = e instanceof Error ? e.message : String(e); }
  render();
}
function spend(card: Card, fn: (s: State) => void): void {
  const c = requireGame(), s = requireState();
  if (!canPay(c, s.i, card)) throw new Error("Not enough actions or treasury");
  fn(s);
  pay(c, s.i, card);
  redraw();
}
function start(reset: boolean): void {
  if (reset) {
    if (!window.confirm("Remove all states, burgs, routes, markets and recorded events from the current map? Export a backup first. Terrain, deposits, cultures, religions and rural population remain.")) return;
    for (const state of living()) States.remove(state.i);
    for (const market of [...pack.markets]) Markets.removeMarket(market.i);
    for (const b of pack.burgs) if (b?.i && !b.removed) Burgs.remove(b.i);
    if (pack.routes.length) Routes.remove(...pack.routes.map(r => r.i));
    pack.events = []; Events.reload();
    States.collectStatistics();
    for (const i of pack.cells.i) if (pack.cells.h[i] >= 20) Development.setCells(3, [i]);
    options.map.lore.calendar.year = 0;
  }
  campaign = newCampaign(options.map.lore.calendar.year, options.map.seed);
  for (const s of living()) nation(campaign, s.i);
  campaign.active = living()[0]?.i ?? 0;
  selectedCell = -1;
  refreshEconomy();
  Layers.show("states", "borders", "burgIcons", "labels");
  redraw();
  status = reset ? "Frontier ready. Click a land cell and found a nation." : "Campaign ready. Click cells to target actions.";
}
function found(): void {
  const c = requireGame(), i = cell();
  if (pack.cells.state[i]) throw new Error("Found nations on neutral land");
  if (!window.confirm("Director action: establish a new nation at this cell with its own starting treasury?")) return;
  const [x, y] = pack.cells.p[i];
  if (!pack.cells.culture[i]) {
    const culture = Cultures.add(x, y); Cultures.setCells(culture, [i]);
  }
  const id = States.add(x, y);
  c.active = id; nation(c, id);
  const s = pack.states[id];
  if (!Markets.ofBurg(pack.burgs[s.capital])) { Markets.addMarket(s.capital); Markets.expand(); }
  record(s.name + " was founded", [id]); redraw();
}
function claim(s: State, i: number, limit: number): number[] {
  if (pack.cells.state[i] || !pack.cells.c[i].some(j => pack.cells.state[j] === s.i)) throw new Error("Start the brush on neutral land adjacent to your border");
  const cells = frontier(i, limit, j => pack.cells.c[j], j => pack.cells.h[j] >= 20 && pack.cells.state[j] === 0);
  States.setCells(s.i, cells);
  return cells;
}
function recruit(s: State): void {
  const id = burgAt(s);
  const b = pack.burgs[id], definition = options.map.military.units.find(u => u.name === unit);
  if (!definition || definition.type === "naval") throw new Error("Select a land unit");
  const scale = options.map.units.population.scale;
  const people = ((s.rural || 0) + (s.urban || 0) * options.map.units.population.urbanization.rate) * scale;
  const serving = (s.military ?? []).reduce((sum, r) => sum + Object.entries(r.u).reduce((v, [name, p]) => v + Military.getTroops(p) * (options.map.military.units.find(u => u.name === name)?.crew || 1), 0), 0);
  const count = Math.min(100, Math.floor((people * 0.025 - serving) / Math.max(1, definition.crew)));
  if (count < 1) throw new Error("No available military manpower");
  const goods = definition.goods ?? [];
  const consumption = Accounts.getConsumption(s.i);
  if (goods.length && !goods.some(g => (consumption[g] || 0) > 0)) throw new Error("No equipment goods consumed in last economy run; secure supplies and advance a turn");
  const share = Military.getEquipped(s.i, { [unit]: count / scale })[unit] ?? 0;
  const equipped = Math.floor(count * share);
  if (equipped < 1) throw new Error("Equipment shortage");
  const regiment = Military.add(s.i, b.x, b.y);
  Military.setUnits(s.i, regiment, { [unit]: equipped });
  record(s.name + " recruited " + equipped + " " + unit, [s.i]);
}
function losses(s: State, fraction: number): void {
  for (const r of s.military ?? []) {
    if (r.n) continue;
    Military.setUnits(s.i, r.i, Object.fromEntries(Object.entries(r.u).map(([name, points]) => [name, Math.max(0, Math.floor(Military.getTroops(points) * (1 - fraction)))])));
  }
}
function attack(s: State): void {
  const c = requireGame(), i = cell(), enemy = pack.states[pack.cells.state[i]];
  if (!enemy?.i || enemy.i === s.i || s.diplomacy?.[enemy.i] !== "Enemy") throw new Error("Select enemy territory; declare war first");
  if (!pack.cells.c[i].some(j => pack.cells.state[j] === s.i)) throw new Error("Attack across your border");
  if (enemy.center === i) throw new Error("Capital capture is not implemented in this prototype");
  const a = (s.military ?? []).filter(r => !r.n).reduce((sum, r) => sum + Military.getRegimentPower(r), 0);
  const d = (enemy.military ?? []).filter(r => !r.n).reduce((sum, r) => sum + Military.getRegimentPower(r), 0);
  if (a <= 0) throw new Error("Recruit a land force first");
  const chance = a / (a + d * 1.2 + 0.01);
  const won = random(c) < chance;
  losses(s, won ? 0.08 : 0.25); losses(enemy, won ? 0.25 : 0.08);
  if (won) {
    const captured = frontier(i, Math.min(brush, 6), j => pack.cells.c[j], j => pack.cells.state[j] === enemy.i && j !== enemy.center && pack.cells.h[j] >= 20);
    States.setCells(s.i, captured);
    record(s.name + " captured " + captured.length + " cells from " + enemy.name, [s.i, enemy.i]);
  } else record(s.name + " lost a frontier battle against " + enemy.name, [s.i, enemy.i]);
}
function relation(s: State, value: string): void {
  const other = pack.states[targetState];
  if (!other?.i || other.removed || other.i === s.i) throw new Error("Choose another nation");
  if (s.diplomacy?.[other.i] === value) throw new Error("That relationship already exists");
  States.setRelation(s.i, other.i, value);
  record(s.name + " and " + other.name + ": " + value, [s.i, other.i]);
}
function eventForTurn(c: Campaign): void {
  const nations = living();
  if (!nations.length) { c.crisis = null; return; }
  const s = nations[Math.floor(random(c) * nations.length)];
  const towns = pack.burgs.filter(b => b?.i && !b.removed && b.state === s.i);
  const b = towns[Math.floor(random(c) * towns.length)];
  const roll = random(c);
  const stability = Stability.get(s.i)?.stability ?? 0.5;
  c.crisis = { kind: roll < (1 - stability) * 0.6 && towns.some(t => !t.capital) ? "unrest" : roll < 0.65 ? "harvest" : "trade", state: s.i, burg: b?.i ?? 0 };
  if (c.crisis.kind === "unrest") c.crisis.burg = towns.find(t => !t.capital)?.i ?? 0;
}
function resolveEvent(protect: boolean): void {
  const c = requireGame(), event = c.crisis;
  if (!event) return;
  const s = pack.states[event.state], b = pack.burgs[event.burg], n = nation(c, event.state);
  if (!s?.i || s.removed) { c.crisis = null; return; }
  if (protect && n.gold < 75) throw new Error("Target nation cannot afford the 75 G response");
  if (protect) n.gold -= 75;
  let msg = "";
  if (event.kind === "trade") {
    n.gold += protect ? 175 : 45; msg = s.name + " benefited from a trade boom";
  } else if (event.kind === "harvest") {
    if (!protect) {
      for (const i of pack.cells.i) if (pack.cells.state[i] === s.i) pack.cells.pop[i] *= 0.97;
      States.collectStatistics();
    }
    msg = s.name + (protect ? " funded famine relief" : " lost rural population to famine");
  } else {
    if (!protect && b?.i && !b.removed && !b.capital && b.state === s.i) {
      const [x, y] = pack.cells.p[b.cell];
      const rebel = States.add(x, y); nation(c, rebel);
      msg = (b.name || "A burg") + " declared independence from " + s.name;
      record(msg, [s.i, rebel]); c.crisis = null; redraw(); return;
    }
    msg = s.name + " resolved a provincial dispute";
  }
  record(msg, [s.i]); c.crisis = null; redraw();
}
function advance(): void {
  const c = requireGame();
  if (c.crisis) throw new Error("Resolve the historical event first");
  // One small, deterministic frontier action for AI countries not directed this turn.
  const all = living();
  for (const s of all) {
    const n = nation(c, s.i);
    if (s.i === c.active || n.ap < 3 || !canPay(c, s.i, "expand")) continue;
    const candidates = Array.from(pack.cells.i).filter(i => pack.cells.h[i] >= 20 && !pack.cells.state[i] && pack.cells.c[i].some(j => pack.cells.state[j] === s.i));
    if (!candidates.length || random(c) > 0.45) continue;
    candidates.sort((a, b) => Number(Boolean(pack.cells.good[b])) - Number(Boolean(pack.cells.good[a])) || pack.cells.s[b] - pack.cells.s[a]);
    const taken = claim(s, candidates[0], 3);
    pay(c, s.i, "expand");
    record(s.name + " claimed " + taken.length + " frontier cells", [s.i]);
  }
  refreshEconomy();
  for (const s of living()) {
    creditTurn(c, s.i, s.economy.treasury);
    const growth = Math.max(-0.02, Math.min(0.025, ((Accounts.ofState(s.i)?.prosperity ?? 0.4) - 0.35) * 0.05));
    for (const i of pack.cells.i) if (pack.cells.state[i] === s.i) pack.cells.pop[i] *= 1 + growth;
    for (const b of pack.burgs) if (b?.i && !b.removed && b.state === s.i) b.population = (b.population || 0) * (1 + growth);
  }
  States.collectStatistics();
  advanceClock(c); options.map.lore.calendar.year = c.year;
  eventForTurn(c); redraw(); status = "Economy settled. Income credited once; actions refreshed.";
}
function actions(): Action[] {
  return [
    { card: "expand", label: "Paint frontier", detail: "Claim " + brush + " connected neutral cells from the selected border cell.", run: () => spend("expand", s => { const cells = claim(s, cell(), brush); record(s.name + " expanded by " + cells.length + " cells", [s.i]); }) },
    { card: "settle", label: "Found burg", detail: "Create a settlement on selected owned land.", run: () => spend("settle", s => { const i = owned(s); const [x,y] = pack.cells.p[i]; const b = Burgs.add(x,y); record(s.name + " founded " + pack.burgs[b].name, [s.i]); }) },
    { card: "market", label: "Establish market", detail: "Select a burg; redraw market catchments.", run: () => spend("market", s => { if (!Markets.addMarket(burgAt(s))) throw new Error("This burg already has a market"); Markets.expand(); record(s.name + " opened a market", [s.i]); }) },
    { card: "road", label: "Connect burgs", detail: "Pin a source burg, select a second owned burg.", run: () => spend("road", s => { const destination = burgAt(s); if (!sourceBurg || sourceBurg === destination || pack.burgs[sourceBurg]?.state !== s.i || pack.burgs[sourceBurg]?.removed) throw new Error("Pin a different owned source burg"); Routes.add(sourceBurg, destination, "roads"); record(s.name + " built a trade road", [s.i]); sourceBurg = 0; }) },
    { card: "develop", label: "Develop region", detail: "Raise local technological development by 3.", run: () => spend("develop", s => { const i = owned(s); const region = frontier(i, brush, j => pack.cells.c[j], j => pack.cells.state[j] === s.i); for (const j of region) Development.setCells(Math.min(100, Development.ofCell(j) + 3), [j]); record(s.name + " invested in regional development", [s.i]); }) },
    { card: "recruit", label: "Recruit regiment", detail: "Uses manpower, native equipment consumption and upkeep.", run: () => spend("recruit", recruit) },
    { card: "culture", label: "Paint culture", detail: "Use chosen culture ID, or 0 to found one at the selected cell.", run: () => spend("culture", s => { const i = owned(s); const [x,y] = pack.cells.p[i]; const id = society || Cultures.add(x,y); Cultures.setCells(id, frontier(i, brush, j => pack.cells.c[j], j => pack.cells.state[j] === s.i)); record(s.name + " reshaped a culture", [s.i]); }) },
    { card: "faith", label: "Paint religion", detail: "Use chosen religion ID, or 0 to found one.", run: () => spend("faith", s => { const i = owned(s); const [x,y] = pack.cells.p[i]; const id = society || Religions.add(x,y); Religions.setCells(id, frontier(i, brush, j => pack.cells.c[j], j => pack.cells.state[j] === s.i)); record(s.name + " reshaped religious influence", [s.i]); }) },
    { card: "attack", label: "Attack & paint", detail: "Fight across enemy border; victory transfers up to six cells. Losses persist.", run: () => spend("attack", attack) }
  ];
}
function saveCampaign(): void {
  const data: SaveFile = { format: "kingdomos-campaign", world: Save.prepareMapData(), campaign: requireGame() };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
  const a = document.createElement("a"); a.href = url; a.download = "KingdomOS-turn-" + data.campaign.turn + ".kingdom.json"; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function validSave(value: unknown): value is SaveFile {
  if (!value || typeof value !== "object") return false;
  const v = value as SaveFile, c = v.campaign;
  return v.format === "kingdomos-campaign" && typeof v.world === "string" && v.world.includes("\r\n") && c?.version === 1 &&
    Number.isInteger(c.turn) && c.turn >= 1 && Number.isInteger(c.year) && Number.isInteger(c.rng) && Number.isInteger(c.active) &&
    Array.isArray(c.hand) && Array.isArray(c.log) && !!c.nations && typeof c.nations === "object" &&
    Object.values(c.nations).every(n => Number.isFinite(n.gold) && Number.isInteger(n.ap) && n.ap >= 0 && n.ap <= 3 && Number.isFinite(n.income));
}
function loadCampaign(): void {
  const input = document.createElement("input"); input.type = "file"; input.accept = ".json";
  input.onchange = async () => {
    const file = input.files?.[0]; if (!file) return;
    try {
      const v: unknown = JSON.parse(await file.text());
      if (!validSave(v)) throw new Error("Invalid campaign file");
      pending = v; busy = true; status = "Loading native map…"; render();
      pendingTimer = setTimeout(() => { pending = null; busy = false; status = "Map load was not confirmed. Use native map import or try again."; render(); }, 30000);
      Load.uploadMap(new Blob([v.world]));
    } catch (error) { pending = null; busy = false; status = String(error); render(); }
  };
  input.click();
}
function elem<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", cls = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e;
}
function button(parent: HTMLElement, title: string, fn: () => void, disabled = false, detail = ""): HTMLButtonElement {
  const b = elem("button", title); b.type = "button"; b.disabled = disabled || busy; b.title = detail; b.onclick = () => safe(fn); parent.append(b); return b;
}
function select(parent: HTMLElement, caption: string, entries: [number | string, string][], value: number | string, fn: (v: string) => void): void {
  const label = elem("label", caption), s = elem("select");
  for (const [id, name] of entries) { const o = elem("option", name); o.value = String(id); s.append(o); }
  s.value = String(value); s.onchange = () => { fn(s.value); render(); }; label.append(s); parent.append(label);
}
function section(parent: HTMLElement, title: string): HTMLElement { const e = elem("section"); e.append(elem("h3", title)); parent.append(e); return e; }
function render(): void {
  if (!panel) return;
  panel.replaceChildren();
  const header = elem("header"); header.append(elem("strong", "KINGDOMOS"), elem("small", "DRAW • TRADE • CONQUER"));
  button(header, collapsed ? "Open" : "Minimize", () => { collapsed = !collapsed; }); panel.append(header);
  if (collapsed) return;
  if (status) panel.append(elem("p", status, "ko-status"));
  if (!campaign) {
    panel.append(elem("p", "Generate or import a map with Azgaar's native controls, then start history."));
    button(panel, "Play existing world", () => start(false));
    button(panel, "Reset to frontier", () => start(true));
    button(panel, "Load campaign", loadCampaign);
    return;
  }
  const c = campaign, s = current();
  const top = section(panel, "Year " + c.year + " · Turn " + c.turn);
  button(top, "Advance turn", advance, !!c.crisis);
  button(top, "Save campaign", saveCampaign); button(top, "Load", loadCampaign);
  button(top, "End campaign", () => { if (window.confirm("Leave campaign? Unsaved campaign progress will be lost.")) { campaign = null; selectedCell = -1; drawSelection(); } });
  select(top, "Direct nation", [[0,"Select nation"], ...living().map(st => [st.i, st.name] as [number,string])], c.active, v => { c.active = Number(v); targetState = 0; sourceBurg = 0; });
  button(top, "Found nation (director)", found);
  if (selectedCell >= 0) {
    const i = selectedCell, good = options.map.goods.find(g => g.i === pack.cells.good[i]), b = pack.burgs[pack.cells.burg[i]];
    top.append(elem("p", "Cell " + i + " · " + (pack.states[pack.cells.state[i]]?.name || "Neutral") + " · " + (b?.name || "No burg") + " · " + (good?.name || "No deposit") + " · Dev " + Development.ofCell(i), "ko-status"));
  } else top.append(elem("small", "Click the map to target a cell. Pan and zoom normally."));
  const modes = section(panel, "Map layers");
  for (const [id, label] of [["states","Political"],["goods","Goods"],["markets","Markets"],["routes","Routes"],["trade","Trade"],["cultures","Cultures"],["religions","Faith"],["military","Armies"]] as const) {
    const b = button(modes, label, () => Layers.toggle(id)); if (Layers.isOn(id)) b.classList.add("ko-active");
  }
  if (c.crisis) {
    const ev = c.crisis, name = pack.states[ev.state]?.name || "Unknown";
    const e = section(panel, ev.kind === "harvest" ? "Historical event · Failed harvest" : ev.kind === "trade" ? "Historical event · Trade boom" : "Historical event · Secession");
    e.append(elem("p", name + (ev.kind === "unrest" ? ": " + (pack.burgs[ev.burg]?.name || "a burg") + " demands independence." : ev.kind === "harvest" ? " faces food shortages." : " has a new commercial opportunity.")));
    button(e, ev.kind === "trade" ? "Invest 75 G (return 175)" : "Intervene (75 G)", () => resolveEvent(true), nation(c,ev.state).gold < 75);
    button(e, "Let history unfold", () => resolveEvent(false));
  }
  if (s) {
    const n = nation(c, s.i), a = Accounts.ofState(s.i);
    const stats = section(panel, s.name);
    stats.append(elem("p", nfmt(n.gold) + " G   •   " + n.ap + "/3 AP   •   " + (n.income >= 0 ? "+" : "") + n.income + " last turn", "ko-big"));
    stats.append(elem("small", "People " + nfmt(a?.people || 0) + " · Prosperity " + pct(a?.prosperity) + " · Stability " + pct(Stability.get(s.i)?.stability) + " · Army upkeep " + pct(Military.getUpkeep(s.i))));
    const eco = section(panel, "Economic intelligence · last run");
    const trade = Accounts.getTrade(s.i), output = Accounts.getOutput(s.i), consumed = Accounts.getConsumption(s.i);
    const rows = options.map.goods.filter(g => (output[g.i] || trade.importedUnits[g.i] || trade.exportedUnits[g.i] || consumed[g.i])).sort((a,b) => (trade.imported[b.i] || 0) - (trade.imported[a.i] || 0) || (output[b.i] || 0) - (output[a.i] || 0));
    const details = elem("details"); details.open = false; details.append(elem("summary", "Goods (" + rows.length + ") · production / imports / exports / consumption"));
    const table = elem("table"); const hr = elem("tr"); for (const text of ["Good","Made*","In","Out","Used"]) hr.append(elem("th",text)); table.append(hr);
    for (const g of rows) { const tr = elem("tr"); for (const text of [g.name, nfmt((output[g.i] || 0) / (g.value || 1)), nfmt(trade.importedUnits[g.i] || 0), nfmt(trade.exportedUnits[g.i] || 0), nfmt(consumed[g.i] || 0)]) tr.append(elem("td",text)); table.append(tr); }
    details.append(table,elem("small","*Output value at base price converted to approximate units. All figures are native representative-day results.")); eco.append(details);
    eco.append(elem("p", "Exports " + nfmt(trade.exports) + " · Imports " + nfmt(trade.imports) + " · Net state day " + nfmt(s.economy.treasury)));
    button(eco, "Raise sales tax +2%", () => { States.setTaxes(s.i, Math.min(1,s.economy.salesTax + .02), s.economy.pollTax); status = "Applies next economic run."; });
    button(eco, "Lower sales tax −2%", () => { States.setTaxes(s.i, Math.max(0,s.economy.salesTax - .02), s.economy.pollTax); status = "Applies next economic run."; });
    eco.append(elem("small", "Sales tax " + pct(s.economy.salesTax)));
    const controls = section(panel, "Action targets");
    select(controls, "Brush size", [[3,"3 cells"],[8,"8 cells"],[12,"12 cells"]], brush, v => { brush = Number(v); });
    select(controls, "Other nation", [[0,"Choose target"], ...living().filter(t => t.i !== s.i).map(t => [t.i,t.name] as [number,string])], targetState, v => { targetState = Number(v); });
    for (const [name, val] of [["Alliance","Ally"],["Declare war","Enemy"],["Peace","Neutral"]] as const) button(controls, name + " (" + price(c,"diplomacy") + " G)", () => spend("diplomacy", st => relation(st,val)), !canPay(c,s.i,"diplomacy"));
    button(controls, "Import embargo", () => spend("diplomacy", st => {
      if (!targetState || !pack.states[targetState] || pack.states[targetState].removed || targetState === st.i) throw new Error("Select another nation");
      States.setTariffs(st.i, [...st.economy.tariffs.filter(t => !(Array.isArray(t.states) && t.states.length === 1 && t.states[0] === targetState && t.goods === "all")), {states:[targetState],goods:"all",rate:"embargo"}]);
      record(st.name + " imposed an import embargo", [st.i,targetState]);
    }), !canPay(c,s.i,"diplomacy"));
    select(controls,"Land unit",options.map.military.units.filter(u => u.type !== "naval").map(u => [u.name,u.name]),unit,v=>{unit=v;});
    select(controls,"Culture / religion ID", [[0,"0 — found new"], ...Array.from(new Set([...pack.cultures.filter(x=>x.i&&!x.removed).map(x=>x.i),...pack.religions.filter(x=>x.i&&!x.removed).map(x=>x.i)])).map(i => [i,i+" · "+(pack.cultures[i]?.name||"—")+" / "+(pack.religions[i]?.name||"—")] as [number,string])],society,v=>{society=Number(v);});
    button(controls,"Pin source burg",()=>{sourceBurg=burgAt(s); status="Pinned "+pack.burgs[sourceBurg].name;});
    const cards = section(panel, "Actions · three discounted opportunities");
    for (const action of actions().sort((a,b)=>Number(c.hand.includes(b.card))-Number(c.hand.includes(a.card)))) {
      const b = button(cards, (c.hand.includes(action.card) ? "★ " : "") + action.label + " · " + price(c,action.card) + " G", action.run, !canPay(c,s.i,action.card), action.detail);
      if(c.hand.includes(action.card)) b.classList.add("ko-card");
    }
    const army = section(panel,"Regiments");
    for(const r of s.military ?? []) army.append(elem("small",r.name+" · "+nfmt(Military.getTroops(r.a))+" units"));
  }
  const history = section(panel,"World chronicle");
  for (const line of c.log.slice(0,12)) history.append(elem("small",line));
}
function drawSelection(): void {
  document.getElementById("ko-selection")?.remove();
  if (selectedCell < 0 || !campaign) return;
  const view = document.getElementById("viewbox"); if (!view) return;
  const poly = document.createElementNS("http://www.w3.org/2000/svg","polygon");
  poly.id = "ko-selection"; poly.setAttribute("points",Pack.getPolygon(selectedCell).map(p=>p.join(",")).join(" "));
  poly.setAttribute("fill","#ffcf4b"); poly.setAttribute("fill-opacity",".25"); poly.setAttribute("stroke","#ffcf4b"); poly.setAttribute("stroke-width","2"); poly.setAttribute("vector-effect","non-scaling-stroke"); poly.setAttribute("pointer-events","none"); view.append(poly);
}
function mount(): void {
  if (!panel) {
    panel = elem("aside","","ko-panel"); panel.id = "kingdomos-panel"; document.body.append(panel);
    panel.addEventListener("keydown",e=>e.stopPropagation());
    document.addEventListener("click", e => {
      if (!campaign || busy || options.app.mode || e.button !== 0) return;
      const map = document.getElementById("map"), view = document.querySelector<SVGGElement>("#viewbox");
      if (!map || !(e.target instanceof Node) || !map.contains(e.target) || !view) return;
      const matrix = view.getScreenCTM(); if (!matrix) return;
      const p = new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
      if (p.x < 0 || p.y < 0 || p.x > options.map.graph.width || p.y > options.map.graph.height) return;
      const id = Pack.findCell(p.x,p.y); if (id === undefined) return;
      e.stopImmediatePropagation(); selectedCell = id; drawSelection(); render();
    },true);
  }
  render();
}
window.addEventListener("map:generated", () => {
  // Keep native Azgaar available without an overlay; the hosted game is explicitly opt-in.
  if (new URLSearchParams(location.search).get("kingdomos") !== "1") return;
  mapReady = true; selectedCell = -1; targetState = 0; sourceBurg = 0;
  if (pending) {
    const loaded = pending; pending = null; clearTimeout(pendingTimer); busy = false;
    const header = loaded.world.split("\r\n")[0].split("|");
    if (header[3] === options.map.seed && header[4] === String(options.map.graph.width) && header[5] === String(options.map.graph.height)) {
      campaign = loaded.campaign; options.map.lore.calendar.year = campaign.year; status = "Campaign restored.";
    } else { campaign = null; status = "Loaded map does not match the campaign."; }
  } else { campaign = null; status = ""; }
  setTimeout(mount,0);
});
