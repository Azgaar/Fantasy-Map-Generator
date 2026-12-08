import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
const backend = process.argv.includes("--prepared")
  ? "prepared"
  : process.argv.includes("--worker")
    ? "worker"
    : "main";
const output = process.argv.find(a => a.startsWith("--output="))?.slice(9) ?? "/tmp/fmg-zoom-surface-check";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  args: ["--enable-gpu", "--use-angle=gl"]
});
const report = { checks: [], errors: [] };
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 2 });
  page.on("pageerror", e => report.errors.push(String(e)));
  await page.addInitScript(backend => {
    window.testBackend = backend;
    localStorage.setItem("version", "99.0.0");
  }, backend);
  await page.goto("http://127.0.0.1:5215/Fantasy-Map-Generator/?renderer=svg");
  await page.waitForFunction(() => window.FMG?.mapHistory.length, null, { timeout: 120000 });
  const fixturePath =
    process.argv.find(a => a.startsWith("--fixture="))?.slice(10) ??
    "docs/research/native-tiles-results/analytical-density-4/fixture.map";
  const fixture = await readFile(fixturePath, "utf8");
  await page.evaluate(async fixture => {
    await new Promise(resolve => {
      addEventListener("map:generated", resolve, { once: true });
      FMG.Services.Load.uploadMap(new Blob([fixture]));
    });
    const module = await import("/Fantasy-Map-Generator/experiments/native-tiles/relief-layer-host.ts");
    window.hostModule = { ...module, enable: options => module.enable({ ...options, backend: testBackend }) };
    window.snapshot = await import("/Fantasy-Map-Generator/renderers/map-snapshot.ts");
    window.viewRenderer = await import("/Fantasy-Map-Generator/renderers/viewport/viewport-renderer.ts");
    window.host = hostModule.enable();
    FMG.Dialog.closeAll();
    FMG.zoomTo(600, 400, 4, 0);
    window.beginZoom = async () => {
      document.querySelector("#map").dispatchEvent(
        new WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          clientX: 600,
          clientY: 400,
          deltaY: -30,
          view: window
        })
      );
      await new Promise(requestAnimationFrame);
      if (!host.status({ diagnostics: false }).zoomSurface) throw new Error("Zoom surface did not activate");
    };
  }, fixture);
  await page.waitForFunction(() => host.status({ diagnostics: false }).reason === "native");
  await page.waitForTimeout(500);
  const check = async (name, fn) => {
    const result = await fn();
    assert.ok(result, name);
    report.checks.push({ name, result });
    console.log("PASS", name);
  };
  await check("wheel surface preserves SVG content and shares the camera", () =>
    page.evaluate(async () => {
      const counts = Object.fromEntries(FMG.Layers.all.map(l => [l.id, l.getEl().querySelectorAll("*").length]));
      await beginZoom();
      const surface = document.querySelector("[data-native-zoom]");
      const r = document.querySelector("#native-relief").getBoundingClientRect();
      return (
        surface.firstElementChild.getAttribute("transform") ===
          document.querySelector("#viewbox").getAttribute("transform") &&
        r.x === 0 &&
        r.y === 0 &&
        r.width === 1200 &&
        r.height === 800 &&
        FMG.Layers.all.every(l => l.id === "relief" || l.getEl().querySelectorAll("*").length === counts[l.id])
      );
    })
  );
  await page.waitForTimeout(400);
  await check("gesture end restores the complete original SVG", () =>
    page.evaluate(
      () =>
        !document.querySelector("[data-native-zoom]") &&
        document.querySelector("#relief foreignObject canvas") &&
        FMG.Layers.all.every(l => l.getEl().parentElement.id === l.parent)
    )
  );
  await check("export snapshot during zoom includes all layers and vector relief", () =>
    page.evaluate(async () => {
      await beginZoom();
      const clone = snapshot.cloneMapSvg();
      viewRenderer.ViewportLayers.renderTo(clone);
      return (
        !document.querySelector("[data-native-zoom]") &&
        clone.querySelectorAll("#relief use").length === FMG.pack.relief.length &&
        FMG.Layers.all.every(l => clone.querySelector(`#${l.id}`)) &&
        !clone.querySelector("#relief canvas")
      );
    })
  );
  await page.waitForTimeout(400);
  await check("map saving during zoom restores the scene and excludes transient hosts", () =>
    page.evaluate(async () => {
      await beginZoom();
      const saved = await FMG.Services.Save.prepareMapData();
      return (
        !saved.includes("data-native-zoom") &&
        !saved.includes("native-relief") &&
        saved.includes('id="labels"') &&
        !document.querySelector("[data-native-zoom]")
      );
    })
  );
  await page.waitForTimeout(400);
  await check("layer reorder during zoom survives restoration", () =>
    page.evaluate(async () => {
      const order = FMG.Layers.state.order;
      await beginZoom();
      FMG.Layers.move("relief", "labels");
      const correct =
        !document.querySelector("[data-native-zoom]") &&
        document.querySelector("#relief").nextElementSibling.id === "labels";
      FMG.Layers.restore({ ...FMG.Layers.state, order });
      return correct;
    })
  );
  await page.waitForTimeout(400);
  await check("pointer input returns real SVG event targets before editing", () =>
    page.evaluate(async () => {
      await beginZoom();
      document.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      return (
        !document.querySelector("[data-native-zoom]") &&
        document.querySelector("#labels").parentElement.id === "viewbox"
      );
    })
  );
  await page.waitForTimeout(400);
  await check("real relief click after zoom opens the editor", async () => {
    const point = await page.evaluate(async () => {
      const { withReliefTarget } = await import("/Fantasy-Map-Generator/experiments/native-tiles/relief-picking.ts");
      const { viewport } = await import("/Fantasy-Map-Generator/renderers/viewport/viewport.ts");
      for (const icon of FMG.pack.relief) {
        const x = Math.round(viewport.x + (icon.x + icon.s / 2) * viewport.scale),
          y = Math.round(viewport.y + (icon.y + icon.s / 2) * viewport.scale);
        if (x < 100 || y < 100 || x > 1100 || y > 650) continue;
        let hit = false;
        withReliefTarget(document.querySelector("#relief"), x, y, () => (hit = true));
        if (hit) return { x, y };
      }
    });
    assert.ok(point);
    await page.mouse.click(point.x, point.y);
    await page.waitForFunction(() => FMG.Dialog.isOpen("reliefEditor"));
    await page.evaluate(() => FMG.Dialog.closeAll());
    return true;
  });
  await page.evaluate(async () => {
    await beginZoom();
    window.holdWheel = setInterval(
      () =>
        document.querySelector("#map").dispatchEvent(
          new WheelEvent("wheel", {
            bubbles: true,
            cancelable: true,
            clientX: 600,
            clientY: 400,
            deltaY: 0,
            view: window
          })
        ),
      40
    );
  });
  try {
    await page.screenshot({ path: `${output}/during-zoom.png` });
  } finally {
    await page.evaluate(() => clearInterval(window.holdWheel));
  }
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${output}/after-zoom.png` });
  await page.evaluate(async () => {
    const { NativeRelief } = await import("/Fantasy-Map-Generator/experiments/native-tiles/real-relief.ts");
    window.idleDraws = 0;
    window.originalDraw = NativeRelief.prototype.draw;
    NativeRelief.prototype.draw = function (...args) {
      idleDraws++;
      return originalDraw.apply(this, args);
    };
  });
  const idleBefore = await page.evaluate(() => host.status().native?.draws);
  await page.waitForTimeout(1500);
  const idleAfter = await page.evaluate(() => host.status().native?.draws);
  if (backend === "worker") assert.equal(idleAfter, idleBefore, "worker must not draw while idle");
  await check("zoom leaves no active surface or idle WebGL draws", () =>
    page.evaluate(async () => {
      const { NativeRelief } = await import("/Fantasy-Map-Generator/experiments/native-tiles/real-relief.ts");
      NativeRelief.prototype.draw = originalDraw;
      return idleDraws === 0 && !document.querySelector("[data-native-zoom]");
    })
  );
  await check("hide during zoom removes canvas and restores upper layers", () =>
    page.evaluate(async () => {
      await beginZoom();
      FMG.Layers.hide("relief");
      return (
        !document.querySelector("[data-native-zoom]") &&
        !document.querySelector("#native-relief") &&
        FMG.Layers.all.every(l => l.getEl().parentElement.id === l.parent)
      );
    })
  );
  await page.evaluate(() => FMG.Layers.show("relief"));
  await page.waitForFunction(() => host.status({ diagnostics: false }).reason === "native");
  await page.waitForTimeout(400);
  await check("stop during zoom restores the scene without orphan canvases", () =>
    page.evaluate(async () => {
      await beginZoom();
      host.stop();
      return (
        !document.querySelector("[data-native-zoom]") &&
        !document.querySelector("#native-relief") &&
        FMG.Layers.all.every(l => l.getEl().parentElement.id === l.parent)
      );
    })
  );
  assert.deepEqual(report.errors, []);
} finally {
  await writeFile(`${output}/results.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
