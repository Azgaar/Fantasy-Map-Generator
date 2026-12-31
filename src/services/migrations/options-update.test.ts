// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import "@/model/political/burgs-generator"; // the burg sets that tell icon references from text
import { GOODS_DATA } from "@/data/goods";
import { Options } from "@/model/options/options-model";
import { Coastline } from "@/model/physical/coastline-generator";
import { getUnitPower } from "@/model/political/military-units";
import { VERSION } from "@/services/versioning";
import type { MilitaryUnit } from "@/types/military";
import { OptionsUpdate } from "./options-update";

beforeEach(() => {
  localStorage.clear();
  options = Options.getDefaultOptions();
});

const seed = (entries: Record<string, string>) => {
  for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
};
const stored = () => JSON.parse(localStorage.getItem("fmg-options") as string);

/** The whole boot path, so an updated value is asserted after the schema has seen it */
const boot = (version: string | null = "1.151.0") => {
  OptionsUpdate.updateStored(version);
  Options.restore();
  return { options, defaults: Options.getDefaultOptions() };
};

const BASE = { icon: "x", name: "legion", rural: 0.2, urban: 0.1, crew: 1, type: "melee", separate: 0 };
const OLD_UNIT = { ...BASE, power: 1 };
const TRAITS = { attack: 1, defense: 1, speed: 4.3, range: 0, morale: 1 }; // a melee unit takes the traits of infantry, scaled to its power
const A_UNIT = { ...BASE, ...TRAITS, icon: "glyph-78" }; // and its icon text becomes a glyph
const A_BURG_GROUP = { name: "My Ports", order: 1, active: true };
const A_LABEL_GROUP = { name: "My States", type: "state", zoom: { min: 2, max: null } };

it("moves the legend positions from the dialog state, once", () => {
  const dragged = { x: 40, y: 40, dragged: true };
  seed({ "fmg-options": "{}", "fmg-dialog-state": JSON.stringify({ legend: { legend: { States: dragged } } }) });
  expect(boot("1.163.0").options.app.legends).toEqual({ States: dragged });

  options.app.legends = {};
  Options.persist();
  expect(boot("1.163.0").options.app.legends).toEqual({});
});

