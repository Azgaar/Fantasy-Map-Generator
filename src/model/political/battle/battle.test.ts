import { describe, expect, it, vi } from "vitest";
import { type BattleSettings, DEFAULT_BATTLE_SETTINGS } from "@/data/battle-options";
import { getDefaultMilitaryUnits } from "@/model/political/military-units";
import type { MilitaryUnit } from "@/types/military";
import {
  type Battalion,
  type Battle,
  type BattleRegiment,
  Battles,
  type Intervention,
  ROUND_TICKS,
  type TaskKind
} from "./battle";
import { CONTACT } from "./battle-balance";
import { type BattleType, PHASES, POSTURES, type Side } from "./battle-rules";
import { BattleScale, COLS, ROWS } from "./battle-scale";
import { type Battlefield, Battlefields, type FieldWall, type FieldWork, type WorkKind } from "./battlefield";
import { Generals } from "./general";
import { Movement } from "./movement";
import { Works } from "./works";

// speed in km/h and range in metres, as the default units have them
const TRAITS: Record<string, { speed: number; range: number }> = {
  melee: { speed: 4.3, range: 0 },
  ranged: { speed: 4.3, range: 160 },
  mounted: { speed: 12.6, range: 0 },
  machinery: { speed: 1.8, range: 380 },
  naval: { speed: 3.1, range: 270 },
  aviation: { speed: 14.8, range: 160 }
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

const regiment = (state: number, troops: Record<string, number>, i = 0): BattleRegiment => ({
  state,
  i,
  name: `Regiment ${state}-${i}`,
  icon: "",
  troops,
  upkeep: 1,
  stability: 0.5,
  distance: 0
});

function battle(
  attackers: BattleRegiment[],
  defenders: BattleRegiment[],
  type: BattleType = "field",
  axis = 0,
  settings?: BattleSettings,
  seed?: number
): Battle {
  return Battles.create({
    settings,
    seed,
    type,
    name: "Test",
    place: null,
    x: 0,
    y: 0,
    cell: 0,
    axis,
    field: Battlefields.createEmpty(),
    units: UNITS,
    populationScale: 1000,
    attackers,
    defenders
  });
}

const even = { infantry: 600, archers: 200, cavalry: 100 };
const bold = { infantry: 900, archers: 300, cavalry: 150 }; // strong enough to go over a river or round a cliff at all
// lengths are metres: battalions of 300 men stand on a field 1364 × 818 m, of 200 men (as `even`) on one 909 × 545 m
const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0);
const run = (b: Battle): Battle => {
  Battles.replay(b, []);
  return b;
};

describe("battle rules", () => {
  it("names a phase of every battle type for each posture of a general", () => {
    for (const [type, sides] of Object.entries(POSTURES)) {
      for (const [side, postures] of Object.entries(sides)) {
        for (const phase of Object.values(postures))
          expect(PHASES[type as BattleType][side as "attackers"], `${type} ${side}`).toContain(phase);
      }
    }
  });
});

describe("battle", () => {
  it("splits regiments into battalions of one size for both sides", () => {
    const b = battle([regiment(1, { infantry: 5000 })], [regiment(2, { infantry: 500, cavalry: 40 })]);
    const count = (side: string, unit: string): number =>
      b.battalions.filter(battalion => battalion.side === side && battalion.unit === unit).length;
    expect(b.battalionSize).toBe(300);
    expect(count("attackers", "infantry")).toBe(17);
    expect(count("defenders", "infantry")).toBe(2); // 500 men by 300
    expect(count("defenders", "cavalry")).toBe(1); // too few for a battalion, still on the field
    const total = b.battalions
      .filter(battalion => battalion.side === "attackers")
      .reduce((sum, battalion) => sum + battalion.initial, 0);
    expect(total).toBe(5000);
  });

  it("opens the log with the tactic of each side, before the start too", () => {
    const b = battle([regiment(1, even)], [regiment(2, even)]);
    const opening = (): string[] => b.log.slice(0, 2).map(entry => `${entry.event} ${entry.side}`);
    expect(opening()).toEqual(["tactic attackers", "tactic defenders"]);
    Battles.intervene(b, { tick: 0, kind: "move", battalion: b.battalions[0].key, x: 100, y: 100 });
    Battles.tick(b);
    expect(opening()).toEqual(["tactic attackers", "tactic defenders"]);
    expect(b.log.filter(entry => entry.event === "tactic")).toHaveLength(2);
  });

  it("lines the sides up apart", () => {
    const b = battle([regiment(1, even)], [regiment(2, even)]);
    const x = (side: string): number =>
      b.battalions.filter(battalion => battalion.side === side).reduce((s, battalion) => s + battalion.x, 0);
    expect(x("attackers")).toBeLessThan(x("defenders")); // the attack goes along the axis
  });

  it("leaves nothing to chance: the same armies on the same ground fight the same battle", () => {
    const first = run(battle([regiment(1, even)], [regiment(2, even)]));
    const second = run(battle([regiment(1, even)], [regiment(2, even)]));
    expect(second.log).toEqual(first.log);
    expect(second.battalions).toEqual(first.battalions);
  });

  it("is lost at once by a side with none of its units in the roster", () => {
    const b = run(battle([regiment(1, { ghosts: 500 })], [regiment(2, even)]));
    expect(b.result?.winner).toBe("defenders");
  });

  it("replays the user's changes at their ticks", () => {
    const live = battle([regiment(1, even)], [regiment(2, even)]);
    Battles.intervene(live, { tick: 0, kind: "move", battalion: live.battalions[0].key, x: 140, y: 140 });
    for (let i = 0; i < 12; i++) Battles.tick(live);
    Battles.intervene(live, { tick: live.tick, kind: "die", side: "defenders", die: 6 });
    Battles.intervene(live, { tick: live.tick, kind: "morale", side: "attackers", value: -10 });
    Battles.intervene(live, {
      tick: live.tick,
      kind: "add",
      side: "attackers",
      regiment: regiment(1, { infantry: 300 }, 1)
    });
    while (!live.result) Battles.tick(live);

    const again = battle([regiment(1, even)], [regiment(2, even)]);
    Battles.replay(again, live.interventions);
    expect(again.battalions).toEqual(live.battalions);
    expect(again.result).toEqual(live.result);
  });

  it("takes a regiment withdrawn before the start out as if it never came", () => {
    const b = battle([regiment(1, even), regiment(1, { infantry: 600 }, 1)], [regiment(2, even)]);
    const own = b.battalions.find(battalion => battalion.regiment === 1)!;
    Battles.intervene(b, { tick: 0, kind: "move", battalion: own.key, x: 140, y: 140 });
    Battles.intervene(b, { tick: 0, kind: "withdraw", state: 1, regiment: 1 });
    expect(b.attackers.regiments).toHaveLength(1);
    expect(b.battalions.some(battalion => battalion.regiment === 1)).toBe(false);
    expect(b.interventions).toEqual([]);
    expect(b.battalions).toEqual(battle([regiment(1, even)], [regiment(2, even)]).battalions);
  });

  it("marches a regiment withdrawn in the battle off the field, and replays it", () => {
    const live = battle([regiment(1, even), regiment(1, { infantry: 600 }, 1)], [regiment(2, even)]);
    for (let i = 0; i < 12; i++) Battles.tick(live);
    Battles.intervene(live, { tick: live.tick, kind: "withdraw", state: 1, regiment: 1 });
    while (!live.result) Battles.tick(live);
    const leaving = live.battalions.filter(battalion => battalion.regiment === 1);
    expect(leaving.every(battalion => battalion.leaving && battalion.status !== "ready")).toBe(true);
    expect(leaving.some(battalion => battalion.status === "fled")).toBe(true);
    expect(live.attackers.regiments).toHaveLength(2); // its losses still count

    const again = battle([regiment(1, even), regiment(1, { infantry: 600 }, 1)], [regiment(2, even)]);
    Battles.replay(again, live.interventions);
    expect(again.battalions).toEqual(live.battalions);
  });
});

describe("battle generals", () => {
  const of = (b: Battle, side: string): Battalion[] => b.battalions.filter(battalion => battalion.side === side);
  const big = { infantry: 2400, archers: 900, cavalry: 600 };
  const weaker = { infantry: 2000, archers: 750, cavalry: 500 };

  it("keeps to an order given by hand for ten rounds, then decides again", () => {
    const b = battle([regiment(1, big)], [regiment(2, big)]);
    Battles.intervene(b, { tick: 0, kind: "order", side: "defenders", order: "attack" });
    for (let i = 0; i < ROUND_TICKS * 5; i++) Battles.tick(b);
    expect(b.defenders.phase).toBe("melee");
    expect(Generals.getCommands(b)[1]).toBe("attack");
  });

  it("has a battalion sent at a foe stop running once its side is ordered back from a retreat", () => {
    const b = battle([regiment(1, even)], [regiment(2, even)]);
    for (let i = 0; i < ROUND_TICKS * 2; i++) Battles.tick(b);
    const foe = b.battalions.find(battalion => battalion.side === "defenders")!;
    const sent = b.battalions.find(battalion => battalion.side === "attackers")!;
    Object.assign(sent.order, { mission: "hunt", sent: true, target: foe.id });
    Battles.intervene(b, { tick: b.tick, kind: "order", side: "attackers", order: "retreat" });
    for (let i = 0; i < ROUND_TICKS; i++) Battles.tick(b);
    Battles.intervene(b, { tick: b.tick, kind: "order", side: "attackers", order: "attack" });
    for (let i = 0; i < ROUND_TICKS; i++) Battles.tick(b);
    expect([sent.status, sent.order.mission === "withdraw", sent.action === "flee"]).toEqual(["ready", false, false]);
  });

  it("moves the formation of an army of riders alone", () => {
    const b = Battles.create({
      type: "field",
      name: "Test",
      place: null,
      x: 0,
      y: 0,
      cell: 0,
      axis: 0,
      field: Battlefields.createEmpty(),
      units: UNITS.map(unit => (unit.type === "mounted" ? { ...unit, range: 160 } : unit)), // they shoot: no closing at once
      populationScale: 1000,
      attackers: [regiment(1, { cavalry: 900 })],
      defenders: [regiment(2, { infantry: 1200 })]
    });
    Battles.plan(b);
    const stood = b.attackers.plan.x;
    for (let i = 0; i < ROUND_TICKS * 3; i++) Battles.tick(b);
    expect(b.attackers.plan.x).toBeGreaterThan(stood + b.field.front);
  });

  it("keeps the battalions in order on the field: only those on the run leave it", () => {
    const b = battle([regiment(1, big)], [regiment(2, weaker)]);
    const { width, height } = b.field;
    while (!b.result) {
      Battles.tick(b);
      for (const battalion of b.battalions.filter(
        battalion => battalion.status === "ready" && battalion.action !== "flee"
      ))
        expect(
          battalion.x >= 0 && battalion.y >= 0 && battalion.x <= width && battalion.y <= height,
          `${battalion.key} at ${b.tick}`
        ).toBe(true);
    }
  });

  it("leaves the phase of an ambush to the fight: an order there changes what the troops do", () => {
    const b = battle([regiment(1, big)], [regiment(2, big)], "ambush");
    expect(Generals.getCommands(b)).toEqual(["defend", "attack"]); // the column is caught, the ambushers fall on it
    Battles.intervene(b, { tick: 0, kind: "order", side: "attackers", order: "attack" });
    expect([b.attackers.phase, Generals.getCommands(b)[0]]).toEqual(["shock", "attack"]); // it attacks, still in shock
    Battles.intervene(b, { tick: 0, kind: "order", side: "attackers", order: "surrender" }); // any side can lay down its arms
    expect(b.attackers.phase).toBe("surrendering");
    Battles.intervene(b, { tick: 0, kind: "order", side: "attackers", order: "retreat" });
    expect(b.attackers.phase).toBe("retreat");
  });

  it("has ambushers told to hold keep where they lie, and fall on the column once the order has stood its time", () => {
    const b = battle([regiment(1, big)], [regiment(2, big)], "ambush");
    Battles.intervene(b, { tick: 0, kind: "order", side: "defenders", order: "hold" });
    Battles.tick(b); // the generals plan and the troops take their places
    // the riders on the wings still go for the riders of the column that come near
    const foot = (): Battalion[] => of(b, "defenders").filter(battalion => battalion.kind !== "mounted");
    const lain = new Map(foot().map(battalion => [battalion.id, [battalion.x, battalion.y]]));
    const strayed = (): number =>
      Math.max(
        ...foot().map(battalion =>
          Math.hypot(battalion.x - lain.get(battalion.id)![0], battalion.y - lain.get(battalion.id)![1])
        )
      );
    for (let i = 0; i < ROUND_TICKS * 8; i++) Battles.tick(b);
    expect(Generals.getCommands(b)[1]).toBe("hold");
    expect(strayed()).toBeLessThan(82);
    for (let i = 0; i < ROUND_TICKS * 6 && !b.result; i++) Battles.tick(b);
    expect(b.defenders.plan.byHand.order).toBeNull();
    expect(b.log.filter(entry => entry.event === "order" && entry.side === "defenders").at(-1)!.params).toEqual({
      order: "attack"
    });
    expect(strayed()).toBeGreaterThan(60);
  });

  it("fights as its unit type says, whatever its speed and range; ships with no shot board", () => {
    const slow = (name: string, type: string) => ({ ...unit(name, type, 1), speed: 3, range: 0 });
    const units = ["melee", "ranged", "mounted", "machinery", "levies", "armored", "magical", "naval", "aviation"].map(
      type => slow(type, type)
    );
    units.push({ ...slow("gunships", "naval"), range: 270 });
    const troops = Object.fromEntries(units.map(({ name }) => [name, 100]));
    const kinds = (type: BattleType) => {
      const b = Battles.create({
        type,
        name: "Test",
        place: null,
        x: 0,
        y: 0,
        cell: 0,
        axis: 0,
        field: Battlefields.createEmpty(type === "naval" ? "sea" : null),
        units,
        populationScale: 1000,
        attackers: [regiment(1, troops)],
        defenders: [regiment(2, { melee: 300 })]
      });
      return Object.fromEntries(of(b, "attackers").map(battalion => [battalion.unit, battalion.kind]));
    };
    expect(kinds("field")).toEqual({
      melee: "melee",
      ranged: "ranged",
      mounted: "mounted",
      machinery: "machinery",
      levies: "melee",
      armored: "melee",
      magical: "melee",
      naval: "melee",
      gunships: "machinery",
      aviation: "mounted"
    });
    expect(new Set(Object.values(kinds("naval")))).toEqual(new Set(["melee"])); // all of a kind at sea
  });

  it("replays a battle with the plan its generals settled on: the same battle, not thought through again", () => {
    const dig: Intervention = { tick: 0, kind: "dig", side: "defenders", on: true };
    const original = battle([regiment(1, big)], [regiment(2, big)]);
    Battles.intervene(original, dig);
    Battles.plan(original);
    expect(original.settled).not.toBeNull();
    run(original);

    const ticks = vi.spyOn(Battles, "tick");
    const replay = battle([regiment(1, big)], [regiment(2, big)]);
    Battles.replay(replay, [dig], original.settled);
    expect(ticks.mock.calls.some(([b]) => b.rehearsal)).toBe(false);
    ticks.mockRestore();
    expect(replay.settled).toEqual(original.settled);
    expect(replay.log).toEqual(original.log);
    expect(replay.battalions).toEqual(original.battalions);

    Battles.rethink(original); // the armies or the ground changed: what was settled does not stand
    expect(original.settled).toBeNull();
  });
});

