import { expect, test } from "@playwright/test";
import { waitForMap } from "./wait-for-map";

test("boots and generates a map with no page errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/?seed=boot&width=1280&height=720");
  await waitForMap(page);
  expect(await page.evaluate(() => (window as any).pack.cells.i.length)).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