describe("the options kept under keys of their own, before v1.152.0", () => {
  it("leaves a browser that never had them alone", () => {
    seed({ "fmg-options": "{}", "fmg-locks": "{}", preset: "political" });
    OptionsUpdate.updateStored(VERSION);
    expect(Object.keys(localStorage)).toEqual(["fmg-options", "fmg-locks", "preset"]);
    expect(localStorage.getItem("fmg-options")).toBe("{}");
  });

  it("clears them all, adopted and discarded alike", () => {
    seed({ themeColor: "#3366aa", statesNumber: "37", winds: "10,20", presetStyle: "ancient", preset: "political" });
    OptionsUpdate.updateStored("1.151.0");
    expect(Object.keys(localStorage).sort()).toEqual(["fmg-options", "preset"]);
    expect(stored()).toEqual({ app: { ui: { themeColor: "#3366aa" } } });
  });

  it("adopts them whatever version the browser names", () => {
    seed({ themeColor: "#3366aa", military: JSON.stringify([{ ...OLD_UNIT, biomes: "1,2" }]) });
    OptionsUpdate.updateStored(null);
    expect(stored().app.ui.themeColor).toBe("#3366aa");
    expect(stored().map.military.units).toEqual([{ ...A_UNIT, koppen: ["BWh", "BWk"] }]);
  });

  it("drops a set that is not valid JSON without losing the sets beside it", () => {
    seed({ military: JSON.stringify([OLD_UNIT]), "burg-groups": "{not json" });
    OptionsUpdate.updateStored("1.151.0");
    expect(stored().map.military.units).toEqual([A_UNIT]);
    expect(stored().map.burgs).toBeUndefined();
  });

  it("takes only the groups out of the labels wrapper", () => {
    seed({ "options-labels": JSON.stringify({ resizeOnZoom: false, showAll: true, groups: [A_LABEL_GROUP] }) });
    OptionsUpdate.updateStored("1.151.0");
    expect(stored().map.labels).toEqual({ groups: [A_LABEL_GROUP] });
  });

  it("rounds a truncated coastline out from today's defaults", () => {
    seed({ "coastline-settings": JSON.stringify({ minEdge: 4 }) });
    OptionsUpdate.updateStored("1.151.0");
    expect(stored().map.coastline).toEqual({ ...Coastline.getDefaultSettings(), minEdge: 4 });
  });

  it("adopts the preferences and the definition sets", () => {
    seed({
      themeColor: "#3366aa",
      uiSize: "1.7",
      tooltipSize: "22",
      transparency: "30",
      shapeRendering: "geometricPrecision",
      onloadBehavior: "lastSaved",
      emblemShape: "heater",
      autosaveInterval: "5",
      tileCols: "4",
      noReminder: "true",
      military: JSON.stringify([OLD_UNIT]),
      "burg-groups": JSON.stringify([A_BURG_GROUP]),
      "options-labels": JSON.stringify({ groups: [A_LABEL_GROUP] }),
      "options-transports": JSON.stringify([{ i: 99, name: "Sky whale", speed: 30, domain: "air", hoursPerDay: 12 }]),
      "coastline-settings": JSON.stringify({ ...Coastline.getDefaultSettings(), minEdge: 4 }),
      "trade-animation": JSON.stringify({
        displayType: "land",
        concurrent: 99,
        duration: 111,
        landDurationModifier: 9,
        segmentChangePause: 222,
        markerSize: 8
      })
    });

    const { options } = boot();
    expect(options.app.ui.themeColor).toBe("#3366aa");
    expect(options.app.ui.size).toBe(1.7);
    expect(options.app.ui.tooltipSize).toBe(22);
    expect(options.app.ui.transparency).toBe(30);
    expect(options.app.performance.shapeRendering).toBe("geometricPrecision");
    expect(options.app.onLoad).toBe("lastSaved");
    expect(options.app.emblems.shape).toBe("heater");
    expect(options.app.autosave).toEqual({ interval: 5, remind: false });
    expect(options.app.export.tiles.cols).toBe(4);
    expect(options.app.trade.animation.concurrent).toBe(99);
    expect(options.map.military.units).toEqual([A_UNIT]);
    // a set with no default burg group gets one, since `defineGroup` assigns no burg without it
    expect(options.map.burgs.groups).toEqual([{ ...A_BURG_GROUP, isDefault: true }]);
    // a type left with no group of its own draws no labels, so the missing ones come back
    expect(options.map.labels.groups[0]).toEqual(A_LABEL_GROUP);
    expect(new Set(options.map.labels.groups.map(group => group.type))).toEqual(
      new Set(["state", "province", "burg", "river", "route", "added"])
    );
    expect(options.map.transports).toEqual([{ i: 99, name: "Sky whale", speed: 30, domain: "air", hoursPerDay: 12 }]);
    expect(options.map.coastline).toEqual({ ...Coastline.getDefaultSettings(), minEdge: 4 });
  });

  it("leaves the pins, winds and the style preset behind", () => {
    seed({ statesNumber: "37", template: "archipelago", winds: "10,20,30,40,50,60", presetStyle: "ancient" });
    const { options, defaults } = boot();
    expect(options.generation.states.limit).toBe(defaults.generation.states.limit);
    expect(options.generation.template).toBe(defaults.generation.template);
  });

  it("drops the one unrepairable entry of a set, not the set around it", () => {
    seed({
      military: JSON.stringify([OLD_UNIT, { name: "broken" }]),
      "burg-groups": JSON.stringify([A_BURG_GROUP])
    });
    const { options } = boot();
    expect(options.map.military.units).toEqual([A_UNIT]);
    expect(options.map.burgs.groups).toEqual([{ ...A_BURG_GROUP, isDefault: true }]);
  });

  it("converts a comma-separated id filter instead of dropping the whole set", () => {
    seed({ "burg-groups": JSON.stringify([{ ...A_BURG_GROUP, states: "1,2,3" }]) });
    const { options, defaults } = boot();
    expect(options.map.burgs.groups).toEqual([{ ...A_BURG_GROUP, isDefault: true, states: [1, 2, 3] }]);
    expect(options.map.burgs.groups).not.toEqual(defaults.map.burgs.groups);
  });

  it("refuses a set of the wrong type without costing the sets or the preferences beside it", () => {
    seed({
      "burg-groups": JSON.stringify({ not: "an array" }),
      military: JSON.stringify([OLD_UNIT]),
      themeColor: "#3366aa"
    });
    const { options, defaults } = boot();
    expect(options.map.burgs.groups).toEqual(defaults.map.burgs.groups);
    expect(options.map.military.units).toEqual([A_UNIT]);
    expect(options.app.ui.themeColor).toBe("#3366aa");
  });

  it("repairs one bad field of a preference group rather than dropping the group", () => {
    seed({ "trade-animation": JSON.stringify({ concurrent: "many", duration: 111 }) });
    const { options, defaults } = boot();
    expect(options.app.trade.animation.concurrent).toBe(defaults.app.trade.animation.concurrent);
    expect(options.app.trade.animation.duration).toBe(111);
  });

  it("keeps what this browser already stored over what the old keys say", () => {
    seed({
      "fmg-options": JSON.stringify({ app: { ui: { themeColor: "#111111" } } }),
      themeColor: "#3366aa",
      uiSize: "1.7"
    });
    const { options } = boot();
    expect(options.app.ui.themeColor).toBe("#111111"); // stored wins
    expect(options.app.ui.size).toBe(1.7); // the old keys still fill what the stored object lacks
  });

  it("ignores an empty stored value instead of reading it as zero", () => {
    seed({ uiSize: "", speakerVoice: "", themeColor: "" });
    const { options, defaults } = boot();
    expect(options.app.ui.size).toBe(defaults.app.ui.size);
    expect(options.app.ui.themeColor).toBe(defaults.app.ui.themeColor);
  });

  it("ignores a non-numeric value for a numeric preference", () => {
    seed({ tooltipSize: "abc", autosaveInterval: "NaN" });
    const { options, defaults } = boot();
    expect(options.app.ui.tooltipSize).toBe(defaults.app.ui.tooltipSize);
    expect(options.app.autosave.interval).toBe(defaults.app.autosave.interval);
  });
});