describe("battle generals of an ambush, a landing and a siege", () => {
  const setup = (
    type: BattleType,
    attackers: Record<string, number>,
    defenders: Record<string, number>,
    field: Battlefield
  ) =>
    Battles.create({
      type,
      name: "Test",
      place: null,
      x: 0,
      y: 0,
      cell: 0,
      axis: 0,
      field,
      units: [...UNITS, unit("artillery", "machinery", 6)],
      populationScale: 1000,
      attackers: [regiment(1, attackers)],
      defenders: [regiment(2, defenders)]
    });
  const mixed = { infantry: 2400, archers: 900, cavalry: 600 };
  const walled = (): Battlefield => {
    const field = Battlefields.createEmpty();
    field.roads.push([
      [0, 409],
      [1364, 409]
    ]);
    field.burgs.push({ x: 682.2, y: 409, radius: 95, name: "Burg", group: "city", walled: true, outline: [] });
    Battlefields.raiseWalls(field);
    return field;
  };

  it("lays the column of an ambush along the road, the ambushers clear of its flank", () => {
    const field = Battlefields.createEmpty();
    field.roads.push([
      [0, 200],
      [1364, 600]
    ]);
    const b = setup("ambush", mixed, mixed, field);
    const slope = Math.atan2(400, 1364);
    const column = b.battalions.filter(battalion => battalion.side === "attackers");
    for (const battalion of column) {
      const off = Math.abs((battalion.y - 200) * Math.cos(slope) - battalion.x * Math.sin(slope)); // from the road
      expect(off).toBeLessThan(battalion.width);
      expect(Math.abs(battalion.facing - slope)).toBeLessThan(0.05);
    }
    for (const ambusher of b.battalions.filter(battalion => battalion.side === "defenders")) {
      const nearest = Math.min(
        ...column.map(battalion => Math.hypot(battalion.x - ambusher.x, battalion.y - ambusher.y))
      );
      expect(nearest).toBeGreaterThan(60); // a dash off, not at grips before the first blow
    }
  });

  it("lays no ambushers across a river from the road, nor a column with no road into a lake", () => {
    const river = Battlefields.createEmpty();
    river.wood.fill(1);
    for (let col = 0; col < COLS; col++) river.water[26 * COLS + col] = 2; // 50 m north of the middle, no ford
    const b = setup("ambush", mixed, { infantry: 900, archers: 300 }, river);
    expect(Generals.getChoices(b, "defenders").every(choice => choice.tactic === "ambuscadeOneSide")).toBe(true);
    Battles.plan(b);
    expect(b.battalions.filter(battalion => battalion.side === "defenders").every(battalion => battalion.y > 409)).toBe(
      true
    );

    const lake = Battlefields.createEmpty();
    for (let row = 24; row < 36; row++) for (let col = 44; col < 56; col++) lake.water[row * COLS + col] = 1;
    const round = setup("ambush", mixed, { infantry: 900, archers: 300 }, lake);
    const column = round.battalions.filter(battalion => battalion.side === "attackers");
    expect(column.every(battalion => !Battlefields.terrainAt(round.field, battalion.x, battalion.y).water)).toBe(true);
  });

  it("keeps a landing a landing when the attackers are told to hold off the shore", () => {
    const field = Battlefields.createEmpty();
    for (let row = 0; row < ROWS; row++) for (let col = 0; col < 30; col++) field.water[row * COLS + col] = 1;
    const b = setup("landing", mixed, mixed, field);
    Battles.intervene(b, { tick: 0, kind: "order", side: "attackers", order: "hold" });
    Battles.tick(b);
    const afloat = b.battalions.filter(battalion => battalion.side === "attackers").map(battalion => battalion.x);
    for (let i = 0; i < ROUND_TICKS * 9; i++) Battles.tick(b);
    expect(Generals.getCommands(b)[0]).toBe("hold");
    expect(b.battalions.filter(battalion => battalion.side === "attackers").map(battalion => battalion.x)).toEqual(
      afloat
    );
    // the fight for the shore has not begun: nobody is past it, and the defenders have not lost their readiness
    expect([b.attackers.phase, b.defenders.phase]).toEqual(["landing", PHASES.landing.defenders[0]]);
    for (let i = 0; i < ROUND_TICKS * 3; i++) Battles.tick(b);
    expect(Generals.getCommands(b)[0]).toBe("attack"); // the order has stood its ten rounds
  });

  it("brings the end of siege lines that runs into the sea ashore without stacking its battalions", () => {
    const field = walled();
    for (let row = 41; row < ROWS; row++) for (let col = 0; col < COLS; col++) field.water[row * COLS + col] = 1;
    const b = setup("siege", { infantry: 2400, archers: 400, cavalry: 400 }, { infantry: 900, archers: 600 }, field);
    Battles.plan(b);
    expect(b.attackers.plan.tactic).toBe("lines");
    const own = b.battalions.filter(battalion => battalion.side === "attackers");
    expect(own.every(battalion => !b.field.water[Battlefields.nodeAt(b.field, battalion.x, battalion.y)])).toBe(true);
    for (const [i, a] of own.entries())
      for (const other of own.slice(i + 1))
        expect(Math.hypot(a.x - other.x, a.y - other.y), `${a.key} on ${other.key}`).toBeGreaterThan(a.width / 2);
  });

  it("feeds a garrison again once nobody keeps a gate shut, and lets it take heart", () => {
    const b = setup("siege", { infantry: 4400, archers: 800 }, { infantry: 900, archers: 600 }, walled());
    b.planned = true; // the ring keeps to the rule: no storm weighed
    for (let i = 0; i < ROUND_TICKS * 10; i++) Battles.tick(b);
    expect(b.cutOff).toBe(true);
    const hungry = b.defenders.morale;
    // the guards of the western gate are cut down
    const gate = b.field.walls.find(wall => wall.gate && wall.a[0] < 682)!;
    for (const battalion of b.battalions) {
      if (battalion.side === "attackers" && Math.hypot(battalion.x - gate.a[0], battalion.y - gate.a[1]) < 436)
        battalion.status = "destroyed";
    }
    for (let i = 0; i < ROUND_TICKS * 3; i++) Battles.tick(b);
    expect(b.cutOff).toBe(false);
    expect(b.log.some(entry => entry.event === "supplied")).toBe(true);
    expect(b.defenders.morale).toBeGreaterThan(hungry);
  });

  it("cuts a river port off with troops alone: its river gates are kept shut from the banks", () => {
    const field = Battlefields.createEmpty();
    for (let row = 0; row < ROWS; row++) for (let col = 49; col < 52; col++) field.water[row * COLS + col] = 2;
    field.rivers.push({
      points: [
        [689, 0],
        [689, 818]
      ],
      width: 41,
      name: "River",
      brook: false
    });
    field.roads.push([
      [0, 409],
      [1364, 409]
    ]);
    field.burgs.push({ x: 682, y: 409, radius: 95, name: "Burg", group: "city", walled: true, outline: [] });
    Battlefields.raiseWalls(field);
    const gates = field.walls.filter(wall => wall.gate);
    expect(gates.some(wall => wall.water === 2)).toBe(true);
    expect(gates.some(wall => wall.water === 1)).toBe(false); // no quay: the river is no sea

    const b = setup("siege", { infantry: 4400, archers: 800 }, { infantry: 900, archers: 600 }, field);
    expect(b.attackers.plan.tactic).toBe("ring");
    Battles.tick(b);
    expect(b.cutOff).toBe(true);
  });

  it("cuts a port off only with ships off its quay as well as troops by its gates", () => {
    const port = (): Battlefield => {
      const field = Battlefields.createEmpty();
      for (let row = 0; row < ROWS; row++) for (let col = 65; col < COLS; col++) field.water[row * COLS + col] = 1;
      field.roads.push([
        [0, 409],
        [818, 409]
      ]);
      field.burgs.push({ x: 761, y: 409, radius: 95, name: "Burg", group: "city", walled: true, outline: [] });
      Battlefields.raiseWalls(field);
      return field;
    };
    const quay = port().walls.filter(wall => wall.gate && wall.water === 1);
    expect(quay.length).toBeGreaterThan(0);
    expect(Math.min(...quay.map(wall => wall.a[0]))).toBeGreaterThan(761); // on the side of the sea

    const army = { infantry: 4400, archers: 800 };
    const landed = setup("siege", army, { infantry: 900, archers: 600 }, port());
    expect(landed.attackers.plan.tactic).toBe("ring");
    Battles.tick(landed);
    expect(landed.cutOff).toBe(false); // the sea keeps the burg supplied

    const b = Battles.create({
      type: "siege",
      name: "Test",
      place: null,
      x: 0,
      y: 0,
      cell: 0,
      axis: 0,
      field: port(),
      units: [...UNITS, unit("ships", "naval", 1)],
      populationScale: 1000,
      attackers: [regiment(1, { ...army, ships: 30 })],
      defenders: [regiment(2, { infantry: 900, archers: 600 })]
    });
    Battles.tick(b);
    expect(b.cutOff).toBe(true);
    const ships = b.battalions.filter(battalion => battalion.unit === "ships");
    expect(ships.every(ship => b.field.water[Battlefields.nodeAt(b.field, ship.x, ship.y)] === 1)).toBe(true);
  });

  it("counts the parts of a ship its battalions lost by fleet, so fleets lose ships", () => {
    const b = Battles.create({
      type: "naval",
      name: "Test",
      place: null,
      x: 0,
      y: 0,
      cell: 0,
      axis: 0,
      field: Battlefields.createEmpty("sea"),
      units: getDefaultMilitaryUnits(),
      populationScale: 1000,
      attackers: [regiment(1, { fleet: 6 })],
      defenders: [regiment(2, { fleet: 6 })]
    });
    while (!b.result) Battles.tick(b);
    for (const side of ["attackers", "defenders"] as const) {
      const lost = sum(
        b.battalions.filter(battalion => battalion.side === side).map(battalion => battalion.initial - battalion.troops)
      );
      expect(lost, side).toBeGreaterThan(0);
      const { initial, left, captured } = Battles.getTroops(b, side);
      expect(left + captured + lost).toBe(initial);
    }
  });
});

describe("battle morale", () => {
  it("rallies a battalion as often as it gets away while its side fights on", () => {
    const b = battle([regiment(1, { infantry: 2400 })], [regiment(2, { infantry: 2400 })]);
    for (let i = 0; i < ROUND_TICKS; i++) Battles.tick(b);
    const twice = b.battalions.find(battalion => battalion.side === "attackers")!;
    for (let time = 0; time < 2; time++) {
      twice.morale = 10;
      for (let i = 0; i < ROUND_TICKS && twice.status !== "routed"; i++) Battles.tick(b);
      expect(twice.status).toBe("routed");
      for (let i = 0; i < ROUND_TICKS * 12 && twice.status === "routed"; i++) Battles.tick(b);
      expect(twice.status).toBe("ready");
    }
  });

  it("breaks a battalion at a fixed morale, and rallies it once it is out of reach of the foe", () => {
    const b = battle([regiment(1, { infantry: 2400 })], [regiment(2, { infantry: 2400 })]);
    for (let i = 0; i < ROUND_TICKS; i++) Battles.tick(b);
    const shaken = b.battalions.find(battalion => battalion.side === "attackers")!;
    shaken.morale = 10;
    for (let i = 0; i < ROUND_TICKS; i++) Battles.tick(b);
    expect(shaken.status).toBe("routed");
    expect(b.log.some(entry => entry.event === "rout")).toBe(true);

    let rallied = false;
    for (let i = 0; i < ROUND_TICKS * 12 && !rallied; i++) {
      Battles.tick(b);
      rallied = b.log.some(entry => entry.event === "rally");
    }
    expect(rallied).toBe(true);
    expect(shaken.status).toBe("ready");
    expect(shaken.order.mission).toBe("reserve");
  });

  it("has a battalion lose heart among foes and take heart among friends", () => {
    const b = battle([regiment(1, { infantry: 300 })], [regiment(2, { infantry: 1500 })]);
    const foes = (): Battalion[] => b.battalions.filter(battalion => battalion.side === "defenders");
    Battles.intervene(b, { tick: 0, kind: "order", side: "attackers", order: "hold" }); // both stand
    Battles.intervene(b, { tick: 0, kind: "order", side: "defenders", order: "hold" });
    for (const [i, foe] of foes().entries())
      Battles.intervene(b, { tick: 0, kind: "move", battalion: foe.key, x: b.battalions[0].x + 91, y: 109 + i * 73 });
    const [lone] = b.battalions;
    const before = [lone.morale, foes()[0].morale];
    for (let i = 0; i < ROUND_TICKS * 3; i++) Battles.tick(b);
    expect(lone.morale).toBeLessThan(before[0]);
    expect(foes()[0].morale).toBeGreaterThanOrEqual(before[1]);
  });
});

