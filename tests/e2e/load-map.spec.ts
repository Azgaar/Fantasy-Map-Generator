import { test, expect } from "@playwright/test";
import path from "path";
import { countMaps, waitForMap, waitForNextMap } from "./wait-for-map";

test.describe("Map loading", () => {
  test.beforeEach(async ({ context, page }) => {
    await context.clearCookies();
    // a stored version newer than the build keeps the "updated to version ..." dialog away
    await context.addInitScript(() => localStorage.setItem("version", "99.99.99"));

    await page.goto("/");
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });

    // the boot map must finish first: its generation logs into the error checks of a test that uploads over it
    await waitForMap(page);
  });

  test("should load a saved map file", async ({ page }) => {
    // Track errors during map loading
    const errors: string[] = [];
    page.on("pageerror", error => {
      const message = error?.message || String(error);
      if (message) errors.push(`pageerror: ${message}`);
    });
    page.on("console", msg => {
      if (msg.type() === "error") {
        errors.push(`console.error: ${msg.text()}`);
      }
    });

    // Get the file input element and upload the map file
    const fileInput = page.locator("#mapToLoad");
    const mapFilePath = path.join(__dirname, "../fixtures/1.112.1.map");
    const maps = await countMaps(page);
    await fileInput.setInputFiles(mapFilePath);

    // Wait for map to be fully loaded
    await waitForNextMap(page, maps);

    // Additional wait for rendering to settle
    await page.waitForTimeout(500);

    // Verify map data is loaded
    const mapData = await page.evaluate(() => {
      const pack = (window as any).pack;
      return {
        hasStates: pack.states && pack.states.length > 1,
        hasBurgs: pack.burgs && pack.burgs.length > 1,
        hasCells: pack.cells && pack.cells.i && pack.cells.i.length > 0,
        hasRivers: pack.rivers && pack.rivers.length > 0,
        mapsGenerated: (window as any).FMG.mapHistory.length
      };
    });

    expect(mapData.hasStates).toBe(true);
    expect(mapData.hasBurgs).toBe(true);
    expect(mapData.hasCells).toBe(true);
    expect(mapData.hasRivers).toBe(true);
    expect(mapData.mapsGenerated).toBeGreaterThan(0);

    // Ensure no JavaScript errors occurred during loading
    // Filter out expected errors (external resources like Google Analytics, fonts)
    const criticalErrors = errors.filter(
      e =>
        !e.includes("fonts.googleapis.com") &&
        !e.includes("google-analytics") &&
        !e.includes("googletagmanager") &&
        !e.includes("Failed to load resource")
    );
    expect(criticalErrors).toEqual([]);
  });

  test("should write the styles of a loaded map before drawing it", async ({ page }) => {
    const maps = await countMaps(page);
    await page.evaluate(() => {
      const layer = (window as any).FMG.Layers.get("markers");
      const { draw } = layer.params;
      layer.getEl().setAttribute("opacity", "0.123"); // of the previous map
      layer.params.draw = (drawn: unknown) => {
        (window as any).drawnOpacity ??= String(layer.getEl().getAttribute("opacity"));
        draw(drawn);
      };
    });
    await page.locator("#mapToLoad").setInputFiles(path.join(__dirname, "../fixtures/1.154.0.map"));
    await waitForNextMap(page, maps);

    const opacity = await page.evaluate(() => (window as any).drawnOpacity);
    expect(opacity).toBeDefined();
    expect(opacity).not.toBe("0.123");
  });
});
