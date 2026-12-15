import { readdirSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Pack } from "@/model/graph/pack-generator";
import { Relief } from "./relief-generator";

type ReliefIcon = Parameters<typeof Relief.bottomY>[0];
type ReliefSet = (typeof Relief.sets)[number];

beforeEach(() => vi.stubGlobal("options", { map: { relief: { rules: Relief.getDefaultRules() } } }));
afterEach(() => vi.unstubAllGlobals());

const setBiomes = (list: object[]) => {
  options.map.biomes = { list, matrix: [] } as never;
};

test("z-order follows the box bottom, not the centre", () => {
  const bigMount: ReliefIcon = { type: "mount", x: 0, y: 0, s: 40 }; // centre 20, box bottom 40
  const smallHill: ReliefIcon = { type: "hill", x: 0, y: 20, s: 12 }; // centre 26, box bottom 32

  expect(Relief.byBottom(smallHill, bigMount)).toBeLessThan(0); // the hill draws first, behind the mountain
  expect([bigMount, smallHill].sort(Relief.byBottom)).toEqual([smallHill, bigMount]);
});

test("a stored descriptor carries no default value", () => {
  expect(Relief.ref("mount")).toEqual({ type: "mount" });
  expect(Relief.ref("mount", 1, "gray")).toEqual({ type: "mount", set: "gray" });
  expect(Relief.ref("mount", 3, "gray")).toEqual({ type: "mount", variant: 3, set: "gray" });
});

test("generates logical union variants with no set pin", () => {
  vi.stubGlobal("styles", { relief: { options: { size: 1, density: 1, set: "simple" } } });
  vi.stubGlobal("grid", { cells: { temp: [10] } });
  vi.stubGlobal("pack", { cells: { i: [0], h: [80], r: [0], g: [0], biome: [0] }, biomes: [{ iconsDensity: 100 }] });
  Object.assign(Pack, {
    getPolygon: () => [
      [0, 0],
      [20, 0],
      [20, 20],
      [0, 20]
    ]
  });
  const icons = Relief.generate();
  expect(icons.length).toBeGreaterThan(0);
  for (const icon of icons) {
    expect(icon).not.toHaveProperty("icon");
    expect(icon).not.toHaveProperty("set");
    expect(icon).toHaveProperty("type", "mount");
    if (!("type" in icon)) throw new Error("Expected built-in");
    expect(icon.variant ?? 1).toBeGreaterThanOrEqual(1);
    expect(icon.variant ?? 1).toBeLessThanOrEqual(Relief.variantsOf(icon.type));
  }
});

test("a style switch redraws unpinned icons and leaves the descriptors untouched", () => {
  const icons = [
    { type: "mount", x: 1, y: 2, s: 3 },
    { type: "hill", variant: 2, set: "gray", x: 4, y: 5, s: 6 }
  ] as const;
  const saved = JSON.stringify(icons);
  const drawn = (set: ReliefSet) => icons.map(icon => Relief.symbolId(icon, set));

  expect(drawn("simple")).toEqual(["relief-simple-mount-1", "relief-gray-hill-2"]);
  expect(drawn("colored")).toEqual(["relief-colored-mount-1", "relief-gray-hill-2"]);
  expect(JSON.stringify(icons)).toBe(saved);
});

test("a library icon draws itself, a type its slot in its pinned or the style's set", () => {
  const drawn = [{ type: "mount", variant: 2 }, { type: "mount", set: "gray" }, { icon: "glyph-26f0" }].map(icon =>
    Relief.symbolId(icon as Parameters<typeof Relief.symbolId>[0], "simple")
  );

  expect(drawn).toEqual(["relief-simple-mount-2", "relief-gray-mount-1", "glyph-26f0"]);
  expect(Relief.requiredIconSets([{ icon: "custom-a" }, { type: "hill", set: "gray" }], "simple")).toEqual([
    "relief-simple",
    "relief-gray"
  ]);
});

test("a pool picks as its list of repeated entries did, at every roll", () => {
  const pool = { dune: { weight: 3 }, cactus: { weight: 6 }, deadTree: { weight: 1 } };
  const repeated = Object.entries(pool).flatMap(([entry, { weight }]) => Array<string>(weight).fill(entry));
  for (let roll = 0; roll < 1; roll += 0.001) {
    expect(Relief.pickEntry(pool, roll)).toBe(repeated[Math.floor(roll * repeated.length)]);
  }
  expect(Relief.pickEntry({ grass: { weight: 0 } }, 0.5)).toBeUndefined();
  expect(Relief.pickEntry({}, 0.5)).toBeUndefined();
});

const square = () => [
  [0, 0],
  [20, 0],
  [20, 20],
  [0, 20]
];