describe("battle surrender", () => {
  it("has fliers never give themselves up: nothing on the ground bars their way off the field", () => {
    const b = Battles.create({
      type: "field",
      name: "Test",
      place: null,
      x: 0,
      y: 0,
      cell: 0,
      axis: 0,
      field: Battlefields.createEmpty(),
      units: [...UNITS, unit("fliers", "aviation", 3)],
      populationScale: 1000,
      attackers: [regiment(1, { fliers: 100 })],
      defenders: [regiment(2, even)]
    });
    run(b);
    expect(b.result!.winner).toBe("defenders");
    expect(b.attackers.captured).toBe(0);
  });

  it("has a battalion that gave itself up fight and be struck no more", () => {
    const b = battle([regiment(1, { infantry: 1080, archers: 360, cavalry: 180 })], [regiment(2, even)]);
    const taken = new Map<number, number>();
    while (!b.result) {
      Battles.tick(b);
      for (const battalion of b.battalions) {
        if (battalion.target !== null) expect(b.battalions[battalion.target].status).not.toBe("surrendered");
        if (battalion.status !== "surrendered" || taken.has(battalion.id)) continue;
        taken.set(battalion.id, battalion.troops);
      }
    }
    expect(b.log.some(entry => entry.event === "surrender")).toBe(true);
    for (const [id, troops] of taken) expect(b.battalions[id].troops).toBe(troops);
  });

  it("leaves behind those of a retreating side held at grips by stronger foes: they are captured, not fallen", () => {
    const b = run(battle([regiment(1, { infantry: 1080, archers: 360, cavalry: 180 })], [regiment(2, even)]));
    expect([b.result!.winner, b.defenders.phase]).toEqual(["attackers", "retreat"]);
    const [defenders] = b.defenders.regiments;
    const captured = sum(Object.values(Battles.getCaptured(b, defenders)));
    const fallen = sum(Object.values(Battles.getLosses(b, defenders)));
    const { initial, left } = Battles.getTroops(b, "defenders");
    expect(captured).toBeGreaterThan(0);
    expect(left + captured + fallen).toBe(initial);
    expect(b.defenders.captured).toBeCloseTo(captured / initial);
  });

  it("has a battalion about to break give itself up with water or cliffs all round but the foe, and hold on with a way out", () => {
    const pocket = (walls: "water" | "cliffs" | null): Battalion => {
      const b = battle([regiment(1, { infantry: 300 })], [regiment(2, { infantry: 600 })]);
      Battles.intervene(b, { tick: 0, kind: "order", side: "attackers", order: "hold" });
      Battles.intervene(b, { tick: 0, kind: "order", side: "defenders", order: "hold" });
      const [own] = b.battalions.filter(battalion => battalion.side === "attackers");
      const foes = b.battalions.filter(battalion => battalion.side === "defenders");
      foes.forEach((foe, i) => {
        Battles.intervene(b, { tick: 0, kind: "move", battalion: foe.key, x: own.x + 45, y: own.y + (i - 0.5) * 50 });
      });
      if (walls === "water") {
        const { cell } = b.field;
        b.field.water = b.field.water.map((_, node) => {
          const [x, y] = [((node % COLS) + 0.5) * cell, (Math.floor(node / COLS) + 0.5) * cell];
          return x < own.x - 40 || Math.abs(y - own.y) > 60 ? 2 : 0; // a river behind it and on both sides
        });
      }
      if (walls === "cliffs") {
        const [x0, y0, y1, east] = [own.x - 40, own.y - 60, own.y + 60, b.field.width + 1];
        b.field.cliffs.push(
          { a: [x0, y1], b: [x0, y0], height: 20 },
          { a: [x0, y0], b: [east, y0], height: 20 },
          { a: [east, y1], b: [x0, y1], height: 20 }
        );
        Movement.forgetWays(b.field);
      }
      own.morale = 18;
      for (let i = 0; i <= ROUND_TICKS; i++) Battles.tick(b); // morale is read as the next round begins
      return b.battalions.find(battalion => battalion.key === own.key)!;
    };
    expect(pocket("water").status).toBe("surrendered");
    expect(pocket("cliffs").status).toBe("surrendered");
    expect(pocket(null).status).not.toBe("surrendered");
  });

  it("lays down a side's arms by order, for good once the battle is on", () => {
    const b = battle([regiment(1, even)], [regiment(2, even)]);
    for (let i = 0; i < ROUND_TICKS * 2; i++) Battles.tick(b);
    Battles.intervene(b, { tick: b.tick, kind: "order", side: "defenders", order: "surrender" });
    Battles.tick(b);
    expect(
      b.battalions
        .filter(battalion => battalion.side === "defenders")
        .every(battalion => battalion.status === "surrendered")
    ).toBe(true);
    Battles.intervene(b, { tick: b.tick, kind: "order", side: "defenders", order: "attack" });
    expect(b.defenders.phase).toBe("surrendering");
    expect(run(b).result!.winner).toBe("attackers");
    expect(b.result!.status[1]).toBe("defenders surrendered");
  });

  it("has prisoners take up arms again once friends stand by them with no foe at hand, or the foe turns to run", () => {
    const freed = battle([regiment(1, { infantry: 1600, archers: 400, cavalry: 300 })], [regiment(2, even)]);
    Battles.tick(freed);
    const prisoner = freed.battalions.find(battalion => battalion.side === "attackers")!;
    Object.assign(prisoner, { status: "surrendered", morale: 10 });
    for (let i = 0; i < ROUND_TICKS; i++) Battles.tick(freed); // its friends about it, the foe across the field
    expect(prisoner.status).toBe("ready");
    expect(prisoner.morale).toBeGreaterThanOrEqual(35); // as one rallied
    expect(freed.log.some(entry => entry.event === "freed")).toBe(true);

    // held while a foe in order stands by it, friends or no friends
    const b = battle([regiment(1, { infantry: 600 })], [regiment(2, { infantry: 600 })]);
    Battles.intervene(b, { tick: 0, kind: "order", side: "attackers", order: "hold" });
    Battles.intervene(b, { tick: 0, kind: "order", side: "defenders", order: "hold" });
    const [held, friend] = b.battalions.filter(battalion => battalion.side === "attackers");
    b.battalions
      .filter(battalion => battalion.side === "defenders")
      .forEach((foe, i) => {
        Battles.intervene(b, { tick: 0, kind: "move", battalion: foe.key, x: held.x + 60, y: held.y + (i - 0.5) * 50 });
      });
    Battles.tick(b);
    Object.assign(held, { status: "surrendered", action: "hold", target: null });
    for (let i = 0; i < ROUND_TICKS * 2; i++) Battles.tick(b);
    expect(friend.status).toBe("ready");
    expect(held.status).toBe("surrendered");
    Battles.intervene(b, { tick: b.tick, kind: "order", side: "defenders", order: "retreat" });
    for (let i = 0; i < ROUND_TICKS * 2 && held.status === "surrendered"; i++) Battles.tick(b);
    expect(held.status).toBe("ready"); // nobody holds them any more
  });

  it("words a retreat ordered before any losses as a withdrawal, not a defeat", () => {
    const b = battle([regiment(1, even)], [regiment(2, even)]);
    Battles.intervene(b, { tick: 0, kind: "order", side: "attackers", order: "retreat" });
    expect(run(b).result).toEqual({ winner: "defenders", status: ["attackers withdrew", "defenders held the field"] });
  });

  it("frees the prisoners of the side that holds the field", () => {
    const b = battle([regiment(1, { infantry: 1600, archers: 400, cavalry: 300 })], [regiment(2, even)]);
    Battles.tick(b);
    const prisoner = b.battalions.find(battalion => battalion.side === "attackers")!;
    prisoner.status = "surrendered";
    run(b);
    expect(b.result!.winner).toBe("attackers");
    expect(prisoner.status).toBe("ready");
    expect(Battles.getCaptured(b, b.attackers.regiments[0])[prisoner.unit]).toBe(0);
  });
});

describe("battle actions", () => {
  it("draws a side up in the tactic given by hand before the start, and gives it back to its general", () => {
    const strong = { infantry: 1800, archers: 600, cavalry: 300 };
    const b = battle([regiment(1, strong)], [regiment(2, strong)]);
    Battles.plan(b);
    const general = b.attackers.plan.tactic;
    const given = Generals.getTactics(b, "attackers").find(name => name !== general)!;
    expect(given).toBeDefined();

    Battles.intervene(b, { tick: 0, kind: "tactic", side: "attackers", tactic: given });
    Battles.plan(b);
    expect(b.attackers.plan.tactic).toBe(given);
    expect(b.log[0]).toMatchObject({ event: "tactic", side: "attackers", params: { tactic: given } }); // the log opens with it

    Battles.intervene(b, { tick: 0, kind: "tactic", side: "attackers", tactic: null });
    Battles.plan(b);
    expect(b.attackers.plan.tactic).toBe(general);
  });

  it("shifts the morale of a side once, before the start and in the battle", () => {
    const b = battle([regiment(1, even)], [regiment(2, even)]);
    const initial = b.defenders.morale;
    Battles.intervene(b, { tick: 0, kind: "morale", side: "defenders", value: -20 });
    Battles.intervene(b, { tick: 0, kind: "move", battalion: b.battalions[0].key, x: 100, y: 100 }); // lines the troops up anew
    expect(b.defenders.morale).toBe(initial - 20);
    expect(
      b.battalions
        .filter(battalion => battalion.side === "defenders")
        .every(battalion => battalion.morale === initial - 20)
    ).toBe(true);

    Battles.tick(b);
    const before = b.attackers.morale;
    Battles.intervene(b, { tick: b.tick, kind: "morale", side: "attackers", value: -15 });
    expect(b.attackers.morale).toBeCloseTo(before - 15);
    expect(b.log.at(-1)).toMatchObject({ event: "morale", side: "attackers", params: { value: "−15" } });
  });
});

describe("battle deployment", () => {
  it("logs a battalion moved or turned by hand and keeps both when the troops line up anew", () => {
    const b = battle([regiment(1, even)], [regiment(2, even)]);
    const { key } = b.battalions[0];
    Battles.intervene(b, { tick: 0, kind: "move", battalion: key, x: 109, y: 127 });
    Battles.intervene(b, { tick: 0, kind: "turn", battalion: key, facing: 1 });
    expect(b.log.map(entry => entry.event)).toEqual(["tactic", "tactic", "move", "turn"]);

    Battles.intervene(b, { tick: 0, kind: "morale", side: "attackers", value: -5 }); // lines the troops up anew
    const battalion = b.battalions.find(battalion => battalion.key === key)!;
    expect(battalion.facing).toBeCloseTo(1);
    expect(Math.hypot(battalion.x - 109, battalion.y - 127)).toBeLessThan(55);
  });
});

describe("battle die", () => {
  const seeded = (seed: number, fortune = DEFAULT_BATTLE_SETTINGS.fortune): Battle =>
    battle([regiment(1, even)], [regiment(2, even)], "field", 0, { ...DEFAULT_BATTLE_SETTINGS, fortune }, seed);

  it("is cast once at the opening by the seed, the same for the same seed, and none with no fortune", () => {
    const b = seeded(7);
    const dice = [b.attackers.die, b.defenders.die];
    for (const die of dice) expect(die).toBeGreaterThanOrEqual(1);
    expect([seeded(7).attackers.die, seeded(7).defenders.die]).toEqual(dice);
    run(b);
    expect([b.attackers.die, b.defenders.die]).toEqual(dice); // never cast again

    expect([seeded(7, 0).attackers.die, battle([regiment(1, even)], [regiment(2, even)]).defenders.die]).toEqual([
      null,
      null
    ]);
    expect(Battles.getFortune(null, 0.2)).toBe(1);

    const unlucky = seeded(7, 0);
    Battles.intervene(unlucky, { tick: 0, kind: "die", side: "attackers", die: 6 });
    Battles.prepare(unlucky);
    expect(unlucky.attackers.die).toBeNull(); // with no fortune a die set by hand is none either
  });

  it("stands as set by hand through the setup, and weighs on the fight", () => {
    const even6 = seeded(7);
    Battles.intervene(even6, { tick: 0, kind: "die", side: "attackers", die: 6 });
    Battles.intervene(even6, { tick: 0, kind: "die", side: "defenders", die: 1 });
    expect(even6.log.at(-1)).toMatchObject({ event: "die", side: "defenders", params: { die: "1" } });
    Battles.prepare(even6); // the troops lined up anew keep the dice set by hand
    expect([even6.attackers.die, even6.defenders.die]).toEqual([6, 1]);
    run(even6);
    expect(even6.result!.winner).toBe("attackers");

    const against = seeded(7);
    Battles.intervene(against, { tick: 0, kind: "die", side: "attackers", die: 1 });
    Battles.intervene(against, { tick: 0, kind: "die", side: "defenders", die: 6 });
    expect(run(against).result!.winner).toBe("defenders");
  });
});

describe("battle ground", () => {
  // the rectangles of two battalions overlap by this much, by separating axes
  const overlap = (a: Battalion, b: Battalion): number => {
    const corners = (battalion: Battalion): number[][] => {
      const [c, s] = [Math.cos(battalion.facing), Math.sin(battalion.facing)];
      return [
        [1, 1],
        [1, -1],
        [-1, -1],
        [-1, 1]
      ].map(([i, j]) => [
        battalion.x + (c * battalion.depth * i) / 2 - (s * battalion.width * j) / 2,
        battalion.y + (s * battalion.depth * i) / 2 + (c * battalion.width * j) / 2
      ]);
    };
    let least = Infinity;
    for (const angle of [a.facing, a.facing + Math.PI / 2, b.facing, b.facing + Math.PI / 2]) {
      const along = (battalion: Battalion): number[] =>
        corners(battalion).map(([x, y]) => x * Math.cos(angle) + y * Math.sin(angle));
      const [pa, pb] = [along(a), along(b)];
      least = Math.min(least, Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb)));
    }
    return least;
  };

  it("keeps battalions from standing on each other, in the melee too", () => {
    const big = { infantry: 2400, archers: 1200, cavalry: 400 };
    const b = battle([regiment(1, big)], [regiment(2, big)]);
    let worst = 0;
    while (!b.result) {
      Battles.tick(b);
      // not on the run, nor filing through friends after a jam
      const standing = b.battalions.filter(
        battalion => battalion.status === "ready" && battalion.action !== "flee" && !Movement.isFiling(b, battalion)
      );
      for (const first of standing) {
        for (const second of standing) if (first.id < second.id) worst = Math.max(worst, overlap(first, second));
      }
    }
    expect(worst).toBeLessThan(7); // a corner may graze a neighbour, no more
  });

  it("lets troops on the run pass through their friends", () => {
    const b = battle([regiment(1, { infantry: 600, cavalry: 300 })], [regiment(2, even)]);
    const of = (unit: string): Battalion =>
      b.battalions.find(battalion => battalion.side === "attackers" && battalion.unit === unit)!;
    // the infantry stands right in the way of the cavalry
    Battles.intervene(b, { tick: 0, kind: "move", battalion: of("cavalry").key, x: 364, y: 273 });
    Battles.intervene(b, { tick: 0, kind: "move", battalion: of("infantry").key, x: 327, y: 273 });
    Battles.intervene(b, { tick: 0, kind: "order", side: "attackers", order: "retreat" });
    for (let i = 0; i < 5; i++) Battles.tick(b);
    expect(of("cavalry").x).toBeLessThan(of("infantry").x);
    expect(of("cavalry").y).toBeCloseTo(273);
  });

  const duel = (): Battle => battle([regiment(1, { infantry: 100 })], [regiment(2, { infantry: 100 })]);
  // the node and those round it: water by the land is the shallows of a landing
  const flood = (b: Battle, battalion: Battalion, water: number): void => {
    const node = Battlefields.nodeAt(b.field, battalion.x, battalion.y);
    for (const row of [-1, 0, 1]) for (const col of [-1, 0, 1]) b.field.water[node + row * COLS + col] = water;
  };

  it("bogs troops down in water", () => {
    const march = (water: number): number => {
      const b = duel();
      const [attacker] = b.battalions;
      flood(b, attacker, water);
      const from = attacker.x;
      Battles.tick(b);
      return attacker.x - from;
    };
    expect(march(0)).toBeGreaterThan(5);
    expect(march(2)).toBeLessThan(2); // a river: an eighth of the pace
    expect(march(1)).toBeLessThan(2); // a lake or the sea
  });

  it("leaves troops in water weak in attack and in defence", () => {
    const losses = (water: number): [number, number] => {
      const b = duel();
      const [attacker, defender] = b.battalions;
      Battles.intervene(b, { tick: 0, kind: "move", battalion: attacker.key, x: defender.x - 27, y: defender.y });
      flood(b, attacker, water);
      for (let i = 0; i < 18; i++) Battles.tick(b); // before anybody breaks: a battalion breaks at the same losses wherever it stands
      return [b.attackers.casualties, b.defenders.casualties];
    };
    const [dry, river, sea] = [losses(0), losses(2), losses(1)];
    expect(river[0]).toBeGreaterThan(dry[0]);
    expect(sea[0]).toBeGreaterThan(river[0]);
    expect(sea[1]).toBeLessThan(dry[1]);
  });
});