describe("the options a browser kept from an older version", () => {
  const kept = (map: Record<string, unknown>) =>
    localStorage.setItem("fmg-options", JSON.stringify({ app: { ui: { size: 1.3 } }, map }));

  it("leaves the options of the current version alone", () => {
    kept({ military: { units: [OLD_UNIT] }, viewOnly: true });
    const before = localStorage.getItem("fmg-options");
    OptionsUpdate.updateStored(VERSION);
    OptionsUpdate.updateStored(null);
    expect(localStorage.getItem("fmg-options")).toBe(before);
  });

  it("gives the same options when the update runs twice", () => {
    kept({ military: { units: [{ ...OLD_UNIT, icon: "⚔️", biomes: [1] }] }, climate: { winds: [0, 90, 0, 90, 0, 90] } });
    OptionsUpdate.updateStored("1.150.0");
    const once = localStorage.getItem("fmg-options");
    OptionsUpdate.updateStored("1.150.0");
    expect(localStorage.getItem("fmg-options")).toBe(once);
  });

  it("turns the unit icons kept before v1.154.0 into references, one custom icon per distinct image", () => {
    const image = "data:image/png;base64,AAAA";
    kept({ military: { units: ["⚔️", image, image].map(icon => ({ ...A_UNIT, icon })) } });
    const { options } = boot("1.153.0");
    expect(options.map.customIcons).toMatchObject([{ kind: "image", content: image }]);
    const [{ id }] = options.map.customIcons;
    expect(options.map.military.units.map(unit => unit.icon)).toEqual(["glyph-2694-fe0f", id, id]);
  });

  it("drops the view-only mark a browser kept before v1.155.0", () => {
    kept({ viewOnly: true });
    expect(boot("1.154.0").options.map.viewOnly).toBeUndefined();
  });

  it("keeps the rest of what the browser stored", () => {
    kept({ military: { units: [OLD_UNIT] } });
    expect(boot("1.158.0").options.app.ui.size).toBe(1.3);
  });
});

