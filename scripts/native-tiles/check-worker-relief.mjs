import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
const { PNG } = require(join(dirname(require.resolve("playwright-core/package.json")), "lib/utilsBundle.js"));
const arg = name => process.argv.find(arg => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const output = arg("output") ?? "/tmp/fmg-worker-check";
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
  await page.addInitScript(() => localStorage.setItem("version", "99.0.0"));
  await page.goto("http://127.0.0.1:5215/Fantasy-Map-Generator/?workerDiagnostics=1");
  await page.waitForFunction(() => window.FMG?.mapHistory.length && document.querySelector("#native-relief-controls"));
  await page.evaluate(async fixture => {
    await new Promise(resolve => {
      addEventListener("map:generated", resolve, { once: true });
      FMG.Services.Load.uploadMap(new Blob([fixture]));
    });
    const driveSource = await (await fetch("/Fantasy-Map-Generator/experiments/native-tiles/drive.ts")).text();
    const hostUrl = driveSource.match(/from "([^"]*\/relief-layer-host\.ts[^"]*)"/)[1];
    window.hostModule = await import(hostUrl);
    window.viewModule = await import("/Fantasy-Map-Generator/renderers/viewport/viewport.ts");
    FMG.Layers.hide("precipitation", "population");
    FMG.Layers.show("relief");
    FMG.Dialog.closeAll();
    FMG.zoomTo(600, 400, 3.75, 0);
  }, fixture);
  report.map = await page.evaluate(() => ({ points: FMG.grid.cells.i.length, relief: FMG.pack.relief.length }));
  const row = page.locator('#native-relief-controls [data-layer="relief"]');
  const settled = () =>
    page.waitForFunction(
      () => {
        const state = hostModule.inspect();
        return (
          state?.reason === "native" &&
          (state.backend !== "worker" ||
            (state.native?.submitted?.sequence === state.native?.requested &&
              state.native?.sceneRevision === state.native?.requestedSceneRevision))
        );
      },
      null,
      { timeout: 30000 }
    );
  const mode = async name => {
    await row.getByRole("button", { name, exact: true }).click();
    try {
      await settled();
    } catch (error) {
      report.failure = await page.evaluate(() => ({
        state: hostModule.inspect(),
        panel: document.querySelector("#native-relief-controls").textContent,
        html: document.querySelector("#relief").innerHTML.slice(0, 1000)
      }));
      throw error;
    }
    await page.waitForFunction(
      name =>
        document.querySelector('#native-relief-controls [data-layer="relief"] span').textContent === `${name} active`,
      name
    );
  };
  const check = async (name, fn) => {
    await fn();
    report.checks.push(name);
    console.log("PASS", name);
  };
  const capture = async (name, path) => {
    await mode(name);
    await page.waitForTimeout(400);
    const hidden = await page.addStyleTag({ content: "body > :not(#map):not(#defElements) { opacity:0!important; }" });
    try {
      return PNG.sync.read(await page.locator("#map").screenshot({ path }));
    } finally {
      await hidden.evaluate(node => node.remove());
    }
  };
  const main = await capture("WebGL", `${output}/main.png`);
  const worker = await capture("Worker", `${output}/worker.png`);
  await check("worker matches main-thread pixels within one channel step on the same 100k map", async () => {
    assert.equal(worker.data.length, main.data.length);
    let channels = 0,
      max = 0,
      sum = 0;
    for (let i = 0; i < main.data.length; i++) {
      const difference = Math.abs(main.data[i] - worker.data[i]);
      if (difference) channels++;
      max = Math.max(max, difference);
      sum += difference;
    }
    report.pixels = { differingChannels: channels, maxChannelError: max, meanChannelError: sum / main.data.length };
    assert.ok(max <= 1 && report.pixels.meanChannelError < 0.001, JSON.stringify(report.pixels));
  });
  await check("visible canvas is transferred and GL lives in a worker", async () => {
    assert.ok(page.workers().some(worker => worker.url().includes("relief-render.worker")));
    assert.equal(
      await page.evaluate(() => {
        try {
          document.querySelector("#native-relief").getContext("webgl2");
          return false;
        } catch (error) {
          return error.name === "InvalidStateError";
        }
      }),
      true
    );
    report.worker = await page.evaluate(() => hostModule.inspect().native);
    assert.doesNotMatch(report.worker.renderer, /SwiftShader|llvmpipe|softpipe/);
  });
  await check("camera burst converges to the latest view without rebuilding resources", async () => {
    const before = await page.evaluate(() => hostModule.inspect().native);
    await page.evaluate(() => {
      for (let i = 0; i < 80; i++) FMG.zoomTo(580 + i, 380 + i / 3, 3.75, 0);
    });
    await settled();
    const after = await page.evaluate(() => ({
      native: hostModule.inspect().native,
      view: { ...viewModule.viewport }
    }));
    assert.equal(after.native.id, before.id);
    assert.deepEqual(after.native.uploads, before.uploads);
    for (const key of ["x", "y", "scale", "width", "height"])
      assert.equal(after.native.submitted[key], after.view[key]);
    report.burst = { requests: after.native.requested - before.requested, draws: after.native.draws - before.draws };
    assert.ok(report.burst.draws <= report.burst.requests);
  });
  await check("resize reaches the worker backing store at device pixel ratio two", async () => {
    await page.evaluate(() => {
      FMG.options.app.viewport = null;
    });
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.waitForFunction(
      () =>
        hostModule.inspect()?.native?.submitted?.width === 1000 &&
        hostModule.inspect()?.native?.submitted?.height === 700
    );
    await settled();
    const state = await page.evaluate(() => ({
      native: hostModule.inspect().native,
      rect: document.querySelector("#native-relief").getBoundingClientRect().toJSON()
    }));
    assert.equal(state.native.submitted.width, 1000);
    assert.equal(state.native.submitted.height, 700);
    assert.equal(state.native.submitted.dpr, 2);
    assert.ok(Math.abs(state.rect.width - 1000) < 0.01);
    assert.ok(Math.abs(state.rect.height - 700) < 0.01);
  });
  await check("worker has no idle draws or uploads", async () => {
    await page.waitForTimeout(700);
    const before = await page.evaluate(() => hostModule.inspect().native);
    await page.waitForTimeout(2000);
    const after = await page.evaluate(() => hostModule.inspect().native);
    assert.equal(after.draws, before.draws);
    assert.equal(after.requested, before.requested);
    assert.deepEqual(after.uploads, before.uploads);
    report.idle = { durationMs: 2000, draws: after.draws - before.draws, requests: after.requested - before.requested };
  });
  await check("switching back to SVG terminates the worker", async () => {
    await row.getByRole("button", { name: "SVG", exact: true }).click();
    await page.waitForFunction(
      () => !document.querySelector("#native-relief") && !!document.querySelector("#relief use")
    );
    await page.waitForTimeout(100);
    assert.equal(page.workers().filter(worker => worker.url().includes("relief-render.worker")).length, 0);
  });
  await check("stopping a worker while its module loads cannot resurrect the canvas", async () => {
    let release;
    let requested;
    const gate = new Promise(resolve => {
      release = resolve;
    });
    const request = new Promise(resolve => {
      requested = resolve;
    });
    const handler = async route => {
      requested();
      await gate;
      try {
        await route.continue();
      } catch (error) {
        if (!String(error).includes("Route is already handled")) throw error;
      }
    };
    await page.route("**/relief-render.worker.ts*", handler);
    try {
      await row.getByRole("button", { name: "Worker", exact: true }).click();
      await request;
      assert.equal(await page.evaluate(() => hostModule.inspect().pending), true);
      await row.getByRole("button", { name: "SVG", exact: true }).click();
    } finally {
      release();
      await page.unroute("**/relief-render.worker.ts*", handler);
    }
    await page.waitForTimeout(300);
    assert.equal(page.workers().filter(worker => worker.url().includes("relief-render.worker")).length, 0);
    assert.equal(await page.locator("#native-relief").count(), 0);
    assert.equal(await row.locator("span").textContent(), "SVG active");
  });
  await check("unavailable canvas transfer falls back to SVG and can recover", async () => {
    await page.evaluate(() => {
      window.savedTransfer = HTMLCanvasElement.prototype.transferControlToOffscreen;
      HTMLCanvasElement.prototype.transferControlToOffscreen = () => {
        throw new Error("Canvas transfer disabled for test");
      };
    });
    try {
      await row.getByRole("button", { name: "Worker", exact: true }).click();
      await page.waitForFunction(() => hostModule.inspect()?.reason.includes("Canvas transfer disabled for test"));
      assert.ok(await page.locator("#relief use").count());
      assert.equal(await page.locator("#native-relief").count(), 0);
    } finally {
      await page.evaluate(() => {
        HTMLCanvasElement.prototype.transferControlToOffscreen = savedTransfer;
      });
    }
    await mode("Worker");
    await row.getByRole("button", { name: "SVG", exact: true }).click();
  });
  assert.deepEqual(report.errors, []);
} finally {
  await writeFile(`${output}/results.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