describe("battle time", () => {
  it("logs the time of day at the start and each turn of it the battle lasts into", () => {
    const b = battle([regiment(1, even)], [regiment(2, even)]);
    b.hour = 19.99; // dusk falls within the first round
    for (let tick = 0; tick <= ROUND_TICKS; tick++) Battles.tick(b);
    const times = b.log.filter(entry => entry.event === "time").map(entry => [entry.tick, entry.params!.period]);
    expect(times).toEqual([
      [0, "evening"],
      [ROUND_TICKS, "dusk"]
    ]);
  });

  it("has the generals think again and draw up anew for another hour: as a battle set at that hour", () => {
    const changed = battle([regiment(1, even)], [regiment(2, even)]);
    Battles.plan(changed);
    const noon = structuredClone(changed.battalions);
    Battles.setHour(changed, 1);
    expect(changed.planned).toBe(false);
    expect(changed.settled).toBeNull();
    Battles.plan(changed);
    const night = Battles.create({
      ...changed,
      attackers: [regiment(1, even)],
      defenders: [regiment(2, even)],
      hour: 1
    });
    Battles.plan(night);
    expect(night.battalions).not.toEqual(noon); // in the dark the defenders draw up nearer
    expect(changed.settled).toEqual(night.settled);
    expect(changed.battalions).toEqual(night.battalions);
  });
});

describe("battle weather", () => {
  const units = [
    unit("infantry", "melee", 1),
    unit("archers", "ranged", 1),
    unit("cavalry", "mounted", 1),
    unit("artillery", "machinery", 6),
    unit("fliers", "aviation", 1)
  ];
  const field = (): Battle =>
    Battles.create({
      type: "field",
      name: "Test",
      place: null,
      x: 0,
      y: 0,
      cell: 0,
      axis: 0,
      field: Battlefields.createEmpty(),
      units,
      populationScale: 1000,
      attackers: [regiment(1, { archers: 100, artillery: 100, cavalry: 100, fliers: 100 })],
      defenders: [regiment(2, { infantry: 100 })]
    });
  const of = (b: Battle, name: string): Battalion => b.battalions.find(battalion => battalion.unit === name)!;

  it("freezes the rivers over: troops cross them anywhere, as at a ford, and go slower on frozen ground", () => {
    const b = field();
    const battalion = of(b, "infantry");
    const node = Battlefields.nodeAt(b.field, battalion.x, battalion.y);
    b.field.water[node] = 2; // a deep river under the battalion
    const terrain = (): ReturnType<typeof Battlefields.terrainAt> =>
      Battlefields.terrainAt(b.field, battalion.x, battalion.y);
    expect(terrain().ford).toBe(false);
    Battles.intervene(b, { tick: 0, kind: "condition", condition: "ice", on: true });
    expect([b.ice, b.field.frozen, terrain().ford]).toEqual([true, true, true]);
    expect(Movement.getGoing(b, of(b, "cavalry"), { ...terrain(), water: 0, ford: false })).toBe(0.75);
    expect(Movement.getGoing(b, of(b, "fliers"), { ...terrain(), water: 0, ford: false })).toBe(1);
    Battles.intervene(b, { tick: 0, kind: "condition", condition: "ice", on: false });
    expect(b.field.frozen).toBe(false);
    expect(terrain().ford).toBe(b.field.ford[node] === 1); // only a ford of its own, if the sides needed one
  });
});

describe("battle slopes and speed", () => {
  // the ground rises from west to east, by so many metres over the field
  const ramp = (b: Battle, relief: number): void => {
    b.field.relief = relief;
    b.field.elevation = b.field.elevation.map((_, i) => (i % COLS) / (COLS - 1));
  };
  const at = (b: Battle, share: number): number => b.field.width * share;

  it("reads the slope in the way a battalion goes", () => {
    const b = battle([regiment(1, { infantry: 100 })], [regiment(2, { infantry: 100 })]);
    ramp(b, b.field.width * 0.05); // one in twenty
    const y = b.field.height / 2;
    expect(
      Battlefields.getElevation(b.field, at(b, 0.6), y) - Battlefields.getElevation(b.field, at(b, 0.4), y)
    ).toBeCloseTo(b.field.relief * 0.2, 0);
    expect(Battlefields.getSlope(b.field, at(b, 0.5), y, 0)).toBeCloseTo(0.05, 2); // east, uphill
    expect(Battlefields.getSlope(b.field, at(b, 0.5), y, Math.PI)).toBeCloseTo(-0.05, 2);
    expect(Battlefields.getSlope(b.field, at(b, 0.5), y, Math.PI / 2)).toBeCloseTo(0, 5); // along the slope
  });

  it("slows nobody who flies or sails on a slope", () => {
    const units = [unit("infantry", "melee", 1), unit("fliers", "aviation", 1), unit("ships", "naval", 1)];
    const b = Battles.create({
      type: "field",
      name: "Test",
      place: null,
      x: 0,
      y: 0,
      cell: 0,
      axis: 0,
      field: Battlefields.createEmpty(),
      units,
      populationScale: 1000,
      attackers: [regiment(1, { infantry: 100, fliers: 100, ships: 100 })],
      defenders: [regiment(2, { infantry: 100 })]
    });
    const pace = (name: string, steep: boolean): number => {
      b.field.water.fill(name === "ships" ? 1 : 0); // ships keep to the water
      ramp(b, steep ? b.field.width * 0.3 : 0); // a 17° slope rising to the east
      const [x, y] = [b.field.width / 2, b.field.height / 2];
      const battalion = { ...b.battalions.find(battalion => battalion.unit === name)!, x, y };
      Movement.step(b, battalion, 1, 0, Infinity, []);
      return battalion.x - x;
    };
    expect(pace("infantry", true)).toBeLessThan(pace("infantry", false) * 0.5);
    for (const name of ["fliers", "ships"]) expect(pace(name, true)).toBeCloseTo(pace(name, false));
  });

  /** High ground east of the middle, so many metres up a cliff along its edge */
  const escarp = (b: Battle, height: number): number => {
    const { field } = b;
    const edge = (COLS / 2) * field.cell;
    field.top = field.elevation.map((_, i) => +(i % COLS >= COLS / 2));
    field.scarp = field.elevation.map(() => height);
    field.relief = height;
    field.elevation = field.top.slice();
    field.cliffs = [{ a: [edge, 0], b: [edge, field.height], height }];
    Movement.forgetWays(field);
    return edge;
  };

  it("stands troops on top of a cliff on level ground, its full height above those below", () => {
    const b = battle([regiment(1, { archers: 100 })], [regiment(2, { infantry: 100 })]);
    const edge = escarp(b, 20);
    const y = b.field.height / 2;
    expect(Battlefields.getElevation(b.field, edge + 1, y)).toBeCloseTo(20);
    expect(Battlefields.getElevation(b.field, edge - 1, y)).toBeCloseTo(0);
    for (const heading of [0, Math.PI / 2, Math.PI]) {
      expect(Battlefields.getSlope(b.field, edge + 1, y, heading)).toBeCloseTo(0);
      expect(Battlefields.getSlope(b.field, edge - 1, y, heading)).toBeCloseTo(0);
    }
    const [archers, foe] = b.battalions;
    const put = (battalion: Battalion, x: number): Battalion => ({ ...battalion, x, y });
    expect(Movement.getFooting(b, put(archers, edge + 5), Battlefields.terrainAt(b.field, edge + 5, y))).toBe(1);
    const range = Movement.getRange(b, put(archers, edge + 5), put(foe, edge - 100));
    expect(range / archers.stats.range).toBeCloseTo(Math.sqrt(1.25)); // 20 m above
  });

  it("does not let engines fire at point blank, as bows still may", () => {
    const units = [unit("archers", "ranged", 1), unit("artillery", "machinery", 6), unit("infantry", "melee", 1)];
    const b = Battles.create({
      type: "field",
      name: "Test",
      place: null,
      x: 0,
      y: 0,
      cell: 0,
      axis: 0,
      field: Battlefields.createEmpty(),
      units,
      populationScale: 1000,
      attackers: [regiment(1, { archers: 30, artillery: 4 })],
      defenders: [regiment(2, { infantry: 30 })]
    });
    const of = (name: string): Battalion => ({
      ...b.battalions.find(battalion => battalion.unit === name)!,
      facing: 0,
      y: 300
    });
    const foe = { ...of("infantry"), x: 500 };
    const near = (battalion: Battalion): Battalion => ({
      ...battalion,
      x: 500 - (battalion.depth + foe.depth) / 2 - 10
    }); // a gap of 10 m
    expect(Movement.canShoot(b, near(of("archers")), foe)).toBe(true);
    expect(Movement.canShoot(b, near(of("artillery")), foe)).toBe(false);
    expect(Movement.canShoot(b, { ...of("artillery"), x: 360 }, foe)).toBe(true);
  });
});

