import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const arg = name => process.argv.find(value => value.startsWith(`--${name}=`))?.slice(name.length + 3);
const output = arg("output") ?? "/tmp/fmg-webgl-preview";
const fixture = arg("fixture");
const url = arg("url") ?? "http://127.0.0.1:5216/";
const svgOnly = process.argv.includes("--svg-only");
await mkdir(output, { recursive: true });
const server = arg("url")
  ? undefined
  : spawn(
      process.execPath,
      ["node_modules/vite/bin/vite.js", "preview", "--host", "127.0.0.1", "--port", "5216", "--strictPort"],
      { env: { ...process.env, NETLIFY: "true" }, stdio: "ignore" }
    );
const report = { checks: [], errors: [], failedAssets: [] };
let browser;
try {
  for (let i = 0; i < 100; i++) {
    if (server && server.exitCode !== null) throw new Error("Preview server exited");
    try {
      if ((await fetch(url)).ok) break;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({
    executablePath: arg("chromium"),
    headless: true,
    args: ["--enable-gpu", "--use-angle=gl"]
  });
  report.browser = browser.version();
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 2 });
  page.on("pageerror", error => report.errors.push(String(error)));
  page.on("response", response => {
    if (response.url().startsWith(url) && response.status() >= 400) report.failedAssets.push(response.url());
  });
  await page.addInitScript(() => {
    localStorage.setItem("version", "99.0.0");
    const draw = WebGL2RenderingContext.prototype.drawArraysInstanced;
    WebGL2RenderingContext.prototype.drawArraysInstanced = function (...args) {
      draw.apply(this, args);
      if (this.canvas.id !== "native-relief") return;
      const width = Math.min(256, this.drawingBufferWidth),
        height = Math.min(256, this.drawingBufferHeight);
      const pixels = new Uint8Array(width * height * 4);
      this.readPixels(
        Math.floor((this.drawingBufferWidth - width) / 2),
        Math.floor((this.drawingBufferHeight - height) / 2),
        width,
        height,
        this.RGBA,
        this.UNSIGNED_BYTE,
        pixels
      );
      window.reliefHasPixels ||= pixels.some((v, i) => i % 4 === 3 && v > 0);
    };
  });
  await page.goto(url);
  await page.waitForFunction(() => window.FMG?.mapHistory.length, null, { timeout: 120000 });
  const check = async (name, run) => {
    await run();
    report.checks.push(name);
    console.log("PASS", name);
  };
  if (svgOnly) {
    await check("ordinary production build retains SVG without prototype controls", async () => {
      assert.equal(await page.locator("#native-relief-controls").count(), 0);
      assert.equal(await page.locator("#native-relief").count(), 0);
    });
  } else {
    await page.waitForSelector("#native-relief-controls");
    if (fixture)
      await page.evaluate(
        async data => {
          await new Promise(resolve => {
            addEventListener("map:generated", resolve, { once: true });
            FMG.Services.Load.uploadMap(new Blob([data]));
          });
        },
        await readFile(fixture, "utf8")
      );
    await page.evaluate(() => {
      FMG.Dialog.closeAll();
      FMG.styles.relief.options.set = "colored";
      FMG.Layers.show("relief");
      FMG.Layers.draw("relief");
      FMG.Layers.hide("precipitation", "population");
    });
    const row = page.locator('#native-relief-controls [data-layer="relief"]');
    const select = async mode => {
      await row.getByRole("button", { name: mode, exact: true }).click();
      await page.waitForFunction(
        mode =>
          document.querySelector('#native-relief-controls [data-layer="relief"] span').textContent === `${mode} active`,
        mode
      );
    };
    report.map = await page.evaluate(() => ({ points: FMG.grid.cells.i.length, relief: FMG.pack.relief.length }));
    for (const mode of ["WebGL", "Prepared", "Cached", "SVG"]) {
      await check(`${mode} works in the production bundle at 20×`, async () => {
        await page.evaluate(() => {
          window.reliefHasPixels = false;
        });
        await select(mode);
        await page.evaluate(() => FMG.zoomTo(1110, 500, 20, 0));
        await page.mouse.move(600, 400);
        await page.mouse.wheel(0, -40);
        await page.mouse.down();
        await page.mouse.move(900, 550, { steps: 15 });
        await page.mouse.move(400, 300, { steps: 15 });
        await page.mouse.up();
        await page.waitForTimeout(700);
        assert.ok(await page.evaluate(() => document.querySelector("#map").__zoom.k >= 20));
        if (mode === "SVG") assert.ok(await page.locator("#relief use").count());
        else {
          assert.equal(await page.locator("#native-relief").count(), 1);
          assert.ok(await page.evaluate(() => window.reliefHasPixels), "relief drew nontransparent pixels");
        }
        if (mode === "Prepared" || mode === "Cached")
          assert.ok(
            page.workers().some(w => /relief-prepare\.worker.*\.js/.test(w.url())),
            "bundled preparation worker loaded"
          );
        await page.screenshot({ path: `${output}/${mode.toLowerCase()}.png` });
      });
    }
    await select("Cached");
    await check("population and precipitation work in the production bundle", async () => {
      await page.evaluate(() => {
        FMG.styles.population.options.type = "bars";
        FMG.zoomTo(600, 400, 1, 0);
      });
      for (const layer of ["precipitation", "population"]) {
        const control = page.locator(`#native-relief-controls [data-layer="${layer}"]`);
        await control.getByRole("button", { name: "WebGL", exact: true }).click();
        await page.waitForSelector(`#native-${layer}`);
        await control.getByRole("button", { name: "SVG", exact: true }).click();
        assert.equal(await page.locator(`#native-${layer}`).count(), 0);
        assert.ok(await page.locator(layer === "population" ? "#population line" : "#precipitation circle").count());
        await control.getByRole("button", { name: "WebGL", exact: true }).click();
      }
    });
    await check("save and SVG export preserve data and vectors", async () => {
      const result = await page.evaluate(async () => {
        const saved = await FMG.Services.Save.prepareMapData();
        const url = await FMG.Services.ExportMap.getMapURL("svg", { fullMap: true });
        const text = await (await fetch(url)).text();
        URL.revokeObjectURL(url);
        const svg = new DOMParser().parseFromString(text, "image/svg+xml");
        return {
          transient: /native-relief|data-native-primitives/.test(saved),
          vectors: svg.querySelectorAll('[data-layer="relief"] use').length,
          expected: FMG.pack.relief.length,
          canvas: !!svg.querySelector("canvas, foreignObject"),
          bars: svg.querySelectorAll('[data-layer="population"] line').length,
          circles: svg.querySelectorAll('[data-layer="precipitation"] circle').length
        };
      });
      report.export = result;
      assert.equal(result.transient, false);
      assert.equal(result.vectors, result.expected);
      assert.equal(result.canvas, false);
      assert.ok(result.bars > 0 && result.circles > 0);
    });
    await check("SVG escape URL disables the preview prototype", async () => {
      await page.goto(new URL("?renderer=svg", url).href);
      await page.waitForFunction(() => window.FMG?.mapHistory.length, null, { timeout: 120000 });
      assert.equal(await page.locator("#native-relief-controls").count(), 0);
      assert.equal(await page.locator("#native-relief").count(), 0);
    });
  }
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.failedAssets, []);
} finally {
  await writeFile(`${output}/results.json`, JSON.stringify(report, null, 2));
  await browser?.close();
  server?.kill();
}
