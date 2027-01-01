import { expect, test } from "vitest";
import type { LabelData } from "@/renderers/layers/labels/labels";
import type { LabelInk } from "./label-ink";
import { LabelSetting } from "./label-setting";

const ink = {
  spacing: 0,
  getCenterLine: () => 0.25,
  display: (text: string) => text.toUpperCase(),
  measure: (text: string) => text.length / 2,
  getLetter: (text: string) => ({ text })
} as unknown as LabelInk;

test("the lines of a label are centered on its anchor, letters spaced and moved with it", () => {
  const label = { text: "a bc|d", anchor: [100, 50], letterSpacing: 1, dx: 5, dy: 0 } as LabelData;
  const letters: [string, number, number][] = [];
  new LabelSetting(label, ink).place(10, [0, 2], ({ text }, { x, y }) => letters.push([text, x, y]));

  // 4 characters of 5 and 4 spaces of 1 take 24 around 105; lines are 10 apart around 50 + 2 + 2.5
  expect(letters).toEqual([
    ["A", 95.5, 49.5],
    ["B", 107.5, 49.5],
    ["C", 113.5, 49.5],
    ["D", 104.5, 59.5]
  ]);
});

test("emoji stay whole and do not turn a label right to left", () => {
  const label = { text: "a b⚒️👨‍🌾", anchor: [0, 0] } as unknown as LabelData;
  const letters: string[] = [];
  new LabelSetting(label, ink).place(10, [0, 0], ({ text }) => letters.push(text));

  expect(letters).toEqual(["A", "B", "⚒️", "👨‍🌾"]);
});