describe("battle ways", () => {
  // a field with water drawn on it before the troops line up
  const onField = (
    draw: (field: Battlefield) => void,
    type: BattleType = "field",
    attackers = [regiment(1, even)]
  ): Battle => {
    const field = Battlefields.createEmpty();
    draw(field);
    return Battles.create({
      type,
      name: "Test",
      place: null,
      x: 0,
      y: 0,
      cell: 0,
      axis: 0,
      field,
      units: UNITS,
      populationScale: 1000,
      attackers,
      defenders: [regiment(2, even)]
    });
  };
  const band = (
    field: Battlefield,
    grid: "water" | "road" | "ford" | "deck",
    value: number,
    cols: number[],
    rows: number[]
  ): void => {
    for (let row = rows[0]; row < rows[1]; row++) {
      for (let col = cols[0]; col < cols[1]; col++) field[grid][row * COLS + col] = value;
    }
  };
  const settled = (b: Battle): boolean => Boolean(b.result) || b.defenders.advancing || b.attackers.phase === "retreat";

  it("keeps ships on the water of a land battle, put out to it from where they were drawn up and on the run", () => {
    const field = Battlefields.createEmpty();
    band(field, "water", 1, [0, COLS], [0, 12]); // a sea along the north of the field
    const b = Battles.create({
      type: "field",
      name: "Test",
      place: null,
      x: 0,
      y: 0,
      cell: 0,
      axis: 0,
      field,
      units: [...UNITS, unit("ships", "naval", 1)],
      populationScale: 1000,
      attackers: [regiment(1, { infantry: 600, ships: 30 })],
      defenders: [regiment(2, { infantry: 900, archers: 300 })]
    });
    const ships = b.battalions.filter(battalion => battalion.unit === "ships");
    expect(ships.length).toBeGreaterThan(0);
    while (!b.result) {
      Battles.tick(b);
      for (const ship of b.battalions.filter(battalion => battalion.unit === "ships" && battalion.status !== "fled"))
        expect(b.field.water[Battlefields.nodeAt(b.field, ship.x, ship.y)]).toBe(1);
    }
  });

  it("keeps ships off a ford, and sails them out of the fight at once from a lake with no way off the field", () => {
    const field = Battlefields.createEmpty();
    band(field, "water", 2, [0, COLS], [20, 22]); // a brook across the field, waded anywhere
    band(field, "ford", 1, [0, COLS], [20, 22]);
    band(field, "water", 1, [8, 20], [30, 40]); // a lake that reaches no edge
    const b = Battles.create({
      type: "field",
      name: "Test",
      place: null,
      x: 0,
      y: 0,
      cell: 0,
      axis: 0,
      field,
      units: [...UNITS, unit("ships", "naval", 1)],
      populationScale: 1000,
      attackers: [regiment(1, { infantry: 900 }), regiment(1, { ships: 30 }, 1)],
      defenders: [regiment(2, { infantry: 900, archers: 300 })]
    });
    const ships = b.battalions.filter(battalion => battalion.unit === "ships");
    for (const ship of ships) expect(b.field.water[Battlefields.nodeAt(b.field, ship.x, ship.y)]).toBe(1); // on the lake
    for (let i = 0; i < ROUND_TICKS; i++) Battles.tick(b);
    Battles.intervene(b, { tick: b.tick, kind: "withdraw", state: 1, regiment: 1 });
    Battles.tick(b);
    expect(ships.every(ship => ship.status === "fled")).toBe(true);
  });

  /** Ticks the attackers in order spend in water, till the fight is settled */
  const wetTicks = (b: Battle): number => {
    let wet = 0;
    while (!settled(b)) {
      Battles.tick(b);
      for (const battalion of b.battalions) {
        const inOrder = battalion.side === "attackers" && battalion.status === "ready" && battalion.action !== "flee";
        if (inOrder && b.field.water[Battlefields.nodeAt(b.field, battalion.x, battalion.y)]) wet++;
      }
    }
    return wet;
  };

  it("leads troops round a lake to the foe", () => {
    const b = onField(field => band(field, "water", 1, [40, 45], [0, 45]), "field", [regiment(1, bold)]); // open in the south
    expect(wetTicks(b)).toBe(0);
    Battles.replay(b, []);
    expect(b.attackers.casualties).toBeGreaterThan(0);
    expect(b.defenders.casualties).toBeGreaterThan(0);
  });

  it("wades a river at its ford and nowhere else", () => {
    const b = onField(
      field => {
        band(field, "water", 2, [44, 48], [0, ROWS]);
        band(field, "ford", 1, [44, 48], [8, 13]); // far to the north
      },
      "field",
      [regiment(1, bold)]
    );
    let forded = 0;
    while (!settled(b)) {
      Battles.tick(b);
      for (const battalion of b.battalions) {
        if (battalion.status !== "ready" || battalion.action === "flee") continue;
        const node = Battlefields.nodeAt(b.field, battalion.x, battalion.y);
        if (!b.field.water[node]) continue;
        expect(b.field.ford[node], `${battalion.side} in deep water at tick ${b.tick}`).toBe(1);
        if (battalion.side === "defenders") expect(b.defenders.phase).toBe("pursue"); // they hold the bank till the foe breaks
        forded++;
      }
    }
    expect(forded).toBeGreaterThan(0);
  });

  it("draws nobody up in water it keeps out of", () => {
    const b = onField(field => {
      band(field, "water", 2, [62, 68], [0, ROWS]); // through the defenders' line
      band(field, "water", 0, [62, 68], [28, 32]);
      band(field, "road", 1, [62, 68], [28, 32]);
    });
    for (const battalion of b.battalions)
      expect(b.field.water[Battlefields.nodeAt(b.field, battalion.x, battalion.y)], battalion.key).toBe(0);
  });

  it("fords a river that keeps the sides apart", () => {
    const b = onField(field => band(field, "water", 2, [44, 48], [0, ROWS]), "field", [regiment(1, bold)]);
    const fords = b.field.ford.filter(Boolean).length;
    expect(fords).toBeGreaterThan(0);
    expect(fords).toBeLessThan(4 * 12); // a ford, not the whole river
    Battles.replay(b, []);
    expect(b.attackers.casualties + b.defenders.casualties).toBeGreaterThan(0);
  });

  it("opens a ford where water keeps the sides apart", () => {
    const b = onField(field => band(field, "water", 1, [40, 45], [0, ROWS]), "field", [regiment(1, bold)]);
    const forded = b.field.water.filter((water, node) => !water && node % COLS >= 40 && node % COLS < 45);
    expect(forded.length).toBeGreaterThan(0);
    expect(forded.length).toBeLessThan(5 * ROWS);
    Battles.replay(b, []);
    expect(b.attackers.casualties + b.defenders.casualties).toBeGreaterThan(0);
  });

  /** A cliff from node to node */
  const cliff = (field: Battlefield, from: [number, number], to: [number, number]): void => {
    const at = ([col, row]: [number, number]): [number, number] => [col * field.cell, row * field.cell];
    field.cliffs.push({ a: at(from), b: at(to), height: 20 });
  };

  it("leads troops round a cliff to the foe, and nobody over it", () => {
    const b = onField(field => cliff(field, [45, 0], [45, 45]), "field", [regiment(1, bold)]); // open in the south
    let crossed = 0;
    let before = new Map<number, [number, number]>();
    const mark = (): void => {
      for (const battalion of b.battalions) {
        const from = before.get(battalion.id);
        if (
          from &&
          battalion.status !== "fled" &&
          Battlefields.getCliffsBetween(b.field, from, [battalion.x, battalion.y]).length
        )
          crossed++;
      }
      before = new Map(b.battalions.map(battalion => [battalion.id, [battalion.x, battalion.y]]));
    };
    // every move apart: a step under a cliff's end and a push up past it go round it, not over
    const separate = Movement.separate.bind(Movement);
    const spy = vi.spyOn(Movement, "separate").mockImplementation((battle, battalions) => {
      if (battle === b) mark();
      separate(battle, battalions);
    });
    while (!settled(b)) {
      mark();
      Battles.tick(b);
    }
    mark();
    spy.mockRestore();
    expect(crossed).toBe(0);
    Battles.replay(b, []);
    expect(b.attackers.casualties).toBeGreaterThan(0);
    expect(b.defenders.casualties).toBeGreaterThan(0);
  });

  it("keeps foes either side of a cliff from coming to grips, not from shooting, and fliers from neither", () => {
    const b = Battles.create({
      type: "field",
      name: "Test",
      place: null,
      x: 0,
      y: 0,
      cell: 0,
      axis: 0,
      field: Battlefields.createEmpty(),
      units: [...UNITS, unit("fliers", "aviation", 1)],
      populationScale: 1000,
      attackers: [regiment(1, { infantry: 300, fliers: 100 })],
      defenders: [regiment(2, { archers: 300 })]
    });
    const [x, y] = [b.field.width / 2, b.field.height / 2];
    const of = (name: string): Battalion => b.battalions.find(battalion => battalion.unit === name)!;
    const west = (battalion: Battalion): Battalion => ({ ...battalion, x: x - battalion.depth / 2 - 5, y, facing: 0 });
    const east = (battalion: Battalion): Battalion => ({
      ...battalion,
      x: x + battalion.depth / 2 + 5,
      y,
      facing: Math.PI
    });
    const [infantry, fliers, archers] = [west(of("infantry")), west(of("fliers")), east(of("archers"))];
    expect(Movement.inContact(b, infantry, archers)).toBe(true);
    b.field.cliffs = [{ a: [x, 0], b: [x, b.field.height], height: 20 }];
    expect(Movement.inContact(b, infantry, archers)).toBe(false);
    expect(Movement.inContact(b, fliers, archers)).toBe(true);
    expect(Movement.canShoot(b, archers, infantry)).toBe(true);
  });

  // a walled burg in the middle of a field of 200-men battalions, with a road through it for its gates
  const burg = (field: Battlefield): void => {
    field.roads.push([
      [0, 273],
      [909, 273]
    ]);
    field.burgs.push({ x: 456, y: 273, radius: 64, name: "Burg", group: "city", walled: true, outline: [] });
    Battlefields.raiseWalls(field);
  };
  /** Within the walls: none of them stands between the battalion and the middle of the burg */
  const within = (b: Battle, battalion: Battalion): boolean =>
    Math.hypot(battalion.x - 456, battalion.y - 273) < 82 &&
    !Battlefields.getWallsBetween(b.field, [battalion.x, battalion.y], [456, 273]).length;

  it("raises walls with gates on the roads, and a breach opens them", () => {
    const field = Battlefields.createEmpty();
    burg(field);
    expect(field.walls.filter(wall => wall.gate).length).toBeGreaterThan(1);
    expect(field.walls.some(wall => !wall.gate)).toBe(true);
    expect(Battlefields.getWallsBetween(field, [456, 273], [456, 91]).some(wall => !wall.gate)).toBe(true); // over the wall
    expect(Battlefields.getWallsBetween(field, [456, 273], [273, 273]).every(wall => wall.gate)).toBe(true); // out by the road

    const [wall] = Battlefields.getWallsBetween(field, [456, 273], [456, 91]);
    Battlefields.openBreach(field, 0, [(wall.a[0] + wall.b[0]) / 2, (wall.a[1] + wall.b[1]) / 2]);
    expect(Battlefields.getWallsBetween(field, [456, 273], [456, 91])).toEqual([]);
  });

  it("has a gate battered down open its whole gateway, its rubble in the middle of it", () => {
    const field = Battlefields.createEmpty();
    burg(field);
    const gates = Battlefields.getGates(field, 0);
    const west = gates.filter(wall => wall.a[0] < 456);
    const [one] = west;
    Battlefields.openBreach(field, 0, [(one.a[0] + one.b[0]) / 2, (one.a[1] + one.b[1]) / 2], true);
    expect(Battlefields.getWallsBetween(field, [456, 273], [273, 273])).toEqual([]); // nothing left of it, jambs neither
    expect(Battlefields.getGates(field, 0).length).toBe(gates.length - west.length);
    const [gap] = field.breaches;
    expect(Math.abs(gap.y - 273)).toBeLessThan(field.cell); // where the road comes in
  });

  it("draws the defenders of a siege up within the walls", () => {
    const b = onField(burg, "siege");
    expect(b.field.held).toBe(0);
    for (const battalion of b.battalions)
      expect(within(b, battalion), battalion.key).toBe(battalion.side === "defenders");
  });

  it("keeps the besiegers out of the walls till they storm them", () => {
    const b = onField(burg, "siege", [regiment(1, { infantry: 3000, archers: 400 })]); // enough to carry the walls
    for (let i = 0; i < 60; i++) {
      Battles.tick(b);
      if (b.attackers.phase === "storming" || b.attackers.phase === "looting") break;
      for (const battalion of b.battalions.filter(battalion => battalion.side === "attackers"))
        expect(within(b, battalion), `${battalion.key} at tick ${b.tick}`).toBe(false); // the garrison may sally out
    }

    Battles.intervene(b, { tick: b.tick, kind: "order", side: "attackers", order: "attack" });
    let stormed = false;
    for (let i = 0; i < 240 && !b.result && !stormed; i++) {
      Battles.tick(b);
      stormed = b.battalions.some(
        battalion => battalion.side === "attackers" && battalion.status === "ready" && within(b, battalion)
      );
    }
    expect(stormed).toBe(true);
    Battles.replay(b, []);
    expect(b.attackers.casualties).toBeGreaterThan(0);
    expect(b.defenders.casualties).toBeGreaterThan(0);
  });

  it("has foot storm over the walls on ladders, riders get in by a breach only, and gates stay shut", () => {
    const storm = (troops: Record<string, number>, breach: boolean): { b: Battle; rodeIn: boolean } => {
      const b = onField(burg, "siege", [regiment(1, troops)]);
      if (breach) {
        const [wall] = Battlefields.getWallsBetween(b.field, [456, 273], [456, 91]);
        Battlefields.openBreach(b.field, 0, [(wall.a[0] + wall.b[0]) / 2, (wall.a[1] + wall.b[1]) / 2]);
        Movement.forgetWays(b.field);
      }
      Battles.intervene(b, { tick: b.tick, kind: "order", side: "attackers", order: "attack" });
      let rodeIn = false;
      for (let i = 0; i < 300 && !b.result; i++) {
        Battles.tick(b);
        const riders = b.battalions.filter(battalion => battalion.side === "attackers" && battalion.kind === "mounted");
        if (riders.some(battalion => within(b, battalion))) rodeIn = true;
      }
      return { b, rodeIn };
    };
    const foot = storm({ infantry: 3000 }, false); // too many for the garrison to hold every stretch
    expect(foot.b.field.ladders.some(ladders => ladders.raised >= 1)).toBe(true);
    const shut = storm({ infantry: 1200, cavalry: 1200 }, false);
    expect(shut.rodeIn).toBe(false);
    const breached = storm({ cavalry: 2400 }, true);
    expect(breached.b.field.ladders).toEqual([]);
    expect(breached.rodeIn).toBe(true);
  });

  it("keeps stormers in the burg once over the walls, and riders off them with no breach", () => {
    const b = onField(burg, "siege", [regiment(1, { infantry: 2400, cavalry: 600 })]);
    Battles.intervene(b, { tick: b.tick, kind: "order", side: "attackers", order: "attack" });
    for (let i = 0; i < 120 && b.attackers.phase !== "storming"; i++) Battles.tick(b);
    expect(b.attackers.phase).toBe("storming");
    const stormer = b.battalions.find(
      battalion =>
        battalion.side === "attackers" &&
        battalion.kind === "melee" &&
        battalion.status === "ready" &&
        !battalion.order.sent
    )!;
    [stormer.x, stormer.y] = [456, 273]; // got in: with no foe to go for it goes on into the streets, not back to its place
    Generals.command(b);
    expect(stormer.order.mission).toBe("hunt");
    expect(within(b, { ...stormer, ...stormer.order })).toBe(true);
    const riders = b.battalions.filter(battalion => battalion.side === "attackers" && battalion.kind === "mounted");
    expect(riders.length).toBeGreaterThan(0);
    for (const rider of riders) expect(rider.order.mission).not.toBe("flank"); // no breach to ride in by
  });

  it("lets the garrison out by the gates and nobody through the walls", () => {
    const b = onField(burg, "siege");
    const was = new Map<number, [number, number]>();
    let out = false;
    for (let i = 0; i < 36; i++) {
      if (b.defenders.phase !== "sortie")
        Battles.intervene(b, { tick: b.tick, kind: "order", side: "defenders", order: "attack" });
      for (const battalion of b.battalions) was.set(battalion.id, [battalion.x, battalion.y]);
      Battles.tick(b);
      for (const battalion of b.battalions) {
        // within a tick the way out by a gate may cut the corner of the stretch beside it
        const byGate = (wall: FieldWall): boolean =>
          b.field.walls.some(gate => gate.gate && [gate.a, gate.b].some(end => end === wall.a || end === wall.b));
        const crossed = Battlefields.getWallsBetween(b.field, was.get(battalion.id)!, [battalion.x, battalion.y]);
        expect(
          crossed.every(wall => wall.gate || byGate(wall)),
          `${battalion.key} at tick ${b.tick}`
        ).toBe(true);
        if (battalion.side === "defenders" && !within(b, battalion)) out = true;
      }
    }
    expect(out).toBe(true);
  });

  it("marches through a gate on the level, and climbs only over the walls", () => {
    const field = Battlefields.createEmpty();
    burg(field);
    const gate = field.walls.find(wall => wall.gate)!;
    const [x, y] = [(gate.a[0] + gate.b[0]) / 2, (gate.a[1] + gate.b[1]) / 2];
    const inward = Math.atan2(273 - y, 456 - x);
    expect(Battlefields.getSlope(field, x, y, inward)).toBe(0);
    const wall = field.walls.find(stretch => !stretch.gate && Math.hypot(stretch.a[0] - x, stretch.a[1] - y) > 40)!;
    const [wx, wy] = [(wall.a[0] + wall.b[0]) / 2, (wall.a[1] + wall.b[1]) / 2];
    const up = Math.atan2(273 - wy, 456 - wx);
    expect(Battlefields.getSlope(field, wx, wy, up)).toBe(0); // nobody climbs who cannot cross it
    expect(Battlefields.getSlope(field, wx, wy, up, true)).toBeGreaterThan(0.3);
  });

  it("takes an army through a walled burg by its gates without a jam", () => {
    const field = Battlefields.createEmpty();
    field.roads.push(
      [
        [0, 409],
        [1364, 409]
      ],
      [
        [682, 0],
        [682, 818]
      ]
    );
    field.burgs.push({ x: 682.2, y: 409, radius: 330, name: "Burg", group: "city", walled: true, outline: [] });
    Battlefields.raiseWalls(field);
    const armies = (infantry: number) => [regiment(1, { infantry, archers: infantry * 0.3, cavalry: infantry * 0.2 })];
    const b = Battles.create({
      type: "field",
      name: "Test",
      place: null,
      x: 0,
      y: 0,
      cell: 0,
      axis: 1.2,
      field,
      units: UNITS,
      populationScale: 1000,
      attackers: armies(4000),
      defenders: armies(3000).map(one => ({ ...one, state: 2 }))
    });
    // held up: off its place, with no foe near, and not a sixth of a front further in two rounds
    const front = b.field.front;
    const trail = new Map<number, [number, number][]>();
    const held = new Map<number, number>();
    let longest = 0;
    while (!b.result && b.tick < 600) {
      Battles.tick(b);
      for (const battalion of b.battalions) {
        const last = [...(trail.get(battalion.id) ?? []), [battalion.x, battalion.y] as [number, number]].slice(
          -ROUND_TICKS * 2
        );
        trail.set(battalion.id, last);
        const away = Math.hypot(battalion.order.x - battalion.x, battalion.order.y - battalion.y) > 0.3 * front;
        const foe = b.battalions.some(
          other =>
            other.side !== battalion.side &&
            other.status === "ready" &&
            Math.hypot(other.x - battalion.x, other.y - battalion.y) < 3 * front
        );
        const still =
          last.length === ROUND_TICKS * 2 && Math.hypot(battalion.x - last[0][0], battalion.y - last[0][1]) < front / 6;
        const stuck = battalion.status === "ready" && (battalion.action === "move" || battalion.action === "hold");
        held.set(battalion.id, stuck && away && !foe && still ? (held.get(battalion.id) ?? 0) + 1 : 0);
        longest = Math.max(longest, held.get(battalion.id)!);
      }
    }
    expect(b.result).not.toBeNull();
    expect(longest).toBeLessThan(ROUND_TICKS * 4);
  });
});

