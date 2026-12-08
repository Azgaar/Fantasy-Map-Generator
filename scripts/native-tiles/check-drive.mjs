import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  args: ["--enable-gpu", "--use-angle=gl"]
});
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on("pageerror", e => console.log("PAGE ERROR", String(e)));
  await page.goto("http://127.0.0.1:5215/Fantasy-Map-Generator/");
  await page.waitForFunction(() => window.FMG?.mapHistory.length, null, { timeout: 90000 });
  await page.waitForTimeout(2500);
  console.log(
    "STARTUP",
    await page.evaluate(() => ({
      status: document.querySelector("#native-relief-controls").textContent,
      nodes: document.querySelector("#relief").childElementCount,
      html: document.querySelector("#relief").innerHTML.slice(0, 250),
      viewOnly: FMG.options.map.viewOnly,
      mode: FMG.options.app.mode,
      map: document.querySelector("#map").getBoundingClientRect().toJSON(),
      transform: document.querySelector("#viewbox").getAttribute("transform"),
      canvas: document.querySelector("#native-relief")?.getBoundingClientRect().toJSON()
    }))
  );
  const points = await page.evaluate(async () => {
    const { withReliefTarget } = await import("/Fantasy-Map-Generator/experiments/native-tiles/relief-picking.ts");
    const { viewport } = await import("/Fantasy-Map-Generator/renderers/viewport/viewport.ts");
    const terrain = document.querySelector("#relief");
    const points = [];
    for (const icon of FMG.pack.relief) {
      const x = Math.round(viewport.x + (icon.x + icon.s / 2) * viewport.scale),
        y = Math.round(viewport.y + (icon.y + icon.s / 2) * viewport.scale);
      if (x < 500 || y < 80 || x > 1500 || y > 850) continue;
      if (points.some(point => Math.hypot(point.x - x, point.y - y) < 40)) continue;
      withReliefTarget(terrain, x, y, (_icon, target) => {
        points.push({ x, y, index: target.dataset.id });
      });
      if (points.length >= 3) break;
    }
    return { viewport: { ...viewport }, points };
  });
  console.log("TARGETS", points);
  assert.equal(points.points.length, 3, "Manual drive must have clickable relief");
  for (const point of points.points) {
    await page.mouse.click(point.x, point.y);
    await page.waitForFunction(() => FMG.Dialog.isOpen("reliefEditor"));
    const result = await page.evaluate(() => ({
      editor: FMG.Dialog.isOpen("reliefEditor"),
      status: document.querySelector("#native-relief-controls").textContent
    }));
    console.log("CLICK", result);
    assert.ok(result.editor);
    assert.match(result.status, /WebGL/);
  }
  await page.locator('#native-relief-controls [data-layer="relief"] button').filter({ hasText: /^SVG$/ }).click();
  await page.waitForFunction(() => !document.querySelector("#native-relief") && document.querySelector("#relief use"));
  await page
    .locator('#native-relief-controls [data-layer="relief"] button')
    .filter({ hasText: /^WebGL$/ })
    .click();
  await page.waitForFunction(() => document.querySelector("#native-relief"));
  // The canvas can enter the DOM before the replacement presentation has painted.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.mouse.click(points.points[0].x, points.points[0].y);
  await page.waitForFunction(() => FMG.Dialog.isOpen("reliefEditor"));
  console.log("PASS SVG/WebGL switch and editor reopen");
  await page.evaluate(() => FMG.Dialog.closeAll());
  for (const id of ["precipitation", "population"]) {
    const row = page.locator(`#native-relief-controls [data-layer="${id}"]`);
    await page.evaluate(id => FMG.Layers.show(id), id);
    await page.waitForFunction(id => !!document.querySelector(`#native-${id}`), id);
    assert.equal(await page.locator(id === "precipitation" ? "#precipitation circle" : "#population line").count(), 0);
    console.log("PASS WebGL default through ordinary layer toggle", id);
    await row.getByRole("button", { name: "WebGL", exact: true }).click();
    await page.waitForFunction(id => !!document.querySelector(`#native-${id}`), id);
    await row.getByRole("button", { name: "SVG", exact: true }).click();
    await page.waitForFunction(
      id =>
        !document.querySelector(`#native-${id}`) &&
        !!document.querySelector(id === "precipitation" ? "#precipitation circle" : "#population line"),
      id
    );
    await row.getByRole("button", { name: "WebGL", exact: true }).click();
    await page.waitForFunction(id => !!document.querySelector(`#native-${id}`), id);
    await row.getByRole("button", { name: "Hide", exact: true }).click();
    await page.waitForFunction(id => !FMG.Layers.isOn(id) && !document.querySelector(`#native-${id}`), id);
    console.log("PASS manual controls", id);
  }
  await page.screenshot({ path: "/tmp/fmg-drive-click.png" });
  await page.goto("http://127.0.0.1:5215/Fantasy-Map-Generator/?renderer=svg");
  await page.waitForFunction(() => window.FMG?.mapHistory.length, null, { timeout: 90000 });
  await page.evaluate(() => FMG.Layers.show("relief", "precipitation", "population"));
  await page.waitForFunction(
    () =>
      document.querySelector("#relief use") &&
      document.querySelector("#precipitation circle") &&
      document.querySelector("#population line")
  );
  assert.equal(
    await page.locator("#native-relief-controls, [data-native-primitives], [data-native-relief]").count(),
    0
  );
  console.log("PASS clean SVG baseline override");
} finally {
  await browser.close();
}
