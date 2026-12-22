export async function testEdits() {
  const { Burgs } = await import("./model/political/burgs-generator.ts");
  const { previewIntegration } = await import("./model/economy/integration.ts");
  const { BurgEconomyOverview } = await import("./controllers/economy/entities/burg-economy-overview.ts");
  const assert = (ok, msg) => {
    if (!ok) throw Error(msg);
  };
  const cells = pack.cells;
  const cell = cells.i.find(
    (i) =>
      cells.state[i] === 14 &&
      cells.market[i] === 9 &&
      !cells.burg[i] &&
      cells.h[i] >= 20 &&
      !cells.good[i] &&
      cells.routes[i],
  );
  const living = () => pack.burgs.filter((b) => b.i && !b.removed);
  const fields = (b) => [
    b.treasury,
    b.product,
    b.production,
    b.informalBalance,
    b.pollTaxPaid,
    b.population,
    b.workshops,
    b.informalPartner,
  ];
  const snapshot = () =>
    JSON.stringify([
      pack.deals,
      pack.markets,
      living().map(fields),
      pack.states.map((s) => s.economy),
      options.map.contracts,
      options.map.economyMonth,
    ]);
  const before = snapshot(),
    month = options.map.economyMonth,
    original = structuredClone(pack.markets);
  const towns = new Map(living().map((b) => [b.i, JSON.stringify(fields(b))]));
  let first, markets;
  for (let j = 0; j < 2; j++) {
    const id = Burgs.add(...cells.p[cell]);
    Burgs.setPopulation(id, 5000);
    const preview = previewIntegration(id);
    const proposal = JSON.stringify(preview.deals.map((d) => d.slice(1)));
    if (j === 0) first = proposal;
    else assert(proposal === first, "re-added town differs");
    if (j === 0) {
      BurgEconomyOverview.open(id);
      const integrate = document.querySelector("#burgEconomyOverviewIntegrate");
      assert(integrate && !integrate.disabled, "integration button disabled");
      integrate.click();
      const button = (text) =>
        [...document.querySelectorAll("dialog[open] footer button")].find((x) => x.textContent === text);
      button("Заново").click();
      button("Отмена").click();
      integrate.click();
      button("Применить").click();
    } else preview.apply();
    assert(pack.burgs[id].integrated, "integration failed");
    const integrated = snapshot();
    const links = new Set(pack.deals.filter((d) => d[0] === id).map((d) => d[1]));
    markets = [...links];
    assert(links.size > 1, "no cross-market trade");
    const local = new Set(pack.deals.filter((d) => links.has(d[1])).map((d) => d[0]));
    for (const [index, m] of pack.markets.entries()) {
      if (links.has(m.i)) local.add(m.centerBurgId);
      else assert(JSON.stringify(m) === JSON.stringify(original[index]), "unrelated market " + m.i);
    }
    for (const b of living())
      if (b.i !== id && !local.has(b.i)) assert(JSON.stringify(fields(b)) === towns.get(b.i), "unrelated city " + b.i);
    assert(options.map.economyMonth === month, "integration advanced month");
    Burgs.setPopulation(id, 7000);
    assert(snapshot() !== integrated && options.map.economyMonth === month, "population change failed");
    Burgs.setPopulation(id, 5000);
    assert(snapshot() === integrated, "population round trip");
    Burgs.setPopulation(id, 7000);
    Burgs.remove(id);
    assert(snapshot() === before, "removal " + j);
  }
  return { month, cell, markets };
}

