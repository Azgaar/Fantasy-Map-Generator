import { expect, type Page, test } from "@playwright/test";
import { waitForMap } from "./wait-for-map";

test.describe("removing a river removes its label", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/?seed=123456789&width=1280&height=720");
    await waitForMap(page);
  });

  // labels are on a canvas: the layer is asked for them
  const getLabelledRivers = (page: Page): Promise<number[]> =>
    page.evaluate(() => {
      const { pack, FMG } = window as any;
      const ids = pack.cells.r.filter((id: number, i: number, all: number[]) => id && all.indexOf(id) === i);
      return [...ids].filter((id: number) => FMG.Layers.findElement(`riverLabel${id}`));
    });

  test("through the river editor", async ({ page }) => {
    const [id] = await getLabelledRivers(page);

    await page.evaluate(riverId => (window as any).FMG.Controllers.RiverEditor.open(`river${riverId}`), id);
    await page.click("#riverRemove");
    await page.click('.dialog-buttonpane button:has-text("Remove")');

    await expect.poll(() => getLabelledRivers(page)).not.toContain(id);
  });

  test("through remove all rivers", async ({ page }) => {
    expect(await getLabelledRivers(page)).not.toHaveLength(0);
    await page.evaluate(() => (window as any).FMG.Controllers.RiversOverview.open());
    await page.click("#riversRemoveAll");
    await page.click('.dialog-buttonpane button:has-text("Remove")');

    await expect.poll(() => page.evaluate(() => document.querySelectorAll("#labels [id^=riverLabel]").length)).toBe(0);
  });
});