describe("battle works", () => {
  const of = (b: Battle, side: Side): Battalion[] => b.battalions.filter(battalion => battalion.side === side);
  const builders = (b: Battle, side: Side): Battalion[] =>
    of(b, side)
      .filter(battalion => Works.isBuilder(b, battalion))
      .sort((x, y) => x.order.across - y.order.across);
  const worksOf = (b: Battle, side: Side): FieldWork[] => b.field.works.filter(work => work.side === side);
  const ticks = (b: Battle, count: number): void => {
    for (let i = 0; i < count && !b.result; i++) Battles.tick(b);
  };
  const dig = (b: Battle, side: Side): void => Battles.intervene(b, { tick: 0, kind: "dig", side, on: true });
  const order = (b: Battle, side: Side, command: "hold" | "fortify" | "attack" | "defend" | "skirmish"): void =>
    Battles.intervene(b, { tick: b.tick, kind: "order", side, order: command });
  /** A stretch laid by hand before the battalion's place, finished or not, moved along its line by shares of it */
  const lay = (b: Battle, battalion: Battalion, kind: WorkKind, done = 1, shift = 0): FieldWork => {
    const [a, c] = Works.getStretchLine(b, battalion);
    const [dx, dy] = [(c[0] - a[0]) * shift, (c[1] - a[1]) * shift];
    const work: FieldWork = {
      a: [a[0] + dx, a[1] + dy],
      b: [c[0] + dx, c[1] + dy],
      kind,
      side: battalion.side,
      builder: null,
      done,
      up: done >= 1,
      harm: 0
    };
    b.field.works.push(work);
    Movement.forgetWays(b.field);
    return work;
  };
  const inside = ([x, y]: [number, number], works: FieldWork[]): boolean => {
    let within = false;
    for (const { a, b } of works)
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) within = !within;
    return within;
  };
  const noRiders = { infantry: 2400, archers: 900 };
  const big = { infantry: 2400, archers: 900, cavalry: 600 };
  const ARTILLERY = unit("artillery", "machinery", 6);
  const walled = (): Battlefield => {
    const field = Battlefields.createEmpty();
    field.roads.push([
      [0, 409],
      [1364, 409]
    ]);
    field.burgs.push({ x: 682.2, y: 409, radius: 95, name: "Burg", group: "city", walled: true, outline: [] });
    Battlefields.raiseWalls(field);
    return field;
  };
  const setup = (
    type: BattleType,
    attackers: Record<string, number>,
    defenders: Record<string, number>,
    field = Battlefields.createEmpty()
  ): Battle =>
    Battles.create({
      type,
      name: "Test",
      place: null,
      x: 0,
      y: 0,
      cell: 0,
      axis: 0,
      field,
      units: [...UNITS, ARTILLERY],
      populationScale: 1000,
      attackers: [regiment(1, attackers)],
      defenders: [regiment(2, defenders)]
    });

  it("rings a Wagenburg dragged by hand where it stands now", () => {
    const b = battle([regiment(1, { infantry: 900, archers: 300, cavalry: 1600 })], [regiment(2, noRiders)]);
    Battles.intervene(b, { tick: 0, kind: "tactic", side: "defenders", tactic: "wagenburg" });
    dig(b, "defenders");
    const span = (): number => {
      const ends = worksOf(b, "defenders").flatMap(work => [work.a, work.b]);
      return Math.max(...ends.map(([x]) => x)) - Math.min(...ends.map(([x]) => x));
    };
    const before = span();
    const { plan } = b.defenders;
    const [dx, dy] = [b.field.width * 0.2 - plan.x, b.field.height * 0.2 - plan.y]; // off into a corner of the field
    for (const battalion of of(b, "defenders"))
      Battles.intervene(b, {
        tick: 0,
        kind: "move",
        battalion: battalion.key,
        x: battalion.x + dx,
        y: battalion.y + dy
      });
    const wagons = worksOf(b, "defenders");
    for (const work of wagons) expect(wagons.filter(other => other.a === work.b)).toHaveLength(1);
    for (const battalion of of(b, "defenders"))
      expect(inside([battalion.x, battalion.y], wagons), battalion.key).toBe(true);
    expect(span()).toBeLessThan(before * 1.2); // the ring follows the troops, not the spot they were drawn up on
  });

  it("has a battalion stop building when a foe comes near, fight, and take the work up again once it is gone", () => {
    const b = battle([regiment(1, noRiders)], [regiment(2, { infantry: 2000, archers: 700 })]);
    order(b, "attackers", "hold");
    order(b, "defenders", "fortify");
    b.planned = true;
    ticks(b, 12);
    const builder = builders(b, "defenders")[1];
    const work = Works.findStretch(b, builder)!;
    expect([work.kind, builder.action]).toEqual(["ditch", "build"]);
    const begun = work.done;
    expect(begun).toBeGreaterThan(0.08);
    const foe = of(b, "attackers").find(battalion => battalion.kind === "melee")!;
    const camp = [foe.x, foe.y];
    const { x, y, facing } = builder.order;
    Battles.intervene(b, {
      tick: b.tick,
      kind: "move",
      battalion: foe.key,
      x: x + Math.cos(facing) * 50,
      y: y + Math.sin(facing) * 50
    });
    let fought = false;
    for (let i = 0; i < ROUND_TICKS; i++) {
      Battles.tick(b);
      expect(builder.action).not.toBe("build");
      fought ||= builder.action === "fight";
    }
    expect(fought).toBe(true);
    expect(work.done).toBe(begun); // the work is kept
    Battles.intervene(b, { tick: b.tick, kind: "move", battalion: foe.key, x: camp[0], y: camp[1] });
    ticks(b, ROUND_TICKS * 2);
    expect(builder.action).toBe("build");
    expect(work.done).toBeGreaterThan(begun);
    expect(Works.findStretch(b, builder)).toBe(work);
  });

  it("has a charge over a ditch strike with no impetus, and as on open ground round its end or over half a ditch", () => {
    const charge = (work: "none" | "half" | "ditch" | "end"): { impetus: number; losses: number } => {
      const b = Battles.create({
        type: "field",
        name: "Test",
        place: null,
        x: 0,
        y: 0,
        cell: 0,
        axis: 0,
        field: Battlefields.createEmpty(),
        units: [unit("foot", "melee", 1), { ...unit("infantry", "melee", 1), morale: 10 }], // steady: it stands whatever comes
        populationScale: 1000,
        attackers: [regiment(1, { foot: 100 })],
        defenders: [regiment(2, { infantry: 100 })]
      });
      const [attacker, defender] = b.battalions;
      Battles.intervene(b, { tick: 0, kind: "move", battalion: attacker.key, x: defender.x - 136, y: defender.y });
      Battles.intervene(b, { tick: 0, kind: "order", side: "attackers", order: "attack" }); // head on at it
      Battles.intervene(b, { tick: 0, kind: "order", side: "defenders", order: "defend" });
      Battles.plan(b);
      const target = b.battalions.find(battalion => battalion.side === "defenders")!;
      if (work !== "none") lay(b, target, "ditch", work === "half" ? 0.5 : 1, work === "end" ? 1 : 0);
      while (!b.result && !b.battalions.some(battalion => battalion.action === "fight")) Battles.tick(b);
      const impetus = b.battalions.find(battalion => battalion.side === "attackers")!.impetus;
      const fallen = (): number => target.initial - target.troops + target.harm; // to the fraction of a man
      const before = fallen();
      ticks(b, ROUND_TICKS);
      return { impetus, losses: fallen() - before };
    };
    const open = charge("none");
    expect(open.impetus).toBeGreaterThan(1.4); // foot at the charge
    expect(charge("half")).toEqual(open); // a half-built work gives nothing
    expect(charge("end")).toEqual(open); // nor one that is not between them
    const ditch = charge("ditch");
    expect(ditch.impetus).toBe(1);
    expect(ditch.losses).toBeLessThan(open.losses);
  });

  it("keeps riders off a line over its stakes, under the fire of its shooters", () => {
    const b = battle([regiment(1, { infantry: 600, cavalry: 1500 })], [regiment(2, { ...big, cavalry: 900 })]);
    order(b, "attackers", "attack");
    // the horse right before the middle of the line
    const middle = builders(b, "defenders")[2];
    const { x, y, facing } = middle.order;
    for (const [i, rider] of of(b, "attackers")
      .filter(battalion => battalion.kind === "mounted")
      .slice(0, 2)
      .entries()) {
      const aside = (i - 0.5) * 80;
      Battles.intervene(b, {
        tick: 0,
        kind: "move",
        battalion: rider.key,
        x: x + Math.cos(facing) * 50 - Math.sin(facing) * aside,
        y: y + Math.sin(facing) * 50 + Math.cos(facing) * aside
      });
    }
    for (const battalion of builders(b, "defenders")) lay(b, battalion, "stakes"); // no time for wagons
    b.planned = true;
    let before = false;
    let shot = false;
    for (let i = 0; i < ROUND_TICKS * 6 && !b.result; i++) {
      Battles.tick(b);
      for (const rider of of(b, "attackers").filter(
        battalion => battalion.kind === "mounted" && battalion.status === "ready"
      )) {
        if (rider.action === "fight") {
          const foe = b.battalions[rider.target!];
          expect(Battlefields.getWorksBetween(b.field, [rider.x, rider.y], [foe.x, foe.y], foe.side)).toEqual([]);
        }
        // close enough to fight, but for the stakes between
        before ||= of(b, "defenders").some(
          foe =>
            foe.status === "ready" &&
            Movement.getGap(rider, foe)[0] <= CONTACT &&
            Battlefields.getWorksBetween(b.field, [rider.x, rider.y], [foe.x, foe.y], foe.side).length > 0
        );
      }
      shot ||= of(b, "defenders").some(
        battalion => battalion.action === "shoot" && b.battalions[battalion.target!].kind === "mounted"
      );
    }
    expect(before).toBe(true); // it stood before the stakes
    expect(shot).toBe(true);
  });

  it("lets a side pass its own works anywhere, and stops its foes at its wagons", () => {
    const b = battle([regiment(1, even)], [regiment(2, even)]);
    b.planned = true;
    const own = builders(b, "defenders")[0];
    const { x, y, facing } = own.order;
    const [cos, sin] = [Math.cos(facing), Math.sin(facing)];
    /** How far the battalion gets in a few steps forward from where it stands */
    const walk = (battalion: Battalion, angle: number): number => {
      const walker = { ...battalion };
      for (let i = 0; i < 6; i++) Movement.step(b, walker, Math.cos(angle), Math.sin(angle), Infinity, []);
      return Math.hypot(walker.x - battalion.x, walker.y - battalion.y);
    };
    const open = walk(own, facing);
    lay(b, own, "wagons");
    expect(walk(own, facing)).toBe(open); // it went over the wagons as if they were not there
    expect(open).toBeGreaterThan(own.depth / 2 + 10);
    // a foe a dash before them is stopped at them, its front short of the line
    const foe = { ...of(b, "attackers")[0], x: x + cos * 70, y: y + sin * 70, facing: facing + Math.PI };
    const line = 70 - own.depth / 2 - 6; // from the foe to the wagons
    const got = walk(foe, facing + Math.PI);
    expect(got).toBeLessThan(line - foe.depth / 2 + 5); // it may slide along them, it does not cross
    expect(got).toBeGreaterThan(line - foe.depth / 2 - 12);
  });

  it("starts a side dug in behind finished works, laid anew before battalions moved by hand and on a reset", () => {
    const b = battle([regiment(1, even)], [regiment(2, even)]);
    expect([Generals.isDugIn(b, "attackers"), Generals.isDugIn(b, "defenders")]).toEqual([false, false]); // a field battle has no time for it
    dig(b, "defenders");
    expect(worksOf(b, "defenders")).toHaveLength(builders(b, "defenders").length + 4); // wagons, turned back at the ends
    expect(worksOf(b, "defenders").every(work => work.kind === "wagons" && work.up && work.done === 1)).toBe(true);
    expect(b.log.at(-1)).toEqual({ tick: 0, event: "dig", side: "defenders", params: { on: "true" } });

    const moved = builders(b, "defenders")[0];
    const [x, y] = [moved.x + 100, moved.y];
    Battles.intervene(b, { tick: 0, kind: "move", battalion: moved.key, x, y });
    const there = b.battalions.find(battalion => battalion.key === moved.key)!;
    expect([there.x, there.y]).toEqual([x, y]);
    expect(Works.findStretch(b, there)?.up).toBe(true);
    Battles.resetDeployment(b);
    const back = b.battalions.find(battalion => battalion.key === moved.key)!;
    expect(back.x).toBeLessThan(x - 50);
    expect(Works.findStretch(b, back)?.up).toBe(true);
    expect(worksOf(b, "defenders")).toHaveLength(builders(b, "defenders").length + 4);

    // besiegers who ring a burg in stand behind their lines, and defenders ready for a landing behind works on the shore;
    // set by hand, it holds either way
    const siege = setup("siege", { infantry: 4400, archers: 800 }, { infantry: 900, archers: 600 }, walled());
    expect(siege.attackers.plan.tactic).toBe("ring");
    const lines = worksOf(siege, "attackers");
    expect(lines.length).toBeGreaterThan(4);
    const burg = siege.field.burgs[0];
    for (const work of lines) {
      const [mx, my] = [(work.a[0] + work.b[0]) / 2, (work.a[1] + work.b[1]) / 2];
      const front: [number, number] = [work.b[1] - work.a[1], work.a[0] - work.b[0]]; // on the left of a → b
      expect(front[0] * (burg.x - mx) + front[1] * (burg.y - my)).toBeGreaterThan(0); // facing the walls
    }
    Battles.intervene(siege, { tick: 0, kind: "dig", side: "attackers", on: false });
    expect(worksOf(siege, "attackers")).toEqual([]);
    const field = Battlefields.createEmpty();
    for (let row = 0; row < ROWS; row++) for (let col = 0; col < 30; col++) field.water[row * COLS + col] = 1;
    const landing = setup("landing", big, big, field);
    expect(worksOf(landing, "defenders").length).toBeGreaterThan(3);
  });

  it("replays a battle with works the same, the interventions with it", () => {
    const live = battle([regiment(1, even)], [regiment(2, even)]);
    dig(live, "defenders");
    ticks(live, 12);
    order(live, "attackers", "fortify");
    while (!live.result) Battles.tick(live);
    expect(live.log.some(entry => entry.event === "ordered" && entry.params!.order === "fortify")).toBe(true);
    expect(live.field.works.some(work => work.side === "attackers")).toBe(true);
    const again = battle([regiment(1, even)], [regiment(2, even)]);
    Battles.replay(again, live.interventions);
    expect(again.battalions).toEqual(live.battalions);
    expect(again.field.works).toEqual(live.field.works);
    expect(again.log).toEqual(live.log);
  });

  it("shuts the way over stakes to the foe's riders only, leaving their ends open", () => {
    const b = battle([regiment(1, even)], [regiment(2, even)]);
    b.planned = true;
    const height = b.field.height;
    b.field.works.push({
      a: [455, height * 0.2],
      b: [455, height * 0.8],
      kind: "stakes",
      side: "defenders",
      builder: null,
      done: 1,
      up: true,
      harm: 0
    });
    Movement.forgetWays(b.field);
    const at = (side: Side, kind: Battalion["kind"]): Battalion => ({
      ...b.battalions.find(battalion => battalion.side === side && battalion.kind === kind)!,
      x: 400,
      y: height / 2
    });
    const to = { x: 510, y: height / 2 };
    expect(Movement.getDistance(b, at("attackers", "melee"), to)).toBe(110); // foot go over them
    expect(Movement.getDistance(b, at("defenders", "mounted"), to)).toBe(110); // and riders of their own side
    const round = Movement.getDistance(b, at("attackers", "mounted"), to);
    expect(round).toBeGreaterThan(110 * 2.5); // the foe's riders go round an end
    expect(round).toBeLessThan(Infinity);
  });

  it("lets the riders of a wagon fort fight foot over its wagons, and keeps the foe's riders off them", () => {
    const b = battle([regiment(1, even)], [regiment(2, even)]);
    b.planned = true;
    const holder = builders(b, "defenders")[0];
    lay(b, holder, "wagons");
    const { x, y, facing } = holder.order;
    const [cos, sin] = [Math.cos(facing), Math.sin(facing)];
    const at = (side: Side, kind: Battalion["kind"], ahead: number): Battalion => ({
      ...b.battalions.find(battalion => battalion.side === side && battalion.kind === kind)!,
      x: x + cos * ahead,
      y: y + sin * ahead,
      facing
    });
    // a battalion of each side either side of the wagons, close enough to fight
    const gap = holder.depth + 10; // the wagons 6 m before the holders, 10 m between the two
    expect(Movement.inContact(b, at("defenders", "mounted", 0), at("attackers", "melee", gap))).toBe(true);
    expect(Movement.inContact(b, at("defenders", "melee", 0), at("attackers", "melee", gap))).toBe(true);
    expect(Movement.inContact(b, at("defenders", "melee", 0), at("attackers", "mounted", gap))).toBe(false);
  });

  it("stops counting as digging a ditch left half built when its side goes over to the attack", () => {
    const b = battle([regiment(1, noRiders)], [regiment(2, { infantry: 2000, archers: 700 })]);
    order(b, "attackers", "hold");
    order(b, "defenders", "fortify");
    b.planned = true;
    ticks(b, ROUND_TICKS * 2);
    expect(Works.isDigging(b, "defenders")).toBe(true);
    order(b, "defenders", "attack");
    ticks(b, ROUND_TICKS);
    expect(worksOf(b, "defenders").some(work => !work.up)).toBe(true); // left behind
    expect(Works.isDigging(b, "defenders")).toBe(false);
  });

  it("has a Wagenburg left with too few battalions on its ring for wagons give up fortifying", () => {
    const b = battle([regiment(1, { infantry: 900, archers: 300, cavalry: 1600 })], [regiment(2, noRiders)]);
    expect(b.defenders.plan.tactic).toBe("wagenburg");
    b.planned = true;
    for (const battalion of of(b, "defenders")
      .filter(battalion => battalion.order.rank === 0)
      .slice(2))
      battalion.status = "destroyed";
    Battles.tick(b);
    expect(worksOf(b, "defenders")).toEqual([]);
    expect(b.defenders.plan.fortify).toBe(false);
    expect(Generals.getCommands(b)[1]).not.toBe("fortify");
  });

  it("has engines of a side that runs leave the foe's wagons be", () => {
    const b = setup("field", { infantry: 900, cavalry: 1600, artillery: 40 }, noRiders);
    b.planned = true;
    const standing = (): boolean =>
      worksOf(b, "defenders").length > 0 && worksOf(b, "defenders").every(work => work.up);
    while (!standing()) Battles.tick(b); // the wagons stand
    const wagons = worksOf(b, "defenders");
    expect(wagons.every(work => work.up)).toBe(true);
    // the engines as near the ring as can be
    const [work] = wagons;
    for (const engine of of(b, "attackers").filter(battalion => battalion.kind === "machinery"))
      [engine.x, engine.y] = [(work.a[0] + work.b[0]) / 2 - 100, (work.a[1] + work.b[1]) / 2];
    b.attackers.phase = "retreat";
    expect(Works.breakWagons(b)).toBe(false);
    expect(wagons.every(wagon => wagon.harm === 0)).toBe(true);
    b.attackers.phase = "melee";
    Works.breakWagons(b);
    expect(wagons.some(wagon => wagon.harm > 0)).toBe(true);
  });
});

