import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { loadavg } from "node:os";
import { chromium } from "playwright";

const density = Number(process.argv.find(a => a.startsWith("--density="))?.slice(10) ?? 13);
const rounds = Number(process.argv.find(a => a.startsWith("--rounds="))?.slice(9) ?? 3);
const output =
  process.argv.find(a => a.startsWith("--output="))?.slice(9) ??
  `docs/research/native-tiles-results/analytical-density-${density}`;
await mkdir(output, { recursive: true });
const report = { density, rounds, dpr: 2, viewport: [1200, 800], code: {}, runs: [], errors: [] };
for (const name of [
  "src/experiments/native-tiles/native-primitives.ts",
  "src/experiments/native-tiles/analytical-layer-host.ts",
  "src/experiments/native-tiles/relief-layer-host.ts",
  "src/renderers/draw-precipitation.ts",
  "src/renderers/draw-population.ts",
  "src/renderers/primitive-presentation.ts"
])
  report.code[name] = createHash("sha256")
    .update(await readFile(name))
    .digest("hex");
const server = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", "5214", "--strictPort"],
  { stdio: "ignore" }
);
let browser;
try {
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error("Server exited");
    try {
      if ((await fetch("http://127.0.0.1:5214/Fantasy-Map-Generator/")).ok) break;
    } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    headless: true,
    args: ["--enable-gpu", "--use-angle=gl"]
  });
  report.browser = browser.version();
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 2 });
  page.on("pageerror", e => report.errors.push(String(e)));
  await page.addInitScript(() => localStorage.setItem("version", "99.0.0"));
  await page.goto("http://127.0.0.1:5214/Fantasy-Map-Generator/?renderer=svg");
  await page.waitForFunction(() => window.FMG?.mapHistory.length, null, { timeout: 120000 });
  report.map = await page.evaluate(async density => {
    FMG.Pins.set("points", density);
    FMG.Pins.set("template", "continents");
    FMG.styles.relief.options.density = 0.8;
    FMG.styles.relief.options.set = "colored";
    await (await import("/Fantasy-Map-Generator/app/lifecycle.ts")).generate({
      seed: "analytical-1352",
      width: 1200,
      height: 800
    });
    FMG.options.app.performance.viewportRedraw = "settled";
    window.analytical = await import("/Fantasy-Map-Generator/experiments/native-tiles/analytical-layer-host.ts");
    window.relief = await import("/Fantasy-Map-Generator/experiments/native-tiles/relief-layer-host.ts");
    window.bench = await import("/Fantasy-Map-Generator/experiments/native-tiles/real-relief.ts");
    window.precip = await import("/Fantasy-Map-Generator/renderers/draw-precipitation.ts");
    window.population = await import("/Fantasy-Map-Generator/renderers/draw-population.ts");
    const { Relief } = await import("/Fantasy-Map-Generator/model/physical/relief-generator.ts");
    const { Icons } = await import("/Fantasy-Map-Generator/model/icons.ts");
    if (!FMG.pack.relief?.length) Relief.generate();
    await Icons.loadAll(Relief.requiredIconSets(FMG.pack.relief, FMG.styles.relief.options.set));
    window.liveHosts = [];
    FMG.Layers.hide("relief", "precipitation", "population");
    return {
      gridCells: FMG.grid.cells.i.length,
      packCells: FMG.pack.cells.i.length,
      precipitation: precip.getPrecipitationCircles().length,
      population: Object.fromEntries(Object.entries(population.getPopulationBars()).map(([k, b]) => [k, b.length])),
      relief: FMG.pack.relief.length,
      baseLayers: FMG.Layers.state.active
    };
  }, density);
  const fixture = await page.evaluate(async () =>
    (await import("/Fantasy-Map-Generator/services/io/save.ts")).Save.prepareMapData()
  );
  report.fixtureHash = createHash("sha256").update(fixture).digest("hex");
  await writeFile(`${output}/fixture.map`, fixture);
  console.log("MAP", JSON.stringify(report.map));
  for (let round = 0; round < rounds; round++)
    for (const kind of ["precipitation", "population", "combined"])
      for (const backend of round % 2 ? ["webgl", "svg"] : ["svg", "webgl"]) {
        await page.evaluate(async () => {
          FMG.Layers.hide("relief", "precipitation", "population");
          liveHosts.forEach(h => h.stop());
          liveHosts = [];
          await bench.position(600, 400, 1);
        });
        const activation = await page.evaluate(
          async ({ kind, backend }) => {
            const ids = kind === "combined" ? ["relief", "precipitation", "population"] : [kind];
            const frame = () => new Promise(requestAnimationFrame);
            const longTasks = [];
            const observer = new PerformanceObserver(list =>
              longTasks.push(...list.getEntries().map(x => ({ start: x.startTime, duration: x.duration })))
            );
            observer.observe({ type: "longtask" });
            const start = performance.now();
            if (backend === "svg") FMG.Layers.show(...ids);
            else
              for (const id of ids) liveHosts.push(id === "relief" ? relief.enable() : analytical.enableAnalytical(id));
            const submitMs = performance.now() - start;
            const frames = [];
            let previous = await frame();
            const firstRafMs = performance.now() - start;
            let readyMs = null;
            let readyFrames = liveHosts.every(h => h.status().reason === "native" && !h.status().pending) ? 1 : 0;
            while (performance.now() - start < (kind === "precipitation" ? 1100 : 2900) || readyFrames < 2) {
              const now = await frame();
              frames.push(now - previous);
              previous = now;
              if (liveHosts.every(h => h.status().reason === "native" && !h.status().pending)) readyFrames++;
              else readyFrames = 0;
              if (readyFrames === 2 && readyMs === null) readyMs = performance.now() - start;
              if (performance.now() - start > 30000) throw new Error(JSON.stringify(liveHosts.map(h => h.status())));
            }
            observer.disconnect();
            return {
              submitMs,
              firstRafMs,
              readyMs,
              frames,
              longTasks: longTasks.map(t => ({ start: t.start - start, duration: t.duration })),
              hosts: liveHosts.map(h => h.status()),
              svgCircles: document.querySelectorAll("#precipitation circle").length,
              svgLines: document.querySelectorAll("#population line").length
            };
          },
          { kind, backend }
        );
        for (const h of activation.hosts) assert.doesNotMatch(h.native.renderer, /SwiftShader|llvmpipe|softpipe/);
        await page.evaluate(() => bench.position(600, 400, 4));
        const pan = await page.evaluate(() => bench.gesture("pan", 48));
        const zoom = await page.evaluate(() => bench.gesture("zoom", 48));
        pan.backend = backend;
        zoom.backend = backend;
        const summary = values => {
          const sorted = values.toSorted((a, b) => a - b);
          return {
            p50: sorted[Math.floor(sorted.length * 0.5)],
            p95: sorted[Math.floor(sorted.length * 0.95)],
            over25: values.filter(x => x > 25).length,
            count: values.length
          };
        };
        const run = {
          round,
          kind,
          backend,
          loadAverage: loadavg(),
          activation,
          pan,
          zoom,
          summary: {
            readyMs: activation.readyMs,
            submitMs: activation.submitMs,
            animation: summary(activation.frames),
            pan: summary(pan.times),
            zoom: summary(zoom.times)
          }
        };
        report.runs.push(run);
        console.log("RUN", round, kind, backend, JSON.stringify(run.summary));
        await writeFile(`${output}/results.json`, JSON.stringify(report, null, 2));
      }
  assert.deepEqual(report.errors, []);
} finally {
  await writeFile(`${output}/results.json`, JSON.stringify(report, null, 2));
  await browser?.close();
  server.kill();
}
