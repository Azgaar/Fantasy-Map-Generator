import { expect, type Page, test } from "@playwright/test";
import { waitForMap } from "./wait-for-map";

/** how often the map breaks each integrity rule; a broken id never throws, so it is checked */
function violations(page: Page): Promise<Record<string, number>> {
  return page.evaluate(() =>
    Object.fromEntries((window as any).FMG.MapIntegrity.check().map((v: any) => [v.rule, v.count]))
  );
}

/** the rules broken more often than before */
function worsened(before: Record<string, number>, after: Record<string, number>) {
  return Object.keys(after).filter(rule => after[rule] > (before[rule] ?? 0));
}

/** Edit the heightmap in Risk mode: raise a sea corner to land and sink an inland patch */
function editInRiskMode(page: Page, erosion: boolean) {
  return page.evaluate(async erosion => {
    const w = window as any;
    w.options.app.heightmapEditor.allowErosion = erosion;
    await w.FMG.Controllers.HeightmapEditor.open({ mode: "risk" });
    const { width, height } = w.options.map.graph;
    const { h } = w.grid.cells;
    w.grid.points.forEach(([x, y]: [number, number], i: number) => {
      if (x < width * 0.3 && y < height * 0.3 && h[i] < 20) h[i] = 30;
      if (Math.hypot(x - width * 0.55, y - height * 0.5) < 60 && h[i] >= 20) h[i] = 10;
    });
    document.getElementById("finalizeHeightmap")!.click(); // Risk mode applies the edit synchronously
    return w.pack.cells.i.length;
  }, erosion);
}

test.describe("Risk mode heightmap edit", () => {
  let before: Record<string, number>;
  test.beforeEach(async ({ page }) => {
    await page.goto("/?seed=map-restoration");
    await waitForMap(page);
    before = await violations(page);
  });

  test("keeps the map sound when rivers are generated again", async ({ page }) => {
    await editInRiskMode(page, true);
    expect(worsened(before, await violations(page))).toEqual([]);
  });

  test("keeps the map sound when rivers are restored", async ({ page }) => {
    await editInRiskMode(page, false);
    expect(worsened(before, await violations(page))).toEqual([]);
    await editInRiskMode(page, false); // a second edit restores from an already restored map
    expect(worsened(before, await violations(page))).toEqual([]);
  });
});
