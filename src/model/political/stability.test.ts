import { beforeEach, describe, expect, it, vi } from "vitest";
import { Accounts } from "@/model/economy/accounts";
import { Goods } from "@/model/economy/goods-generator";
import { Military, UPKEEP_COST } from "./military-generator";
import { Stability } from "./stability";
import { noFinance } from "./states-generator";

const points = (troops: number) => troops / 1000;
const army = (troops: number) => [{ a: points(troops), u: { infantry: points(troops) } }];

beforeEach(() => {
  options.map.units.population.scale = 1000;
  options.map.units.population.urbanization.rate = 1;
  options.map.military.units = [{ name: "infantry", attack: 1, defense: 1, speed: 4.3, range: 0, morale: 1 }] as any;
  globalThis.pack = {
    deals: [[1]],
    burgs: [{ i: 0 }],
    cells: { i: [0, 1], state: [1, 1], culture: [1, 1], religion: [0, 0], pop: [50, 50], burg: [0, 0], f: [1, 1] },
    states: [
      { i: 0, name: "Neutrals", economy: noFinance() },
      {
        i: 1,
        culture: 1,
        capital: 0,
        cells: 10,
        burgs: 1,
        rural: 100, // 100 000 people
        urban: 0,
        military: army(500), // half a percent of them
        economy: { ...noFinance(), spent: { ...noFinance().spent, military: UPKEEP_COST } }
      }
    ]
  } as any;
});

describe("Military.getUpkeep", () => {
  it("is 1 before the economy has run, for the neutral lands and for anarchies", () => {
    expect(Military.getUpkeep(0)).toBe(1);
    pack.states[1].military = army(2000) as any;
    pack.states[1].form = "Anarchy";
    expect(Military.getUpkeep(1)).toBe(1);
    pack.states[1].form = "Monarchy";
    pack.deals = [];
    pack.states[1].military = army(2000) as any;
    expect(Military.getUpkeep(1)).toBe(1);
  });
});

describe("Stability.get", () => {
  it("is null for the neutral lands and before the economy has run", () => {
    vi.spyOn(Accounts, "ofState").mockReturnValue(null);
    expect(Stability.get(1)).toBeNull();
    expect(Stability.get(0)).toBeNull();
  });
});

describe("Military.getEquipped", () => {
  beforeEach(() => {
    options.map.military.units = [
      { name: "infantry", type: "melee" },
      { name: "cavalry", type: "mounted", goods: [2, 3] },
      { name: "knights", type: "mounted", goods: [2] },
      { name: "fleet", type: "naval", goods: [4] }
    ] as any;
    options.map.goods = [
      { i: 1, name: "Arms" },
      { i: 2, name: "Horses", demandCoverage: { military: 0.5 } },
      { i: 3, name: "Camels", demandCoverage: { utilities: 1 } }, // no military coverage: a unit each
      { i: 4, name: "Boats", demandCoverage: { military: 1 } }
    ] as any;
    Goods.sync();
  });

  it("needs no goods for a unit without the goods field, as in maps and rosters saved before it", () => {
    options.map.military.units = [{ name: "legion", type: "melee" }] as any;
    vi.spyOn(Accounts, "getConsumption").mockReturnValue([]);
    expect(Military.getEquipped(1, { legion: 5 })).toEqual({ legion: 1 });
  });

  it("is full when goods suffice, and before the economy has run", () => {
    vi.spyOn(Accounts, "getConsumption").mockReturnValue([0, 0, 100, 0, 1]);
    expect(Military.getEquipped(1, { cavalry: 0.1, knights: 0.1, fleet: 0.01 })).toEqual({
      infantry: 1,
      cavalry: 1,
      knights: 1,
      fleet: 1
    });
    pack.deals = [];
    expect(Military.getEquipped(1, { cavalry: 0.1 }).cavalry).toBe(1);
  });
});
