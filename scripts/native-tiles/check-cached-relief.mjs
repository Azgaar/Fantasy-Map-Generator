import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
const { PNG } = require(join(dirname(require.resolve("playwright-core/package.json")), "lib/utilsBundle.js"));
const arg = name => process.argv.find(arg => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const output = arg("output") ?? "/tmp/fmg-cache-check";
const scale = Number(arg("scale") ?? 20);
const fixture = await readFile(arg("fixture"), "utf8");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  args: ["--enable-gpu", "--use-angle=gl"]
});
const report = { checks: [], errors: [], browser: browser.version(), scale };
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 2 });
  page.on("pageerror", error => report.errors.push(String(error)));
  await page.addInitScript(scale => {
    localStorage.setItem("version", "99.0.0");
    window.testScale = scale;
    const locations = new WeakMap();
    const location = WebGL2RenderingContext.prototype.getUniformLocation;
    const uniform = WebGL2RenderingContext.prototype.uniform3f;
    WebGL2RenderingContext.prototype.getUniformLocation = function (program, name) {
      const result = location.call(this, program, name);
      if (result) locations.set(result, name);
      return result;
    };
    WebGL2RenderingContext.prototype.uniform3f = function (location, x, y, scale) {
      if (this.canvas.id === "native-relief" && locations.get(location) === "camera")
        window.lastReliefCamera = { x, y, scale };
      return uniform.call(this, location, x, y, scale);
    };
    window.checkAlignment = () => {
      const slot = document.querySelector("#relief foreignObject"),
        canvas = document.querySelector("#native-relief");
      const matrix = slot.getScreenCTM(),
        parent = document.querySelector("#viewbox").getScreenCTM();
      const camera = lastReliefCamera;
      let error = 0;
      for (const [x, y] of [
        [1090, 490],
        [1110, 500],
        [1130, 510]
      ]) {
        const actual = new DOMPoint(x * camera.scale + camera.x, y * camera.scale + camera.y).matrixTransform(matrix);
        const expected = new DOMPoint(x, y).matrixTransform(parent);
        error = Math.max(error, Math.abs(actual.x - expected.x), Math.abs(actual.y - expected.y));
      }
      const r = canvas.getBoundingClientRect(),
        map = document.querySelector("#map").getBoundingClientRect();
      return {
        error,
        covered:
          r.left <= map.left + 0.01 &&
          r.top <= map.top + 0.01 &&
          r.right >= map.right - 0.01 &&
          r.bottom >= map.bottom - 0.01,
        camera,
        rect: r.toJSON(),
        transient: !!document.querySelector("[data-native-zoom]")
      };
    };
  }, scale);
  await page.goto("http://127.0.0.1:5215/Fantasy-Map-Generator/");
  await page.waitForFunction(() => window.FMG?.mapHistory.length && document.querySelector("#native-relief-controls"));
  await page.evaluate(async fixture => {
    await new Promise(resolve => {
      addEventListener("map:generated", resolve, { once: true });
      FMG.Services.Load.uploadMap(new Blob([fixture]));
    });
    const drive = await (await fetch("/Fantasy-Map-Generator/experiments/native-tiles/drive.ts")).text();
    window.hostModule = await import(drive.match(/from "([^"]*\/relief-layer-host\.ts[^"]*)"/)[1]);
    FMG.Layers.hide("precipitation", "population");
    FMG.Layers.show("relief");
    FMG.Dialog.closeAll();
    FMG.zoomTo(1110, 500, testScale, 0);
  }, fixture);
  const row = page.locator('#native-relief-controls [data-layer="relief"]');
  const settled = () =>
    page.waitForFunction(
      () => hostModule.inspect()?.reason === "native" && !hostModule.inspect()?.native?.preparation?.pending
    );
  const select = async name => {
    await row.getByRole("button", { name, exact: true }).click();
    await settled();
  };
  const check = async (name, run) => {
    await run();
    report.checks.push(name);
    console.log("PASS", name);
  };
  const capture = async name => {
    await settled();
    await page.waitForTimeout(350);
    const hidden = await page.addStyleTag({ content: "body > :not(#map):not(#defElements) { opacity:0!important; }" });
    try {
      return PNG.sync.read(await page.locator("#map").screenshot({ path: `${output}/${name}.png` }));
    } finally {
      await hidden.evaluate(node => node.remove());
    }
  };
  const compare = (a, b) => {
    assert.equal(a.data.length, b.data.length);
    let channels = 0,
      max = 0,
      sum = 0;
    for (let i = 0; i < a.data.length; i++) {
      const d = Math.abs(a.data[i] - b.data[i]);
      if (d) channels++;
      max = Math.max(max, d);
      sum += d;
    }
    return { channels, max, mean: sum / a.data.length, fraction: channels / a.data.length };
  };
  await select("Prepared");
  const prepared = await capture("prepared");
  await select("Cached");
  await check("cached relief stays in SVG and matches settled control", async () => {
    report.pixels = compare(prepared, await capture("cached"));
    assert.ok(report.pixels.mean < 0.1 && report.pixels.fraction < 0.01, JSON.stringify(report.pixels));
    const state = await page.evaluate(() => ({
      alignment: checkAlignment(),
      host: hostModule.inspect(),
      pixels: document.querySelector("#native-relief").width * document.querySelector("#native-relief").height
    }));
    assert.ok(
      state.alignment.error < 0.02 && state.alignment.covered && !state.alignment.transient,
      JSON.stringify(state)
    );
    assert.ok(state.pixels <= state.host.cache.maxPixels);
    report.initial = state;
  });
  await check("rapid pan within the margin needs no new relief draws", async () => {
    const before = await page.evaluate(() => hostModule.inspect().native.draws);
    report.pan = await page.evaluate(async () => {
      const samples = [];
      for (let i = 0; i <= 30; i++) {
        const dx = 400 * Math.sin((i / 30) * Math.PI * 2),
          dy = 200 * Math.sin((i / 30) * Math.PI * 4);
        FMG.zoomTo(1110 + dx / testScale, 500 + dy / testScale, testScale, 0);
        await new Promise(requestAnimationFrame);
        samples.push(checkAlignment());
      }
      return { samples, host: hostModule.inspect() };
    });
    assert.equal(report.pan.host.native.draws, before);
    assert.ok(report.pan.samples.every(s => s.error < 0.02 && s.covered && !s.transient));
  });
  await check("large jumps refill before exposing blank cache edges", async () => {
    const before = await page.evaluate(() => hostModule.inspect().native.draws);
    report.jumps = await page.evaluate(async () => {
      const samples = [];
      for (const dx of [-900, 900, -1600, 1600, 0]) {
        FMG.zoomTo(1110 + dx / testScale, 500, testScale, 0);
        await new Promise(requestAnimationFrame);
        samples.push(checkAlignment());
      }
      return { samples, host: hostModule.inspect() };
    });
    assert.ok(report.jumps.host.native.draws > before);
    assert.ok(report.jumps.samples.every(s => s.error < 0.02 && s.covered));
  });
  await check("zoom reuses pixels, exports vectors, then refines at rest", async () => {
    await page.evaluate(() => FMG.zoomTo(1110, 500, testScale / 1.25, 0));
    await page.waitForTimeout(700);
    report.zoom = await page.evaluate(async () => {
      const map = document.querySelector("#map");
      const wheel = delta =>
        map.dispatchEvent(
          new WheelEvent("wheel", {
            bubbles: true,
            cancelable: true,
            clientX: 600,
            clientY: 400,
            deltaY: delta,
            view: window
          })
        );
      window.holdWheel = setInterval(() => wheel(0), 40);
      const before = hostModule.inspect();
      wheel(-160);
      await new Promise(requestAnimationFrame);
      const after = hostModule.inspect();
      return { before, after, alignment: checkAlignment(), scale: map.__zoom.k };
    });
    assert.equal(report.zoom.after.native.draws, report.zoom.before.native.draws);
    assert.ok(report.zoom.scale > report.zoom.after.cache.view.scale);
    assert.ok(report.zoom.alignment.error < 0.02 && report.zoom.alignment.covered && !report.zoom.alignment.transient);
    await page.evaluate(() =>
      document
        .querySelector("#map")
        .dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 17, pointerType: "mouse" }))
    );
    try {
      const exported = await page.evaluate(async () => {
        const { cloneMapSvg } = await import("/Fantasy-Map-Generator/renderers/map-snapshot.ts");
        const { ViewportLayers } = await import("/Fantasy-Map-Generator/renderers/viewport/viewport-renderer.ts");
        const clone = cloneMapSvg();
        ViewportLayers.renderTo(clone);
        const saved = await FMG.Services.Save.prepareMapData();
        return {
          vectors: clone.querySelectorAll("#relief use").length,
          expected: FMG.pack.relief.length,
          canvas: !!clone.querySelector("#relief canvas"),
          transient: saved.includes("native-relief")
        };
      });
      assert.equal(exported.vectors, exported.expected);
      assert.equal(exported.canvas, false);
      assert.equal(exported.transient, false);
    } finally {
      await page.evaluate(() => clearInterval(holdWheel));
    }
    await page.waitForTimeout(600);
    assert.equal(await page.evaluate(() => hostModule.inspect().native.draws), report.zoom.after.native.draws);
    await page.evaluate(() => window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 17 })));
    await page.waitForFunction(() => hostModule.inspect().cache.view.scale === document.querySelector("#map").__zoom.k);
    const cached = await capture("refined");
    await select("Prepared");
    report.refinedPixels = compare(cached, await capture("refined-control"));
    assert.ok(
      report.refinedPixels.mean < 0.1 && report.refinedPixels.fraction < 0.01,
      JSON.stringify(report.refinedPixels)
    );
  });
  await select("Cached");
  await check("resize resets coverage and idle schedules no further draws", async () => {
    await page.evaluate(() => {
      FMG.options.app.viewport = null;
    });
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.waitForFunction(() => hostModule.inspect()?.cache?.width === 1000);
    await page.waitForTimeout(500);
    const before = await page.evaluate(() => ({
      draws: hostModule.inspect().native.draws,
      alignment: checkAlignment()
    }));
    assert.ok(before.alignment.covered && before.alignment.error < 0.02);
    await page.waitForTimeout(2000);
    assert.equal(await page.evaluate(() => hostModule.inspect().native.draws), before.draws);
  });
  await check("stop releases the canvas, cache and preparation worker", async () => {
    await row.getByRole("button", { name: "SVG", exact: true }).click();
    await page.waitForTimeout(150);
    assert.equal(await page.locator("#native-relief").count(), 0);
    assert.equal(page.workers().filter(w => w.url().includes("relief-prepare.worker")).length, 0);
    assert.ok(await page.locator("#relief use").count());
  });
  assert.deepEqual(report.errors, []);
} finally {
  await writeFile(`${output}/results.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
