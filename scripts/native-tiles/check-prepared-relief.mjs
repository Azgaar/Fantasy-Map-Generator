import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
const { PNG } = require(join(dirname(require.resolve("playwright-core/package.json")), "lib/utilsBundle.js"));
const arg = name => process.argv.find(arg => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const output = arg("output") ?? "/tmp/fmg-prepared-check";
const scale = Number(arg("scale") ?? 3.75);
const fixture = await readFile(arg("fixture"), "utf8");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  args: ["--enable-gpu", "--use-angle=gl"]
});
const report = { checks: [], errors: [], browser: browser.version() };
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 2 });
  page.on("pageerror", error => report.errors.push(String(error)));
  await page.addInitScript(scale => {
    window.testScale = scale;
    localStorage.setItem("version", "99.0.0");
    window.drawProbe = { draws: 0, mismatches: [] };
    const locations = new WeakMap(),
      cameras = new WeakMap();
    const location = WebGL2RenderingContext.prototype.getUniformLocation;
    const uniform = WebGL2RenderingContext.prototype.uniform3f;
    const draw = WebGL2RenderingContext.prototype.drawArraysInstanced;
    WebGL2RenderingContext.prototype.getUniformLocation = function (program, name) {
      const result = location.call(this, program, name);
      if (result) locations.set(result, name);
      return result;
    };
    WebGL2RenderingContext.prototype.uniform3f = function (location, x, y, scale) {
      if (location && locations.get(location) === "camera") cameras.set(this, [x, y, scale]);
      return uniform.call(this, location, x, y, scale);
    };
    WebGL2RenderingContext.prototype.drawArraysInstanced = function (...args) {
      if (this.canvas.id === "native-relief" && this.canvas.isConnected) {
        drawProbe.draws++;
        const transform = document.querySelector("#viewbox").getAttribute("transform");
        const matrix = document.querySelector("#viewbox").transform.baseVal;
        let dom = new DOMMatrix();
        for (let i = 0; i < matrix.numberOfItems; i++) dom = dom.multiply(matrix.getItem(i).matrix);
        const camera = cameras.get(this);
        if (
          !camera ||
          Math.abs(camera[0] - dom.e) > 0.01 ||
          Math.abs(camera[1] - dom.f) > 0.01 ||
          Math.abs(camera[2] - dom.a) > 0.0001
        )
          drawProbe.mismatches.push({ camera, transform });
      }
      return draw.apply(this, args);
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
    window.reliefModule = await import("/Fantasy-Map-Generator/renderers/draw-relief-icons.ts");
    FMG.Layers.hide("precipitation", "population");
    FMG.Layers.show("relief");
    FMG.Dialog.closeAll();
    FMG.zoomTo(600, 400, testScale, 0);
  }, fixture);
  report.map = await page.evaluate(() => ({ points: FMG.grid.cells.i.length, relief: FMG.pack.relief.length }));
  const row = page.locator('#native-relief-controls [data-layer="relief"]');
  const settled = () =>
    page.waitForFunction(
      () => hostModule.inspect()?.reason === "native" && !hostModule.inspect().native?.preparation?.pending
    );
  const select = async name => {
    await row.getByRole("button", { name, exact: true }).click();
    await settled();
  };
  const check = async (name, fn) => {
    await fn();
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
    const result = { channels, max, mean: sum / a.data.length, channelFraction: channels / a.data.length };
    assert.ok(result.channelFraction < 0.0001 && result.mean < 0.001, JSON.stringify(result));
    return result;
  };
  const bufferHash = () =>
    page.evaluate(async () => {
      const gl = document.querySelector("#native-relief").getContext("webgl2");
      const values = new Uint8Array(gl.getBufferParameter(gl.ARRAY_BUFFER, gl.BUFFER_SIZE));
      gl.getBufferSubData(gl.ARRAY_BUFFER, 0, values);
      const words = new Uint32Array(values.buffer);
      const geometry = new Uint32Array((words.length / 4) * 3);
      for (let i = 0; i < words.length / 4; i++) geometry.set(words.subarray(i * 4, i * 4 + 3), i * 3);
      // Texture layers can be reassigned when rebuilding after a scene reorder.
      const digest = await crypto.subtle.digest("SHA-256", geometry);
      return [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, "0")).join("");
    });
  await select("WebGL");
  const mainHash = await bufferHash();
  const baseline = await capture("main");
  await select("Prepared");
  await check(
    "prepared mode matches main-thread geometry buffers and image within pixel tolerance at 100k",
    async () => {
      const preparedHash = await bufferHash();
      assert.equal(preparedHash, mainHash);
      report.bufferHash = mainHash;
      report.pixels = compare(baseline, await capture("prepared"));
    }
  );
  await check("canvas stays on the main thread and only a preparation worker exists", async () => {
    assert.ok(await page.evaluate(() => !!document.querySelector("#native-relief").getContext("webgl2")));
    assert.equal(page.workers().filter(worker => worker.url().includes("relief-prepare.worker")).length, 1);
    assert.equal(page.workers().filter(worker => worker.url().includes("relief-render.worker")).length, 0);
    report.native = await page.evaluate(() => hostModule.inspect().native);
    assert.doesNotMatch(report.native.renderer, /SwiftShader|llvmpipe|softpipe/);
  });
  await check("delayed preparation never supplies the camera used to draw", async () => {
    const worker = page.workers().find(worker => worker.url().includes("relief-prepare.worker"));
    await worker.evaluate(() => {
      const original = globalThis.postMessage.bind(globalThis);
      globalThis.postMessage = (data, options) => {
        setTimeout(() => original(data, options), 250);
      };
    });
    await page.evaluate(async () => {
      drawProbe = { draws: 0, mismatches: [] };
      FMG.pack.relief[0].x += 2;
      await reliefModule.drawRelief();
      for (let i = 0; i < 30; i++) {
        FMG.zoomTo(560 + i * 3, 380 + i, testScale, 0);
        await new Promise(requestAnimationFrame);
      }
    });
    await settled();
    report.alignment = await page.evaluate(() => drawProbe);
    assert.ok(report.alignment.draws >= 20);
    assert.deepEqual(report.alignment.mismatches, []);
    const before = await page.evaluate(() => hostModule.inspect().native.preparation.requested);
    await page.evaluate(async () => {
      for (let i = 0; i < 12; i++) {
        FMG.zoomTo(580 + i * 3, 390 + i, testScale, 0);
        await new Promise(requestAnimationFrame);
      }
    });
    assert.equal(await page.evaluate(() => hostModule.inspect().native.preparation.requested), before);
  });
  await check("coalesced edits apply deltas against the last accepted scene", async () => {
    await page.evaluate(async () => {
      for (let i = 0; i < 12; i++) {
        FMG.pack.relief[0].x += 1;
        if (i === 2) FMG.pack.relief.push({ ...FMG.pack.relief[1], x: 620, y: 400, s: 40 });
        if (i === 7) FMG.pack.relief.reverse();
        if (i === 10) FMG.pack.relief.splice(3, 1);
        await reliefModule.drawRelief();
      }
    });
    await settled();
    report.edits = await page.evaluate(() => hostModule.inspect().native);
    const prepared = await capture("prepared-edited");
    const preparedHash = await bufferHash();
    await select("WebGL");
    assert.equal(await bufferHash(), preparedHash);
    report.editedBufferHash = preparedHash;
    report.editedPixels = compare(prepared, await capture("main-edited"));
  });
  await select("Prepared");
  await check("idle does not draw or request preparation", async () => {
    await page.waitForTimeout(500);
    const before = await page.evaluate(() => ({
      draws: drawProbe.draws,
      preparation: hostModule.inspect().native.preparation
    }));
    await page.waitForTimeout(2000);
    const after = await page.evaluate(() => ({
      draws: drawProbe.draws,
      preparation: hostModule.inspect().native.preparation
    }));
    assert.deepEqual(after, before);
  });
  await check("stopping releases the preparation worker", async () => {
    await row.getByRole("button", { name: "SVG", exact: true }).click();
    await page.waitForTimeout(100);
    assert.equal(page.workers().filter(worker => worker.url().includes("relief-prepare.worker")).length, 0);
    assert.equal(await page.locator("#native-relief").count(), 0);
    assert.ok(await page.locator("#relief use").count());
  });
  assert.deepEqual(report.errors, []);
} finally {
  await writeFile(`${output}/results.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