describe("the settings of a map made by an older version", () => {
  const unit = (name: string, type: string, power: number) => {
    const military = { units: [{ icon: "x", name, rural: 0, urban: 0, crew: 1, type, separate: 0, power }] };
    OptionsUpdate.updateMap({ military }, "1.158.0");
    return military.units[0] as unknown as MilitaryUnit;
  };

  it("keeps the power of every default unit saved before v1.159.0", () => {
    const old: [string, string, number][] = [
      ["levies", "levies", 0.5],
      ["infantry", "melee", 1],
      ["archers", "ranged", 1],
      ["cavalry", "mounted", 2],
      ["artillery", "machinery", 12],
      ["fleet", "naval", 50]
    ];
    for (const [name, type, power] of old) expect(getUnitPower(unit(name, type, power))).toBeCloseTo(power, 1);
  });

  it("gives a unit the traits of the default unit of its type, else of infantry, in their proportion", () => {
    const riders = unit("Horse archers", "mounted", 3);
    expect(riders).toMatchObject({ speed: 12.6, range: 0, morale: 1.2 });
    expect(riders.attack / riders.defense).toBeCloseTo(1.5 / 1.4, 1);
    expect(unit("Golems", "magical", 2)).toMatchObject({ attack: 2, defense: 2, speed: 4.3, range: 0, morale: 1 });
  });

  it("leaves a unit that has its traits alone, and the units of a newer map", () => {
    const traits = { name: "x", attack: 2, defense: 1, speed: 4.3, range: 0, morale: 1 };
    const military = { units: [{ ...traits, power: 9 }] };
    OptionsUpdate.updateMap({ military }, "1.158.0");
    expect(military.units).toEqual([traits]);

    const newer = { units: [OLD_UNIT] };
    OptionsUpdate.updateMap({ military: newer }, "1.159.0");
    expect(newer.units).toEqual([OLD_UNIT]);
  });

  it("turns biome limits and outputs into Köppen classes", () => {
    const map = {
      military: { units: [{ ...A_UNIT, biomes: [1, 2] }] },
      burgs: { groups: [{ ...A_BURG_GROUP, biomes: "1,2,3" }] },
      goods: [
        { i: 0, name: "Figs", distribution: "biome(1)", biomeOutput: { 1: 0.1 }, multipliers: { biome: { 1: 2 } } },
        { i: 1, name: "Dates", distribution: "biome(1)", biomeOutput: { 1: 0.1 } }
      ]
    };
    OptionsUpdate.updateMap(map, "1.162.1");
    expect(map.military.units[0]).toEqual({ ...A_UNIT, koppen: ["BWh", "BWk"] });
    expect(map.burgs.groups[0]).toEqual({ ...A_BURG_GROUP, koppen: ["Aw", "BWh", "BWk", "BSh"] });
    expect(map.goods[0]).toEqual({
      i: 0,
      name: "Figs",
      distribution: 'koppen("BWh")',
      koppenOutput: { BWh: 0.1 },
      multipliers: { koppen: { BWh: 2 } }
    });
    const dates = GOODS_DATA.find(good => good.name === "Dates")!; // a default good takes its new rules
    expect(map.goods[1]).toMatchObject({ distribution: dates.distribution, koppenOutput: dates.koppenOutput });
  });
});