export async function testYear(steps = 12) {
  const { Output } = await import("./model/economy/output.ts");
  const { Deals } = await import("./model/economy/deals.ts");
  const { Markets } = await import("./model/economy/markets-generator.ts");
  const { Taxes } = await import("./model/economy/taxes.ts");
  const { Trade } = await import("./model/economy/trade.ts");
  const { canStock, isIsolatedTribe } = await import("./model/economy/aurora.ts");
  const { Goods } = await import("./model/economy/goods-generator.ts");
  const assert = (ok, msg) => {
    if (!ok) throw Error(msg);
  };
  const near = (a, b, msg, eps = 0.00501) => assert(Math.abs(a - b) <= eps, msg + " " + a + " vs " + b);
  const living = () => pack.burgs.filter((b) => b.i && !b.removed);
  const plans = () =>
    JSON.stringify(living().map((b) => [b.i, b.workshops, b.informalPartner, b.production?.map((x) => x[0])]));
  const original = plans(),
    stats = [];
  const first = pack.markets[0];
  pack.markets[0] = { ...first };
  const period = options.map.economyMonth,
    rows = pack.deals;
  try {
    (await import("./model/economy/period.ts")).nextMonth();
  } catch (e) {
    assert(e.message.includes("загрузки"), e.message);
  } finally {
    pack.markets[0] = first;
  }
  assert(period === options.map.economyMonth && pack.deals === rows, "advanced while loading");
  const add = (map, k, n) => map.set(k, (map.get(k) || 0) + n);
  const start = options.map.economyMonth ?? 1;
  document.querySelector("#toolsTab").click();
  const button = document.querySelector("#advanceAuroraMonth");
  assert(button, "month button missing");
  const terms = Trade.getTradeTerms();
  for (let t = 1; t <= steps; t++) {
    const stocks = new Map(),
      sales = new Map(),
      cash = new Map(),
      collected = new Map(),
      materials = new Map(),
      orders = new Map();
    for (const m of pack.markets) for (const [g, r] of Object.entries(m.goods)) stocks.set(m.i + "/" + g, r.stock);
    Output.getRural().forEach((row, i) => {
      const m = Markets.get(pack.cells.market[i]);
      if (!m || isIsolatedTribe(pack.cells.state[i]) !== isIsolatedTribe(Markets.getState(m))) return;
      for (const [g, u] of Object.entries(row))
        if (canStock(Goods.get(+g).name, Markets.getState(m))) add(stocks, m.i + "/" + g, u);
    });
    const previous = options.map.contracts?.towns;
    const buyers = new Set(pack.deals.filter(d => d[3] === 0).map(d => d[0]));
    const surplus = new Set(pack.deals.filter(d => d[3] === 5).map(d => d[0]));
    button.click();
    assert((options.map.economyMonth ?? 1) === start + t - 1, "advanced without confirmation");
    [...document.querySelectorAll(".dialog-buttonset button")].find(b => b.textContent === "Перейти")?.click();
    assert(options.map.economyMonth === start + t, "month " + t);
    assert(original === plans(), "lost workshop or partner");
    for (const d of pack.deals) {
      const [id, m, g, k, u, p, tax, duty] = d,
        center = Markets.get(m).centerBurgId;
      const { taxState, tariffState } = Taxes.getTaxStates(d);
      assert(u > 0 && d.every(Number.isFinite), "bad deal");
      assert(k === 3 || k === 5 || terms(taxState, tariffState, Goods.get(g), 1), "embargo " + d);
      if (k === 5) {
        const fullPrice = [72, 75, 77, 78].includes(g);
        near(p, Goods.get(g).value * (fullPrice ? 1 : 0.7), "surplus price " + g);
        assert(!duty && !d[8] && !Deals.getMargin(d) && !Deals.getMarketIncome(d), "surplus fees");
      }
      if (k !== 3 && k !== 5) add(stocks, m + "/" + g, k === 0 ? u : -u);
      if (k === 0 || k === 1 || k === 3 || k === 5) add(materials, id + "/" + g, k === 1 ? u : -u);
      add(sales, id, k === 0 || k === 5 ? u * p - tax - duty : k === 1 ? -u * p : 0);
      if (k === 6) {
        assert(buyers.has(id) && !surplus.has(id), "investment without full sales " + id);
        assert(options.map.contracts.towns[id].expansion > (previous?.[id]?.expansion || 0), "missing expansion " + id);
      }
      if (k === 2 || k === 6) add(cash, id, -u * p);
      if (k === 4) add(orders, pack.burgs[id].state, u * p);
      add(cash, center, Deals.getMargin(d));
      add(collected, taxState, tax);
      add(collected, tariffState, duty);
    }
    for (const m of pack.markets) {
      const paid = (m.rural.pollTax ?? []).reduce((total, row) => total + row[2], 0);
      assert(m.rural.spent + paid <= m.rural.earned + (m.rural.localIncome ?? 0) + 0.01 + (m.rural.pollTax?.length ?? 0) * 0.005, "rural budget " + m.i);
      for (const [g, u] of [...m.rural.kept, ...m.rural.bought]) add(stocks, m.i + "/" + g, -u);
      for (const [g, r] of Object.entries(m.goods)) {
        near(stocks.get(m.i + "/" + g) || 0, r.stock, "stock " + m.i + "/" + g);
        assert(r.stock >= 0 && r.price > 0, "market row");
      }
      add(cash, m.centerBurgId, m.rural.margin - (m.feePaid || 0));
      add(collected, Markets.getState(m), m.feePaid || 0);
      for (const [id, , paid] of m.rural.pollTax ?? []) add(collected, id, paid);
    }
    let shares = 0;
    for (const b of living()) {
      const id = b.i,
        product = sales.get(id) || 0;
      const adjust = (b.adjustments || []).reduce((a, x) => a + x.value, 0);
      add(collected, b.state, b.pollTaxPaid || 0);
      shares += b.informalBalance || 0;
      near(b.product, product, "product " + id);
      near(
        b.treasury,
        product + (cash.get(id) || 0) + adjust - (b.pollTaxPaid || 0) + (b.informalBalance || 0),
        "balance " + id,
      );
      for (const [g, n] of b.production) add(materials, id + "/" + g, n);
      const copies = b.production.find(([g]) => g === 51)?.[1] || 0;
      const used = (g) => materials.get(id + "/" + g) || 0;
      assert(used(50) + 0.01001 >= copies * 0.5 && used(49) + used(43) + 0.01001 >= copies, "manuscripts " + id);
      if (id === 324) near(used(43), copies + (b.production.find(([g]) => g === 54)?.[1] || 0), "leather", 0.011);
    }
    near(shares, 0, "informal payments");
    for (const s of pack.states.filter((s) => s.i && !s.removed)) {
      const e = s.economy,
        spent = Object.values(e.spent).reduce((a, v) => a + v, 0);
      near(e.collected, (collected.get(s.i) || 0) + e.adjustments.reduce((a, x) => a + x.value, 0), "taxes " + s.i);
      near(spent, orders.get(s.i) || 0, "public orders " + s.i, 0.016);
      near(e.treasury, e.collected - spent - e.pocketed, "public balance " + s.i);
      assert(!e.spent.military, "army");
      if (s.name === "Кёрсед") near(e.collected, 0, "Kersed");
    }
    const sum = (xs, f) => Math.round(xs.reduce((a, x) => a + f(x), 0)),
      bs = living(),
      goods = pack.markets.flatMap((m) => Object.values(m.goods));
    stats.push([
      options.map.economyMonth,
      pack.deals.length,
      sum(bs, (b) => b.treasury),
      sum(bs, (b) => b.product),
      sum(goods, (g) => g.stock),
      sum(goods, (g) => g.price),
      bs.filter((b) => b.treasury < 0).length,
    ]);
  }
  return stats;
}
export async function testRestart() {
  const { nextMonth } = await import("./model/economy/period.ts");
  const town = pack.burgs[1086],
    market = pack.markets.find((m) => m.i === 4);
  const workshop = JSON.stringify(town.workshops);
  // Disposable fixture: a full warehouse, no court demand, then an explicit buyer.
  for (const s of pack.states) if (s.economy?.budget) s.economy.budget.court = 0;
  const capacity = options.map.contracts.towns[1086].production.find(([g]) => g === 78)[1];
  market.goods[78].stock += 12 * capacity;
  nextMonth();
  const steel = kind => pack.deals.filter(([id,m,g,k]) => id === 1086 && m === 4 && g === 78 && k === kind);
  if (town.production[0][1] !== capacity || steel(0).length || !steel(5).length || steel(5).some(d => d[5] !== 300))
    throw Error("unsold steel must clear without reducing output");
  const buyer = market.centerBurgId;
  const rows = options.map.contracts.rows;
  const total = rows.filter(([,m,g,k]) => m === 4 && g === 78 && k === 0).reduce((s,d) => s+d[4],0);
  rows.push([buyer,4,78,2,total,0.01,0,0,0]);
  // Make the normal contract much cheaper than the fallback.
  const offer = options.map.contracts.rows.find(([id,m,g,k]) => id === 1086 && m === 4 && g === 78 && k === 0);
  offer[5] = 0.01;
  nextMonth();
  if (
    town.production[0][1] !== capacity || steel(5).length ||
    workshop !== JSON.stringify(town.workshops) ||
    !steel(0).some(d => d[5] < 0.075 && d[4] === capacity) ||
    !pack.deals.some(([id,m,g,k,u]) => id === buyer && m === 4 && g === 78 && k === 2 && Math.abs(u-total)<0.005)
  )
    throw Error("failed restart");
  return town.production[0][1];
}