test("a pool places its types and its icon references; an empty pool places nothing", () => {
  vi.stubGlobal("styles", { relief: { options: { size: 1, density: 1, set: "simple" } } });
  vi.stubGlobal("grid", { cells: { temp: [10, 10] } });
  Object.assign(Pack, { getPolygon: square });
  vi.stubGlobal("pack", { cells: { i: [0, 1], h: [30, 30], r: [0, 0], g: [0, 1], biome: [1, 2] } });
  setBiomes([
    {},
    { iconsDensity: 250, icons: { grass: { weight: 1 }, "custom-a": { weight: 1 } } },
    { iconsDensity: 250, icons: {} }
  ]);

  const icons = Relief.generate();

  const drawn = new Set(icons.map(icon => Relief.symbolId(icon, "simple")));
  expect(drawn).toEqual(new Set(["relief-simple-grass-1", "custom-a"]));
  expect(icons.find(icon => "icon" in icon)).toEqual({
    icon: "custom-a",
    x: expect.any(Number),
    y: expect.any(Number),
    s: expect.any(Number)
  });
});

test.each([false, true])("re-placing preserves unaffected icons, including manual order (%s)", manualOrder => {
  vi.stubGlobal("styles", { relief: { options: { size: 1, density: 1, set: "simple" } } });
  vi.stubGlobal("grid", { cells: { temp: [10, 10] } });
  const kept = [
    { type: "mount", x: 25, y: 0, s: 10 }, // in cell 1, another biome
    { type: "hill", x: 25, y: 20, s: 4 }
  ] as ReliefIcon[];
  if (manualOrder) kept.reverse();
  const replaced = { type: "grass", x: 5, y: 5, s: 4 } as ReliefIcon; // in cell 0
  Object.assign(Pack, { getPolygon: square, findCell: (x: number) => (x < 20 ? 0 : 1) });
  vi.stubGlobal("pack", {
    cells: { i: [0, 1], h: [30, 30], r: [0, 0], g: [0, 1], biome: [1, 2] },
    relief: [kept[0], replaced, kept[1]]
  });
  setBiomes([
    {},
    { iconsDensity: 250, icons: { "custom-a": { weight: 1 } } },
    { iconsDensity: 250, icons: { grass: { weight: 1 } } }
  ]);

  const covers = (cell: number) => Relief.isPoolCell(cell, 1);
  expect(Relief.iconsOn(covers)).toEqual([replaced]);
  Relief.regenerate(covers);

  expect(pack.relief.includes(replaced)).toBe(false);
  expect(pack.relief.filter(icon => kept.includes(icon))).toEqual(kept);
  const added = pack.relief.filter(icon => !kept.includes(icon));
  expect(added.length).toBeGreaterThan(0);
  for (const icon of added) expect(icon).toMatchObject({ icon: "custom-a" });
  const bottoms = pack.relief.map(Relief.bottomY);
  if (!manualOrder) expect(bottoms).toEqual([...bottoms].sort((a, b) => a - b));
});

test("a rule with an empty pool claims its cells and places nothing there", () => {
  vi.stubGlobal("styles", { relief: { options: { size: 1, density: 1, set: "simple" } } });
  vi.stubGlobal("grid", { cells: { temp: [10] } });
  Object.assign(Pack, { getPolygon: square });
  const [, , hills] = Relief.getDefaultRules();
  vi.stubGlobal("options", { map: { relief: { rules: [{ ...hills, icons: {} }] } } });
  vi.stubGlobal("pack", { cells: { i: [0], h: [60], r: [0], g: [0], biome: [1] } });
  setBiomes([{}, { iconsDensity: 250, icons: { grass: { weight: 1 } } }]);

  expect(Relief.generate()).toEqual([]);
});

test("artwork directories fit a tight union of contiguous variant slots", () => {
  const coverage = Relief.sets.map(set => {
    const files = readdirSync(`src/assets/icons/relief/${set}`).filter(file => file.endsWith(".svg"));
    for (const file of files) {
      const [, type, variant] = file.match(/^(\w+)-(\d+)\.svg$/)!;
      const entry = Relief.types.find(entry => entry.type === type);
      expect(entry, file).toBeDefined();
      expect(Number(variant), file).toBeGreaterThan(0);
      expect(Number(variant), file).toBeLessThanOrEqual(entry!.variants);
    }
    for (const { type } of Relief.types) {
      const variants = files
        .filter(file => file.startsWith(`${type}-`))
        .map(file => Number(file.match(/-(\d+)/)![1]))
        .sort((a, b) => a - b);
      expect(variants).toEqual(Array.from({ length: variants.length }, (_, i) => i + 1));
    }
    const missing = Relief.types
      .flatMap(({ type, variants }) => Array.from({ length: variants }, (_, i) => `${type}-${i + 1}`))
      .filter(slot => !files.includes(`${slot}.svg`));
    return { set, files, missing };
  });
  for (const { type, variants } of Relief.types) {
    expect(
      coverage.some(({ files }) => files.includes(`${type}-${variants}.svg`)),
      type
    ).toBe(true);
  }
  console.table(
    coverage.map(({ set, files, missing }) => ({ set, artwork: files.length, missing: missing.join(", ") }))
  );
});
