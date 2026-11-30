import { describe, expect, it } from "vitest";
import type { MilitaryUnit } from "@/types/military";
import { type Battle, type BattleRegiment, Battles } from "./battle";
import type { BattleType } from "./battle-rules";
import { COLS, ROWS } from "./battle-scale";
import { type Battlefield, Battlefields } from "./battlefield";
import { Generals } from "./general";
import { Movement } from "./movement";

const TRAITS: Record<string, { speed: number; range: number }> = {
  melee: { speed: 4.3, range: 0 },
  ranged: { speed: 4.3, range: 160 },
  mounted: { speed: 12.6, range: 0 },
  naval: { speed: 3.1, range: 270 }
};
const unit = (name: string, type: string, power: number): MilitaryUnit => ({
  icon: "",
  name,
  rural: 0,
  urban: 0,
  crew: 1,
  attack: power,
  defense: power,
  ...TRAITS[type],
  morale: 1,
  type,
  separate: 0
});
const UNITS = [unit("infantry", "melee", 1), unit("archers", "ranged", 1), unit("cavalry", "mounted", 2)];
const regiment = (state: number, troops: Record<string, number>): BattleRegiment => ({
  state,
  i: 0,
  name: `Regiment ${state}`,
  icon: "",
  troops,
  upkeep: 1,
  stability: 0.5,
  distance: 0
});
const setup = (
  type: BattleType,
  attackers: Record<string, number>,
  defenders: Record<string, number>,
  field: Battlefield,
  axis = 0
): Battle =>
  Battles.create({
    type,
    name: "Test",
    place: null,
    x: 0,
    y: 0,
    cell: 0,
    axis,
    field,
    units: UNITS,
    populationScale: 1000,
    attackers: [regiment(1, attackers)],
    defenders: [regiment(2, defenders)]
  });
const mixed = { infantry: 2400, archers: 900, cavalry: 600 };
const firstLine = (b: Battle, side: "attackers" | "defenders"): Battle["battalions"] =>
  b.battalions.filter(
    battalion => battalion.side === side && battalion.order.rank === 0 && battalion.order.role === "line"
  );

/** The sea on the attackers' side, its shore winding */
const coast = (): Battlefield => {
  const field = Battlefields.createEmpty();
  for (let row = 0; row < ROWS; row++)
    for (let col = 0; col < 30 + Math.round(Math.sin(row / 6) * 3); col++) field.water[row * COLS + col] = 1;
  return field;
};
describe("a landing met at the water's edge", () => {
  it("has the attackers wade the shallows out of their boats and fight nobody from them", () => {
    const b = setup("landing", mixed, mixed, coast());
    Battles.prepare(b);
    b.planned = true; // met at the water's edge, whatever the general would choose
    let wading = 0;
    while (!b.result && b.tick < 600) {
      Battles.tick(b);
      for (const battalion of b.battalions) {
        if (battalion.side !== "attackers" || battalion.action !== "fight") continue;
        expect(Movement.isAboard(b, battalion)).toBe(false);
        if (Battlefields.terrainAt(b.field, battalion.x, battalion.y).shallow) wading++;
      }
    }
    expect(wading).toBeGreaterThan(10); // the shore is fought for in the shallows
  });

  it("lets no blow pass between a boat and the shore, and leaves who wades half as strong", () => {
    const b = setup("landing", mixed, mixed, coast());
    b.planned = true;
    const [boat] = b.battalions.filter(battalion => battalion.side === "attackers");
    const [foe] = firstLine(b, "defenders");
    // wading right before the foe: at grips, at half the footing
    Object.assign(boat, { x: foe.x - foe.depth - 8, y: foe.y, facing: 0 });
    const shallows = Battlefields.terrainAt(b.field, boat.x, boat.y);
    expect(shallows.shallow).toBe(true);
    expect(Movement.isAboard(b, boat)).toBe(false);
    expect(Movement.inContact(b, boat, foe)).toBe(true);
    expect(Movement.getFooting(b, boat, shallows)).toBe(0.5);
    // a node further out, still in the boat: out of reach of a foe come down to the water
    Object.assign(boat, { x: boat.x - b.field.cell });
    expect(Movement.isAboard(b, boat)).toBe(true);
    expect(Movement.getFooting(b, boat, Battlefields.terrainAt(b.field, boat.x, boat.y))).toBe(1);
    expect(Movement.inContact(b, boat, { ...foe, x: boat.x + boat.depth + 6 })).toBe(false);
  });
});

