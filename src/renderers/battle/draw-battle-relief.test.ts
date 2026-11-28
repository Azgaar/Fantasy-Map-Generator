import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COLS, ROWS } from "@/model/political/battle/battle-scale";
import { type Battlefield, Battlefields } from "@/model/political/battle/battlefield";
import { BattleReliefView } from "./draw-battle-relief";

const bump = (col: number, row: number, x: number, y: number) => Math.exp(-((col - x) ** 2 + (row - y) ** 2) / 40);

// a gentle slope east with a knoll in the west and a hollow in the east, rising `relief` metres in all
function getField(
  relief: number,
  shape = (col: number, row: number) => 0.6 * bump(col, row, 30, 30) - 0.4 * bump(col, row, 70, 30)
): Battlefield {
  const field = Battlefields.createEmpty();
  const raw = Array.from({ length: COLS * ROWS }, (_, i) => {
    const [col, row] = [i % COLS, Math.floor(i / COLS)];
    return (0.3 * col) / COLS + shape(col, row);
  });
  const [low, high] = [Math.min(...raw), Math.max(...raw)];
  return { ...field, base: 100, relief, elevation: raw.map(v => (v - low) / (high - low)) };
}

const group = (markup: string, name: string): string => markup.split(`class="${name}"`)[1]?.split("</g>\n")[0] ?? "";

describe("battle relief", () => {
  beforeEach(() => {
    options.map.units.height.unit = "m";
    vi.stubGlobal("document", { ...document, createElement: () => ({ getContext: () => null }) }); // no canvas: no shade
  });
  afterEach(() => vi.unstubAllGlobals());

  it("draws nothing on a level field", () => {
    expect(BattleReliefView.getMarkup(Battlefields.createEmpty(), "#fff")).toBe("");
  });

  it("marks the knoll as a top and the hollow as a hollow, low field or high", () => {
    for (const relief of [3, 100]) {
      const heights = group(BattleReliefView.getHeightsMarkup(getField(relief), "#fff"), "battleHeights");
      expect(heights.match(/stroke="none"/g)).toHaveLength(1); // ▲
      expect(heights.match(/fill="none"/g)).toHaveLength(1); // ▽
    }
  });

  it("marks nothing on a field under a height unit high", () => {
    expect(
      group(
        BattleReliefView.getHeightsMarkup(
          getField(0.5, () => 0),
          "#fff"
        ),
        "battleHeights"
      )
    ).not.toMatch(/<path/);
  });

  it("starts and ends every hachure within the field", () => {
    const field = getField(100);
    const strokes = group(BattleReliefView.getMarkup(field, "#fff"), "battleHachures");
    const numbers = [...strokes.matchAll(/[ML](-?\d+) (-?\d+)/g)].map(([, x, y]) => [+x, +y]);
    expect(numbers.length).toBeGreaterThan(0);
    expect(
      numbers.every(([x, y]) => x >= 0 && y >= 0 && x <= Math.round(field.width) && y <= Math.round(field.height))
    ).toBe(true);
  });
});
