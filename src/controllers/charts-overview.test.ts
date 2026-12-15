import { describe, expect, test } from "vitest";
import { type ChartDatum, prepareChartLayout } from "./charts-overview";

const sampleData: ChartDatum[] = [
  { name: "Adra", group: "Nord", value: 500 },
  { name: "Adra", group: "Elvish", value: 3000 },
  { name: "Adra", group: "Dwarf", value: 1500 },
  { name: "Kethrion", group: "Nord", value: 4000 },
  { name: "Kethrion", group: "Dwarf", value: 200 },
  { name: "Vutha", group: "Dwarf", value: 1000 },
  { name: "Vutha", group: "Elvish", value: 200 }
];

describe("charts overview layout and sorting", () => {
  test("sorts segments per bar by value descending while ordering legend by global total", () => {
    const original = sampleData.map(d => ({ ...d }));
    const layout = prepareChartLayout(sampleData, "value", "value", false);

    // Input array is not mutated
    expect(sampleData).toEqual(original);

    // Y-axis entities: smallest at index 0 (bottom), largest last (top)
    expect(layout.entities).toEqual(["Vutha", "Kethrion", "Adra"]);

    // Legend ordered by global total: Nord (4500), Elvish (3200), Dwarf (2700)
    expect(layout.legendGroups).toEqual(["Nord", "Elvish", "Dwarf"]);

    const adraSegments = layout.segments.filter(s => s.name === "Adra");
    expect(adraSegments.map(s => [s.group, s.x0, s.x1])).toEqual([
      ["Elvish", 0, 3000],
      ["Dwarf", 3000, 4500],
      ["Nord", 4500, 5000]
    ]);
    expect(adraSegments[0].share).toBeCloseTo(0.6);

    const kethrionSegments = layout.segments.filter(s => s.name === "Kethrion");
    expect(kethrionSegments.map(s => [s.group, s.x0, s.x1])).toEqual([
      ["Nord", 0, 4000],
      ["Dwarf", 4000, 4200]
    ]);

    const vuthaSegments = layout.segments.filter(s => s.name === "Vutha");
    expect(vuthaSegments.map(s => [s.group, s.x0, s.x1])).toEqual([
      ["Dwarf", 0, 1000],
      ["Elvish", 1000, 1200]
    ]);

    // CSV-backing sortedData matches entity and per-bar group order
    expect(layout.sortedData.filter(d => d.name === "Adra").map(d => d.group)).toEqual(["Elvish", "Dwarf", "Nord"]);
  });

  test("sorts segments and legend alphabetically when groupSorting is name", () => {
    const layout = prepareChartLayout(sampleData, "value", "name", false);

    expect(layout.entities).toEqual(["Vutha", "Kethrion", "Adra"]);
    expect(layout.legendGroups).toEqual(["Dwarf", "Elvish", "Nord"]);
    expect(layout.segments.filter(s => s.name === "Adra").map(s => s.group)).toEqual(["Dwarf", "Elvish", "Nord"]);
    expect(layout.segments.filter(s => s.name === "Kethrion").map(s => s.group)).toEqual(["Dwarf", "Nord"]);
  });

  test("preserves natural group order independently of bottom entity", () => {
    // Bottom entity when sorted by value is Vutha (only Dwarf & Elvish), yet Nord must stay first
    const naturalGroups = ["Nord", "Elvish", "Dwarf"];
    const layout = prepareChartLayout(sampleData, "value", "natural", false, naturalGroups);

    expect(layout.legendGroups).toEqual(["Nord", "Elvish", "Dwarf"]);
    expect(layout.segments.filter(s => s.name === "Adra").map(s => s.group)).toEqual(["Nord", "Elvish", "Dwarf"]);
    expect(layout.segments.filter(s => s.name === "Vutha").map(s => s.group)).toEqual(["Elvish", "Dwarf"]);
  });

  test("combines y-axis sorting independently from x-axis group sorting", () => {
    const naturalYValueX = prepareChartLayout(sampleData, "natural", "value", false);
    expect(naturalYValueX.entities).toEqual(["Adra", "Kethrion", "Vutha"]);
    expect(naturalYValueX.segments.filter(s => s.name === "Adra").map(s => s.group)).toEqual([
      "Elvish",
      "Dwarf",
      "Nord"
    ]);

    const nameYValueX = prepareChartLayout(sampleData, "name", "value", false);
    // Reversed for yScale so A sits at top
    expect(nameYValueX.entities).toEqual(["Vutha", "Kethrion", "Adra"]);
    expect(nameYValueX.segments.filter(s => s.name === "Vutha").map(s => s.group)).toEqual(["Dwarf", "Elvish"]);
  });

  test("normalizes each bar to 0..1 while keeping per-bar value order", () => {
    const layout = prepareChartLayout(sampleData, "value", "value", true);

    const adraSegments = layout.segments.filter(s => s.name === "Adra");
    expect(adraSegments.map(s => s.group)).toEqual(["Elvish", "Dwarf", "Nord"]);
    expect(adraSegments[0].x0).toBe(0);
    expect(adraSegments[0].x1).toBeCloseTo(0.6);
    expect(adraSegments[1].x0).toBeCloseTo(0.6);
    expect(adraSegments[1].x1).toBeCloseTo(0.9);
    expect(adraSegments[2].x0).toBeCloseTo(0.9);
    expect(adraSegments[2].x1).toBeCloseTo(1);
  });

  test("handles diverging positive/negative values, zero values, ties, and empty input", () => {
    const mixed: ChartDatum[] = [
      { name: "Mixed", group: "LossSmall", value: -10 },
      { name: "Mixed", group: "LossBig", value: -40 },
      { name: "Mixed", group: "Zero", value: 0 },
      { name: "Mixed", group: "GainSmall", value: 20 },
      { name: "Mixed", group: "GainBig", value: 80 },
      { name: "AllZero", group: "Zero", value: 0 }
    ];

    const layout = prepareChartLayout(mixed, "natural", "value", false);
    expect(layout.entities).toEqual(["Mixed", "AllZero"]);

    const mixedSegments = layout.segments.filter(s => s.name === "Mixed");
    // Zero segment is omitted; positive stacks right from 0, negative stacks left from 0
    expect(mixedSegments.map(s => [s.group, s.x0, s.x1])).toEqual([
      ["GainBig", 0, 80],
      ["LossBig", -40, 0],
      ["GainSmall", 80, 100],
      ["LossSmall", -50, -40]
    ]);
    expect(layout.segments.filter(s => s.name === "AllZero")).toEqual([]);

    // Normalized zero-total row produces no NaN segments
    const normalized = prepareChartLayout(mixed, "natural", "value", true);
    expect(normalized.segments.filter(s => s.name === "AllZero")).toEqual([]);
    for (const seg of normalized.segments) {
      expect(Number.isNaN(seg.x0)).toBe(false);
      expect(Number.isNaN(seg.x1)).toBe(false);
    }

    // Ties inside a bar break deterministically by global group total, then name
    const tied: ChartDatum[] = [
      { name: "S1", group: "Beta", value: 50 },
      { name: "S1", group: "Alpha", value: 50 },
      { name: "S2", group: "Beta", value: 100 }
    ];
    const tiedLayout = prepareChartLayout(tied, "natural", "value", false);
    expect(tiedLayout.segments.filter(s => s.name === "S1").map(s => s.group)).toEqual(["Beta", "Alpha"]);

    // Empty dataset does not throw
    expect(prepareChartLayout([], "value", "value", false)).toEqual({
      sortedData: [],
      entities: [],
      legendGroups: [],
      segments: []
    });
  });
});
