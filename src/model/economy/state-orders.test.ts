import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEAL_KINDS } from "@/model/economy/deals";
import { noFinance, type State } from "@/model/political/states-generator";
import type { Burg } from "@/types/burg";
import type { Good, Market } from "@/types/economy";
import { Goods } from "./goods-generator";
import { Markets } from "./markets-generator";
import { StateOrders } from "./state-orders";
import { Trade } from "./trade";

const good = (i: number, name: string, value: number, need: string): Good => ({
  i,
  name,
  value,
  carriage: value / 10,
  demandCoverage: { [need]: 1 },
  tags: [],
  unit: "unit",
  icon: "",
  color: "#ffffff"
});

let market: Market;
let capital: Burg;
let state: State;

beforeEach(() => {
  const catalogue = [good(1, "Jewelry", 10, "luxury"), good(2, "Swords", 5, "military"), good(3, "Bread", 1, "food")];
  market = {
    i: 1,
    centerBurgId: 1,
    color: "#ffffff",
    goods: Object.fromEntries(catalogue.map(g => [g.i, { stock: 1000, price: g.value }]))
  };
  capital = { i: 1, cell: 0, state: 1, population: 10, pollTaxPaid: 100 } as Burg;
  state = {
    i: 1,
    capital: 1,
    economy: {
      ...noFinance(),
      salesTax: 0.1,
      budget: { court: 10, administration: 0, infrastructure: 0, military: 20, corruption: 0 }
    }
  } as State;
  globalThis.pack = {
    cells: { i: [0], state: [1], pop: [0], burg: [1], province: [0], market: [1, 1] },
    burgs: [{ i: 0 }, capital],
    states: [{ i: 0, economy: noFinance() }, state],
    provinces: [],
    markets: [market],
    deals: []
  } as unknown as typeof pack;
  options.map.goods = catalogue;
  Goods.sync();
  Markets.sync();
  // biome-ignore lint/complexity/useLiteralKeys: a new run's taxes
  Trade["taxes"] = [];
});

afterEach(() => vi.restoreAllMocks());

const spent = (stateId: number) => pack.states[stateId].economy.spent;

describe("state orders", () => {
  it("spend the court's and the army's shares of the taxes at the capital, tax-free at the state's own market", () => {
    StateOrders.start();
    StateOrders.place();
    StateOrders.end();

    expect(spent(1).court).toBeCloseTo(10, 0);
    expect(spent(1).military).toBeCloseTo(20, 0);
    const orders = pack.deals.filter(deal => deal[3] === DEAL_KINDS.order);
    expect(orders.map(([burgId, , goodId]) => [burgId, goodId]).sort()).toEqual([
      [1, 1],
      [1, 2],
      [1, 3]
    ]);
    expect(orders.every(deal => deal[6] === 0)).toBe(true);
  });

  it("count taxes other states pay it after its last orders in what it collected", () => {
    StateOrders.start();
    StateOrders.place(true);
    const collected = 100; // the capital's poll tax
    // biome-ignore lint/complexity/useLiteralKeys: taxes that arrive after the state's last turn
    Trade["taxes"][1] = (Trade["taxes"][1] || 0) + 7;
    const before = Trade.getTaxesSoFar(1);
    StateOrders.end();
    expect(state.economy.collected).toBeCloseTo(collected + before, 2);
  });

  it("spend more as more taxes come in during the run", () => {
    StateOrders.start();
    StateOrders.place();
    Trade.recordDeal(1, 1, 3, DEAL_KINDS.sale, { units: 10, price: 5, tax: 50 });
    StateOrders.place();
    StateOrders.end();

    expect(spent(1).court).toBeCloseTo(15, 0);
    expect(spent(1).military).toBeCloseTo(30, 0);
  });

  it("pay another state's sales tax at its market", () => {
    const foreign = { i: 2, cell: 1, state: 2 } as Burg;
    market.centerBurgId = 2;
    pack.burgs.push(foreign);
    pack.states.push({ i: 2, capital: 2, economy: { ...noFinance(), salesTax: 0.1 } } as State);
    vi.spyOn(Trade, "getTransport").mockReturnValue(0);

    StateOrders.start();
    StateOrders.place();

    const orders = pack.deals.filter(deal => deal[3] === DEAL_KINDS.order);
    expect(orders.every(deal => deal[6] > 0)).toBe(true);
    expect(Trade.getTaxesSoFar(2)).toBeGreaterThan(0);
  });
});

describe("StateOrders.estimate", () => {
  const budget = { court: 20, administration: 0, infrastructure: 0, military: 80, corruption: 10 };

  it("gives each expense its share of the collected, less what officials pocket", () => {
    const { spent, pocketed, treasury } = StateOrders.estimate(state, { ...budget, military: 90 }, 200);
    expect(spent).toMatchObject({ court: 36, military: 162 });
    expect([pocketed, treasury]).toEqual([22, -20]); // 10% beyond the 200 collected
    expect(state.economy.budget.military).toBe(20); // the state's own is untouched
  });

  it("gives what the last run spent while nothing changes, though goods were short", () => {
    market.goods[1].stock = 0.5; // jewelry for the court
    StateOrders.start();
    StateOrders.place(true);
    StateOrders.end();
    const { budget, collected, spent } = state.economy;
    expect(spent.court).toBeLessThan(9);
    expect(StateOrders.estimate(state, budget, collected).spent).toEqual(spent);
  });

  it("follows a budget applied without a run, keeping the last run's apart", () => {
    StateOrders.start();
    StateOrders.place(true);
    StateOrders.end();
    const { collected } = state.economy;
    Object.assign(state.economy.budget, { court: 20, military: 10 }); // as much in total
    const { spent } = StateOrders.estimate(state, state.economy.budget, collected);
    expect(spent.court).toBeCloseTo(collected * 0.2, 0);
    expect(spent.military).toBeCloseTo(collected * 0.1, 0);
    expect(StateOrders.atLastRun(state).economy.budget).toMatchObject({ court: 10, military: 20 });
  });

  it("spends nothing when adjustments leave nothing to collect", () => {
    const { spent, pocketed, treasury } = StateOrders.estimate(state, budget, -50);
    expect(spent).toMatchObject({ court: 0, military: 0 });
    expect([pocketed, treasury]).toEqual([0, -50]);
  });
});