describe("a feigned retreat", () => {
  const riders = { infantry: 1800, archers: 600, cavalry: 900 };
  const foes = { infantry: 2400, archers: 600, cavalry: 600 };
  const feint = (): Battle => {
    const b = setup("field", riders, foes, Battlefields.createEmpty());
    Battles.intervene(b, { tick: 0, kind: "dig", side: "defenders", on: true }); // the attack stalls at the works
    Battles.intervene(b, { tick: 0, kind: "tactic", side: "attackers", tactic: "feignedRetreat" });
    b.planned = true;
    return b;
  };

  it("falls back as if broken once, draws the foe out after it and turns on him", () => {
    const b = feint();
    let lure: [number, number] | null = null;
    let chased = false;
    while (!b.result && b.tick < 1200 && !b.log.some(entry => entry.event === "turned")) {
      Battles.tick(b);
      lure ??= b.attackers.plan.lure;
      if (b.attackers.phase === "feint") {
        chased ||= b.defenders.phase === "pursue";
        expect(Generals.getOrder(b, "attackers")).toBe("retreat"); // it looks like one
        expect(b.battalions.some(battalion => battalion.side === "attackers" && battalion.status === "fled")).toBe(
          false
        ); // on the field
      }
    }
    const events = b.log.filter(entry => ["feint", "turned", "broken"].includes(entry.event));
    expect(events.map(entry => [entry.event, entry.side])).toEqual([
      ["feint", "attackers"],
      ["turned", "attackers"]
    ]);
    expect(chased).toBe(true);
    expect(b.attackers.phase).toBe("melee");
    const [x, y] = lure!;
    const out = (): number => {
      const ready = b.battalions.filter(battalion => battalion.side === "defenders" && battalion.status === "ready");
      const troops = ready.reduce((total, battalion) => total + battalion.troops, 0);
      const middle = ready.reduce(
        (at, battalion) => [at[0] + battalion.x * battalion.troops, at[1] + battalion.y * battalion.troops],
        [0, 0]
      );
      return Math.hypot(middle[0] / troops - x, middle[1] / troops - y);
    };
    expect(out()).toBeGreaterThan(b.field.front); // he came out after it
    Battles.replay(b, []);
    expect(b.log.filter(entry => entry.event === "feint")).toHaveLength(1);
  });

  it("is a real retreat when ordered to retreat in the middle of it", () => {
    const b = feint();
    while (b.attackers.phase !== "feint" && b.tick < 1200) Battles.tick(b);
    Battles.intervene(b, { tick: b.tick, kind: "order", side: "attackers", order: "retreat" });
    expect(b.attackers.phase).toBe("retreat");
  });
});

describe("a strategic retreat", () => {
  const few = { infantry: 600, archers: 150 };
  const firstOrder = (b: Battle, side: "attackers" | "defenders"): string | undefined => {
    Battles.tick(b);
    const entry = b.log.find(entry => entry.event === "order" && entry.side === side);
    return entry?.params?.order as string | undefined;
  };

  it("gives way to an order given by hand while it stands, and is taken by hand at any odds", () => {
    const ordered = setup("field", few, mixed, Battlefields.createEmpty());
    Battles.intervene(ordered, { tick: 0, kind: "order", side: "attackers", order: "attack" });
    Battles.prepare(ordered);
    expect(ordered.attackers.plan.tactic).not.toBe("strategicRetreat");
    expect(firstOrder(ordered, "attackers")).toBe("attack");
    const even = setup("field", mixed, mixed, Battlefields.createEmpty());
    Battles.intervene(even, { tick: 0, kind: "tactic", side: "attackers", tactic: "strategicRetreat" });
    expect(firstOrder(even, "attackers")).toBe("retreat");
  });
});

describe("a general's orders", () => {
  it("has an order given between rounds rewrite the orders but neither count a round nor march the formation", () => {
    const b = setup("field", mixed, mixed, Battlefields.createEmpty());
    for (let i = 0; i < 15; i++) Battles.tick(b);
    const { plan } = b.attackers;
    const before = { idle: plan.idle, x: plan.x, y: plan.y, heading: plan.heading };
    const order = () => Battles.intervene(b, { tick: b.tick, kind: "order", side: "attackers", order: "attack" });
    order();
    const orders = JSON.stringify(b.battalions.map(battalion => battalion.order));
    order();
    order();
    expect({ idle: plan.idle, x: plan.x, y: plan.y, heading: plan.heading }).toEqual(before);
    expect(JSON.stringify(b.battalions.map(battalion => battalion.order))).toBe(orders);
  });
});