describe("battle settings", () => {
  const big = [regiment(1, { infantry: 9000 })];
  const settings = (change: Partial<BattleSettings>): BattleSettings => ({ ...DEFAULT_BATTLE_SETTINGS, ...change });

  it("takes the defaults when set up without them", () => {
    expect(battle([regiment(1, even)], [regiment(2, even)]).settings).toEqual(DEFAULT_BATTLE_SETTINGS);
  });

  it("splits the troops into fewer battalions when fewer are allowed", () => {
    const battalions = (most: number): number =>
      battle(big, [regiment(2, even)], "field", 0, settings({ maxBattalions: most })).battalions.length;
    expect(battalions(10)).toBeLessThan(battalions(40));
  });

  it("ends sooner when the longest battle is shorter", () => {
    const b = run(battle([regiment(1, even)], [regiment(2, even)], "field", 0, settings({ maxRounds: 6 })));
    expect(b.tick).toBe(6 * ROUND_TICKS);
    expect(run(battle([regiment(1, even)], [regiment(2, even)])).tick).toBeGreaterThan(6 * ROUND_TICKS);
  });

  it("replays a battle set up with other numbers the same", () => {
    const other = settings({ lullRounds: 4, orderRounds: 3, planTicks: 120 });
    const live = battle([regiment(1, even)], [regiment(2, even)], "field", 0, other);
    for (let i = 0; i < 12; i++) Battles.tick(live);
    Battles.intervene(live, { tick: live.tick, kind: "order", side: "defenders", order: "hold" });
    while (!live.result) Battles.tick(live);
    const again = battle([regiment(1, even)], [regiment(2, even)], "field", 0, other);
    Battles.replay(again, live.interventions);
    expect(again.log).toEqual(live.log);
    expect(again.result).toEqual(live.result);
  });

  it("logs the first clash and a side broken", () => {
    const b = run(battle([regiment(1, { infantry: 1800, archers: 600, cavalry: 300 })], [regiment(2, even)]));
    expect(b.log.filter(entry => entry.event === "clash")).toHaveLength(1);
    expect(b.log.some(entry => entry.event === "broken" && entry.side === "defenders")).toBe(true);
  });
});

describe("a bombardment", () => {
  it("has troops ashore neither come to grips with ships nor take one", () => {
    const field = Battlefields.createEmpty();
    for (let row = 0; row < ROWS; row++) for (let col = 0; col < 30; col++) field.water[row * COLS + col] = 1;
    const b = Battles.create({
      type: "bombardment",
      name: "Test",
      place: null,
      x: 0,
      y: 0,
      cell: 0,
      axis: 0,
      field,
      units: getDefaultMilitaryUnits(),
      populationScale: 1000,
      attackers: [regiment(1, { fleet: 12 })],
      defenders: [regiment(2, { infantry: 1200, archers: 450, cavalry: 300 })]
    });
    const isShip = (battalion: Battalion): boolean => battalion.type === "naval";
    while (!b.result) {
      Battles.tick(b);
      for (const battalion of b.battalions) {
        if (battalion.action === "fight") expect(isShip(battalion)).toBe(isShip(b.battalions[battalion.target!]));
        if (isShip(battalion)) expect(battalion.status).not.toBe("surrendered");
      }
    }
    expect(b.attackers.captured).toBe(0);
  });

  it("comes at the shore from the water whichever way the fleet came, and leaves nobody drawn up on land", () => {
    const field = Battlefields.createEmpty();
    for (let row = 0; row < ROWS; row++) for (let col = 0; col < 30; col++) field.water[row * COLS + col] = 1;
    const b = Battles.create({
      type: "bombardment",
      name: "Test",
      place: null,
      x: 0,
      y: 0,
      cell: 0,
      axis: Math.PI, // the way from where the fleet lay leads over the land
      field,
      units: [...UNITS, unit("ships", "naval", 5)],
      populationScale: 1000,
      attackers: [regiment(1, { ships: 200 })],
      defenders: [regiment(2, { infantry: 1200, archers: 600 })]
    });
    expect(Math.abs(b.axis)).toBeLessThan(0.2); // from the sea in the west onto the land
    for (const battalion of b.battalions)
      expect(Battlefields.terrainAt(b.field, battalion.x, battalion.y).water).toBe(
        battalion.side === "attackers" ? 1 : 0
      );
  });
});

describe("battalion tasks", () => {
  const started = (): Battle => {
    const b = battle([regiment(1, even)], [regiment(2, even)]);
    Battles.tick(b);
    return b;
  };
  const task = (b: Battle, battalions: Battalion[], kind: TaskKind, x: number, y: number, target?: Battalion) =>
    Battles.intervene(b, {
      tick: b.tick,
      kind: "task",
      battalions: battalions.map(battalion => battalion.key),
      task: kind,
      x,
      y,
      target: target?.key ?? null
    });
  const own = (b: Battle, unit: string): Battalion[] =>
    b.battalions.filter(battalion => battalion.side === "attackers" && battalion.unit === unit);

  it("has a battalion told by hand to fight as its side withdraws fight on till it breaks", () => {
    const b = battle([regiment(1, even)], [regiment(2, even)]);
    for (let i = 0; i < ROUND_TICKS * 2; i++) Battles.tick(b);
    Battles.intervene(b, { tick: b.tick, kind: "order", side: "attackers", order: "retreat" });
    const [stays, ...rest] = own(b, "infantry");
    const foe = b.battalions.find(battalion => battalion.side === "defenders")!;
    task(b, [stays], "attack", foe.x, foe.y, foe);
    for (let i = 0; i < ROUND_TICKS * (b.settings.orderRounds + 2); i++) {
      Battles.tick(b);
      if (stays.status !== "ready") break;
      Object.assign(stays, { morale: 100 }); // not broken by the odds meanwhile
      expect(stays.action).not.toBe("flee");
    }
    expect([
      stays.byHand.task,
      rest.every(battalion => battalion.status !== "ready" || battalion.action === "flee")
    ]).toEqual([null, true]);
    Object.assign(stays, { morale: 0 });
    Battles.tick(b);
    expect(["routed", "surrendered"]).toContain(stays.status); // at grips with no way out it gives itself up
    expect(stays.byHand.stays).toBe(false);
  });

  it("is not given before the start: there troops are placed by hand", () => {
    const b = battle([regiment(1, even)], [regiment(2, even)]);
    task(b, own(b, "infantry"), "move", 100, 100);
    expect(b.battalions.every(battalion => battalion.byHand.task === null)).toBe(true);
  });

  it("sends battalions to a point in the order they stood in, and keeps them there", () => {
    const b = started();
    const sent = own(b, "infantry").slice(0, 2);
    const apart = [sent[1].x - sent[0].x, sent[1].y - sent[0].y];
    const [x, y] = [sent[0].x - 60, sent[0].y];
    task(b, sent, "move", x, y);
    expect(b.log.at(-1)).toMatchObject({ event: "task", side: "attackers", params: { task: "move", count: "2" } });
    const goals = sent.map(battalion => [battalion.byHand.task!.x, battalion.byHand.task!.y]);
    expect(goals[1][0] - goals[0][0]).toBeCloseTo(apart[0]);
    expect(goals[1][1] - goals[0][1]).toBeCloseTo(apart[1]);
    for (let i = 0; i < 20; i++) Battles.tick(b);
    for (const [i, battalion] of sent.entries()) {
      expect(battalion.byHand.task?.kind).toBe("move");
      expect(Math.hypot(battalion.x - goals[i][0], battalion.y - goals[i][1])).toBeLessThan(b.field.front);
    }
  });

  it("sends a battalion at the foe pointed at, and drops the task once the foe is gone", () => {
    const b = started();
    const [battalion] = own(b, "infantry");
    const foe = b.battalions.find(other => other.side === "defenders")!;
    task(b, [battalion], "attack", foe.x, foe.y, foe);
    Battles.tick(b);
    expect(battalion.target).toBe(foe.id);
    foe.status = "fled";
    Battles.tick(b);
    expect(battalion.byHand.task).toBe(null);
  });

  it("has a battalion keep by the friend it protects", () => {
    const b = started();
    const [guard, friend] = own(b, "infantry");
    task(b, [guard], "protect", friend.x, friend.y, friend);
    expect(guard.byHand.task).toMatchObject({ kind: "protect", target: friend.id });
    expect(b.log.at(-1)?.params?.target).toBe("infantry 2");
  });

  it("stands its time and no longer", () => {
    const b = started();
    const [battalion] = own(b, "archers");
    task(b, [battalion], "move", battalion.x, battalion.y);
    while (b.round < b.settings.orderRounds && !b.result) Battles.tick(b);
    if (!b.result) Battles.tick(b);
    expect(battalion.byHand.task).toBe(null);
  });

  it("sends a battalion after a broken foe pointed at, not after one in order", () => {
    const b = started();
    const [battalion] = own(b, "cavalry");
    const foe = b.battalions.find(other => other.side === "defenders")!;
    task(b, [battalion], "pursue", foe.x, foe.y, foe);
    expect(battalion.byHand.task).toBe(null);
    foe.status = "routed";
    task(b, [battalion], "attack", foe.x, foe.y, foe);
    expect(battalion.byHand.task).toBe(null);
    task(b, [battalion], "pursue", foe.x, foe.y, foe);
    expect(battalion.byHand.task).toMatchObject({ kind: "pursue", target: foe.id });
    Battles.tick(b);
    expect(battalion.target).toBe(foe.id);
    foe.status = "fled";
    Battles.tick(b);
    expect(battalion.byHand.task).toBe(null);
  });

  it("keeps a battalion told to hold or to defend on its spot", () => {
    const b = started();
    const [held, defended] = own(b, "infantry");
    const spots = [held, defended].map(battalion => [battalion.x, battalion.y]);
    task(b, [held], "hold", 0, 0);
    task(b, [defended], "defend", 0, 0);
    expect(held.byHand.task).toMatchObject({ kind: "hold", x: spots[0][0], y: spots[0][1], target: null });
    expect(b.log.at(-1)?.params).toMatchObject({ task: "defend", count: "1" });
    for (let i = 0; i < 6; i++) Battles.tick(b);
    for (const [i, battalion] of [held, defended].entries())
      expect(Math.hypot(battalion.x - spots[i][0], battalion.y - spots[i][1])).toBeLessThan(b.field.front);
  });

  it("has a battalion told to defend meet a foe that comes near its spot, and one told to hold let it come", () => {
    const b = started();
    const [held, defended] = own(b, "infantry");
    task(b, [held], "hold", 0, 0);
    task(b, [defended], "defend", 0, 0);
    const foes = b.battalions.filter(other => other.side === "defenders" && other.unit === "infantry");
    for (const [i, battalion] of [held, defended].entries()) {
      const reach = (battalion.depth + foes[i].depth) / 2 + CONTACT * 2; // within a counter-charge, not at grips
      Object.assign(foes[i], {
        x: battalion.x + Math.cos(battalion.facing) * reach,
        y: battalion.y + Math.sin(battalion.facing) * reach
      });
    }
    Battles.tick(b);
    expect(defended.target).toBe(foes[1].id);
    expect(held.target).toBe(null);
  });

  it("has a battalion told to fortify build a stretch before its spot", () => {
    const b = started();
    for (const foe of b.battalions.filter(other => other.side === "defenders")) foe.status = "fled"; // nobody comes
    const [battalion] = own(b, "infantry");
    task(b, [battalion], "fortify", 0, 0);
    Battles.tick(b);
    expect(battalion.action).toBe("build");
    const work = b.field.works.find(work => work.builder === battalion.id);
    expect(work && work.kind !== "wagons").toBe(true);
  });

  it("has battalions told to retreat march off, and those told to surrender lay down their arms", () => {
    const b = started();
    const [left, yielded] = own(b, "infantry");
    task(b, [left], "retreat", 0, 0);
    task(b, [yielded], "surrender", 0, 0);
    expect(left.leaving).toBe(true);
    expect(yielded.status).toBe("surrendered");
    expect(b.log.at(-1)?.params?.task).toBe("surrender");
    for (let i = 0; i < ROUND_TICKS * 2; i++) Battles.tick(b);
    expect(yielded.status).toBe("surrendered"); // told to, it takes up no arms again though friends stand by it
  });

  it("has shooters shoot a broken foe in range once no foe in order is, and the broken run on under fire", () => {
    const longbows = { ...unit("longbows", "ranged", 1), range: 300 };
    const b = Battles.create({
      ...{ type: "field", name: "Test", place: null, x: 0, y: 0, cell: 0, axis: 0 },
      ...{ field: Battlefields.createEmpty(), units: [...UNITS, longbows], populationScale: 1000 },
      attackers: [regiment(1, { longbows: 400 })],
      defenders: [regiment(2, { infantry: 400 })]
    });
    Battles.intervene(b, { tick: 0, kind: "order", side: "attackers", order: "hold" });
    Battles.intervene(b, { tick: 0, kind: "order", side: "defenders", order: "hold" });
    Battles.tick(b);
    const shooters = b.battalions.filter(battalion => battalion.side === "attackers");
    const [broken, formed] = b.battalions.filter(battalion => battalion.side === "defenders");
    const [x, y] = [Math.max(...shooters.map(battalion => battalion.x)), shooters[0].y];
    const far = (battalion: Battalion): number =>
      Math.min(...shooters.map(shooter => Math.hypot(shooter.x - battalion.x, shooter.y - battalion.y)));
    // out of the reach that keeps the broken running (4.5 fronts of 40 m), within that of the bows
    Object.assign(broken, { x: x + 250, y, status: "routed", morale: 5 });
    Object.assign(formed, { x: b.field.width - 30, y: b.field.height - 30 });
    Object.assign(formed.order, { x: formed.x, y: formed.y });
    expect(far(broken)).toBeGreaterThan(4.5 * b.field.front);
    expect(far(formed)).toBeGreaterThan(300);
    const before = broken.troops;
    Battles.tick(b);
    expect(shooters.some(battalion => battalion.action === "shoot" && battalion.target === broken.id)).toBe(true);
    expect(broken.action).toBe("hold"); // nobody near: it gathered itself
    Battles.tick(b);
    expect(broken.action).toBe("flee"); // shot at, it runs on
    for (let i = 0; i < ROUND_TICKS && broken.status === "routed"; i++) Battles.tick(b);
    expect(broken.troops).toBeLessThan(before);

    // a foe in order in range comes first
    const [shooter] = shooters;
    Object.assign(broken, { x: shooter.x + 120, y: shooter.y, status: "routed", troops: before });
    Object.assign(formed, { x: shooter.x + 200, y: shooter.y });
    Object.assign(formed.order, { x: formed.x, y: formed.y });
    Battles.tick(b);
    expect(shooter.target).toBe(formed.id);
  });
});

describe("battle review fixes", () => {
  type Inside = {
    shake: (b: Battle, lost: Battalion[], morale: number) => void;
    rehearse: (b: Battle, side: Side, option: object, ticks: number, played: Map<string, object>) => number;
  };
  const inside = Battles as unknown as Inside;

  it("keeps fortune within its most and a die set by hand to a face, so no blow goes below nothing", () => {
    expect(Battles.getFortune(1, 0.5)).toBeCloseTo(Battles.getFortune(1, 0.3));
    expect(Battles.getFortune(0, 0.2)).toBe(Battles.getFortune(1, 0.2));
    expect(Battles.getFortune(9, 0.2)).toBe(Battles.getFortune(6, 0.2));
    expect(Battles.getFortune(2.6, 0.2)).toBe(Battles.getFortune(3, 0.2));

    const b = battle(
      [regiment(1, even)],
      [regiment(2, even)],
      "field",
      0,
      { ...DEFAULT_BATTLE_SETTINGS, fortune: 0.5 },
      7
    );
    Battles.intervene(b, { tick: 0, kind: "die", side: "attackers", die: -3 });
    expect(b.attackers.die).toBe(1);
    while (!b.result) {
      Battles.tick(b);
      for (const battalion of b.battalions) expect(battalion.troops).toBeLessThanOrEqual(battalion.initial);
    }
    expect(b.defenders.casualties).toBeGreaterThan(0);
  });

  it("shoots only at a foe in range once all have moved", () => {
    const armies: Record<string, number>[][] = [
      [
        { infantry: 600, archers: 600, cavalry: 100 },
        { infantry: 900, archers: 300, cavalry: 200 }
      ],
      [{ archers: 900 }, { infantry: 900, cavalry: 300 }]
    ];
    for (const [attackers, defenders] of armies)
      for (const axis of [0, Math.PI / 4, Math.PI / 2]) {
        const b = battle([regiment(1, attackers)], [regiment(2, defenders)], "field", axis);
        while (!b.result) {
          Battles.tick(b);
          for (const battalion of b.battalions)
            if (battalion.action === "shoot")
              expect(Movement.canShoot(b, battalion, b.battalions[battalion.target!])).toBe(true);
        }
      }
  });

  it("gives latecomers the morale of fresh troops, not that of their routed side", () => {
    const b = battle([regiment(1, even)], [regiment(2, { infantry: 2400 })]);
    for (let i = 0; i < 12; i++) Battles.tick(b);
    for (const battalion of b.battalions.filter(battalion => battalion.side === "defenders").slice(1))
      battalion.morale = 10;
    for (let i = 0; i < 7; i++) Battles.tick(b);
    expect(b.defenders.morale).toBeLessThan(15);
    Battles.intervene(b, { tick: b.tick, kind: "add", side: "defenders", regiment: regiment(2, { infantry: 600 }, 5) });
    const fresh = b.battalions.filter(battalion => battalion.regiment === 5);
    for (const battalion of fresh) expect(battalion.morale).toBeGreaterThanOrEqual(50); // the least the odds leave
  });

  it("does not count a regiment marching off as friends or foes at hand", () => {
    const lone = (withdraw: boolean): number => {
      const b = battle(
        [regiment(1, { infantry: 300 })],
        [regiment(2, { infantry: 300 }), regiment(2, { infantry: 600 }, 1)]
      );
      Battles.intervene(b, { tick: 0, kind: "order", side: "attackers", order: "hold" });
      Battles.intervene(b, { tick: 0, kind: "order", side: "defenders", order: "hold" });
      const [own] = b.battalions;
      const near = b.battalions.filter(battalion => battalion.regiment === 1 && battalion.side === "defenders");
      near.forEach((foe, i) => {
        Battles.intervene(b, { tick: 0, kind: "move", battalion: foe.key, x: own.x + 91, y: own.y + (i - 0.5) * 60 });
      });
      while (b.tick < ROUND_TICKS) Battles.tick(b);
      if (withdraw) Battles.intervene(b, { tick: b.tick, kind: "withdraw", state: 2, regiment: 1 }); // just as morale is read
      Battles.tick(b);
      return b.battalions[own.id].morale;
    };
    expect(lone(true)).toBeGreaterThan(lone(false));
  });

  it("settles the morale of losses together, whatever their order", () => {
    const b = battle([regiment(1, { infantry: 600 })], [regiment(2, { infantry: 600 })]);
    const [a1, a2] = b.battalions.filter(battalion => battalion.side === "attackers");
    const [d1] = b.battalions.filter(battalion => battalion.side === "defenders");
    for (const battalion of [a1, a2, d1]) [battalion.x, battalion.y] = [100, 100];
    for (const lost of [
      [a2, d1],
      [d1, a2]
    ]) {
      a1.morale = 97;
      inside.shake(b, lost, 6);
      expect(a1.morale).toBe(97); // a friend lost and a foe lost weigh the same at steadiness 1
    }
  });

  it("ranks holding the field above any difference in losses", () => {
    const b = battle([regiment(1, even)], [regiment(2, even)]);
    const played = new Map<string, { winner: Side | null; lost: Record<Side, number> }>();
    const option = { tactic: null, waits: false, storms: false };
    inside.rehearse(b, "attackers", option, 0, played);
    const [key] = played.keys();
    played.set(key, { winner: "attackers", lost: { attackers: 0.9, defenders: 0 } });
    const won = inside.rehearse(b, "attackers", option, 0, played);
    played.set(key, { winner: null, lost: { attackers: 0, defenders: 0.9 } });
    expect(won).toBeGreaterThan(inside.rehearse(b, "attackers", option, 0, played));
  });

  it("rehearses the orders and morale given by hand before the start, and no moves", () => {
    const b = battle([regiment(1, even)], [regiment(2, even)]);
    const [first] = b.battalions;
    Battles.intervene(b, { tick: 0, kind: "order", side: "attackers", order: "hold" });
    Battles.intervene(b, { tick: 0, kind: "morale", side: "defenders", value: -20 });
    Battles.intervene(b, { tick: 0, kind: "move", battalion: first.key, x: 100, y: 100 });
    const seen: { order: string | null; morale: number; at: [number, number] }[] = [];
    const tick = Battles.tick;
    Battles.tick = (trial: Battle): void => {
      if (trial.rehearsal && !trial.tick) {
        const [own] = trial.battalions;
        const morale = trial.battalions.find(battalion => battalion.side === "defenders")!.morale;
        seen.push({ order: trial.attackers.plan.byHand.order, morale, at: [own.x, own.y] });
      }
      tick.call(Battles, trial);
    };
    try {
      Battles.plan(b);
    } finally {
      Battles.tick = tick;
    }
    expect(seen.length).toBeGreaterThan(0);
    const live = b.battalions.find(battalion => battalion.side === "defenders")!.morale;
    for (const game of seen) {
      expect(game.order).toBe("hold");
      expect(game.morale).toBeCloseTo(live);
      expect(game.at).not.toEqual([100, 100]);
    }
  });
});

describe("battle second review fixes", () => {
  const ARTILLERY = unit("artillery", "machinery", 6);
  const walled = (radius = 95): Battlefield => {
    const field = Battlefields.createEmpty();
    field.roads.push([
      [0, 409],
      [1364, 409]
    ]);
    field.burgs.push({ x: 682.2, y: 409, radius, name: "Burg", group: "city", walled: true, outline: [] });
    Battlefields.raiseWalls(field);
    return field;
  };
  const siege = (attackers: Record<string, number>, defenders: Record<string, number>, field = walled()): Battle =>
    Battles.create({
      type: "siege",
      name: "Test",
      place: "Burg",
      x: 0,
      y: 0,
      cell: 0,
      axis: 0,
      field,
      units: [...UNITS, ARTILLERY],
      populationScale: 1000,
      attackers: [regiment(1, attackers)],
      defenders: [regiment(2, defenders)]
    });
  const near = (b: Battle, battalion: Battalion): number => {
    const burg = b.field.burgs[b.field.held!];
    return Math.hypot(battalion.x - burg.x, battalion.y - burg.y);
  };

  it("has a ring that called its storm off stand round the walls again, not at their foot", () => {
    const b = siege({ infantry: 6400, archers: 800 }, { infantry: 900 });
    Battles.plan(b);
    const ring = new Map(b.battalions.map(battalion => [battalion.id, near(b, battalion)]));
    expect(b.attackers.plan.tactic).toBe("ring");
    while (b.attackers.phase !== "storming" && b.tick < 60) Battles.tick(b);
    expect(b.attackers.phase).toBe("storming");
    Battles.intervene(b, { tick: b.tick, kind: "order", side: "attackers", order: "hold" });
    for (let i = 0; i < ROUND_TICKS * 2; i++) Battles.tick(b);
    expect(b.attackers.phase).toBe("blockade");
    for (const battalion of b.battalions.filter(
      battalion => battalion.side === "attackers" && battalion.kind !== "machinery"
    ))
      expect(Math.hypot(battalion.order.x - b.field.burgs[0].x, battalion.order.y - b.field.burgs[0].y)).toBeCloseTo(
        ring.get(battalion.id)!,
        0
      );
  });

  it("has a garrison of shooters and engines stay on the walls, with nobody to send out", () => {
    const b = run(siege({ infantry: 900, archers: 300, artillery: 40 }, { archers: 1500 }));
    expect(b.log.some(entry => entry.event === "order" && entry.params?.order === "attack")).toBe(false);
    expect(b.raised).toBe(false);
  });

  it("posts latecomers to a garrison within its walls apart, riders in the reserve", () => {
    const b = siege({ infantry: 3000, archers: 600, artillery: 40 }, { infantry: 900, archers: 300 });
    for (let i = 0; i < ROUND_TICKS * 2; i++) Battles.tick(b);
    Battles.intervene(b, {
      tick: b.tick,
      kind: "add",
      side: "defenders",
      regiment: regiment(3, { infantry: 900, cavalry: 300 })
    });
    const late = b.battalions.filter(battalion => battalion.state === 3);
    const spots = new Set(late.map(battalion => `${Math.round(battalion.x)},${Math.round(battalion.y)}`));
    expect(spots.size).toBe(late.length);
    for (const battalion of late) expect(Battlefields.terrainAt(b.field, battalion.x, battalion.y).walled).toBe(1);
    expect(
      late.filter(battalion => battalion.kind === "mounted").every(battalion => battalion.order.role === "reserve")
    ).toBe(true);
  });

  it("stands the garrison of a burg smaller than a node of the grid by its burg", () => {
    const b = siege({ infantry: 30000, artillery: 300 }, { infantry: 2000 }, walled(12));
    for (const battalion of b.battalions.filter(battalion => battalion.side === "defenders"))
      expect(near(b, battalion)).toBeLessThan(b.field.front * 3);
  });

  it("moves a battalion drawn up in the water or a besieger within the walls to the nearest ground, however far", () => {
    const b = siege({ infantry: 2000, archers: 300 }, { infantry: 900 });
    for (let row = 0; row < ROWS; row++) for (let col = 0; col < 38; col++) b.field.water[row * COLS + col] = 1;
    Movement.forgetWays(b.field);
    const [wet, within] = b.battalions.filter(battalion => battalion.side === "attackers");
    [wet.x, wet.y] = [5 * b.field.cell, 30 * b.field.cell]; // dry ground 33 nodes off
    [within.x, within.y] = [b.field.burgs[0].x, b.field.burgs[0].y];
    Generals.settle(b);
    for (const battalion of [wet, within]) {
      const terrain = Battlefields.terrainAt(b.field, battalion.x, battalion.y);
      expect(terrain.water).toBe(0);
      expect(terrain.walled).toBe(0);
    }
  });

  it("marks every node a wall runs through as its foot, however large the nodes", () => {
    const field = walled(300);
    Object.assign(field, BattleScale.getFieldSize(2000));
    Battlefields.raiseWalls(field);
    for (const wall of field.walls)
      for (let t = 0; t <= 1; t += 0.1) {
        const [x, y] = [wall.a[0] + (wall.b[0] - wall.a[0]) * t, wall.a[1] + (wall.b[1] - wall.a[1]) * t];
        expect(field.rampart[Battlefields.nodeAt(field, x, y)]).toBeGreaterThan(0);
      }
  });

  it("reads the cliff's height by where the cliff runs between the nodes, not by the node a point is in", () => {
    const field = Battlefields.createEmpty();
    field.relief = 30;
    field.top = new Array(COLS * ROWS).fill(0);
    field.scarp = new Array(COLS * ROWS).fill(30);
    const [c, r] = [40, 30];
    const high = (r + 1) * COLS + c + 1; // the one high corner of the square: the cliff cuts it off
    field.top[high] = 1;
    field.elevation[high] = 1;
    const at = (dx: number, dy: number): number =>
      Battlefields.getElevation(field, (c + 0.5 + dx) * field.cell, (r + 0.5 + dy) * field.cell, false);
    expect(at(0.6, 0.6)).toBeLessThan(15); // in the high node, but on the foot's side of the cliff
    expect(at(0.85, 0.85)).toBeGreaterThan(15);
  });

  it("has defenders in a flying wedge pick its wing by the attackers in sight, not by where they stood before", () => {
    for (const axis of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const b = Battles.create({
        type: "field",
        name: "Test",
        place: null,
        x: 0,
        y: 0,
        cell: 0,
        axis,
        field: Battlefields.createEmpty(),
        units: getDefaultMilitaryUnits(),
        populationScale: 1000,
        attackers: [regiment(1, { infantry: 1800, cavalry: 900 })],
        defenders: [regiment(2, { infantry: 2400, archers: 600, cavalry: 300 })]
      });
      Battles.intervene(b, { tick: 0, kind: "tactic", side: "defenders", tactic: "flyingWedge" });
      const strike = b.defenders.plan.strike;
      Generals.deploy(b); // drawn up again with the attackers where they stand now
      expect(b.defenders.plan.strike, `axis ${axis}`).toBe(strike);
    }
  });
});
