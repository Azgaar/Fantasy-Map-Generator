import { chromium } from "playwright";
import { readFile, writeFile, mkdir } from "node:fs/promises";
const arg = name => process.argv.find(arg => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const prepared = process.argv.includes("--prepared");
const cached = process.argv.includes("--cached");
const scale = Number(arg("scale") ?? 2);
const amplitude = Number(arg("pan") ?? 200);
if (!Number.isFinite(scale) || scale <= 0) throw new Error("Invalid starting scale");
const out = arg("output") ?? "/tmp/fmg-worker-motion";
await mkdir(out, { recursive: true });
const fixture = await readFile(arg("fixture"), "utf8");
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: !process.argv.includes("--headed"),
  args: ["--enable-gpu", "--use-angle=gl"]
});
const report = { runs: [], errors: [], browser: browser.version() };
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 2 });
  page.on("pageerror", e => report.errors.push(String(e)));
  await page.addInitScript(() => {
    localStorage.setItem("version", "99.0.0");
    window.probe = null;
    for (const event of ["wheel", "pointerdown", "pointerup"])
      document.addEventListener(
        event,
        e => {
          if (!window.probe) return;
          probe.events.push({
            type: event,
            time: performance.now(),
            surface: !!document.querySelector("[data-native-zoom]"),
            camera: { ...document.querySelector("#map").__zoom },
            x: e.clientX,
            y: e.clientY
          });
        },
        true
      );
    window.beginProbe = mode => {
      window.probe = {
        start: performance.now(),
        frames: [],
        events: [],
        longTasks: [],
        active: true,
        lastChange: performance.now()
      };
      const observer = new PerformanceObserver(list => {
        probe.longTasks.push(...list.getEntries().map(t => ({ start: t.startTime, duration: t.duration })));
      });
      observer.observe({ type: "longtask" });
      probe.observer = observer;
      function frame(time) {
        if (!probe.active) return;
        const transform = document.querySelector("#viewbox").getAttribute("transform");
        if (!probe.frames.length || transform !== probe.frames.at(-1).transform) probe.lastChange = performance.now();
        const worker = mode === "Worker" ? window.hostModule.inspect()?.native : undefined;
        probe.frames.push({
          time,
          transform,
          camera: { ...document.querySelector("#map").__zoom },
          worker: worker ? { requested: worker.requested, submitted: worker.submitted } : undefined,
          surface: !!document.querySelector("[data-native-zoom]")
        });
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    };
  });
  await page.goto("http://127.0.0.1:5215/Fantasy-Map-Generator/?workerDiagnostics=1");
  await page.waitForFunction(() => window.FMG?.mapHistory.length && document.querySelector("#native-relief-controls"));
  await page.evaluate(async fixture => {
    await new Promise(resolve => {
      addEventListener("map:generated", resolve, { once: true });
      FMG.Services.Load.uploadMap(new Blob([fixture]));
    });
    FMG.Layers.hide("precipitation", "population");
    FMG.Layers.show("relief");
    FMG.Dialog.closeAll();
    FMG.options.app.performance.viewportRedraw = "continuous";
    const driveSource = await (await fetch("/Fantasy-Map-Generator/experiments/native-tiles/drive.ts")).text();
    const hostUrl = driveSource.match(/from "([^"]*\/relief-layer-host\.ts[^"]*)"/)[1];
    window.hostModule = await import(hostUrl);
  }, fixture);
  const client = await page.context().newCDPSession(page);
  await client.send("Performance.enable");
  report.map = await page.evaluate(() => ({
    cells: FMG.grid.cells.i.length,
    relief: FMG.pack.relief.length,
    active: FMG.Layers.state.active,
    performance: FMG.options.app.performance
  }));
  report.focus = await page.evaluate(dense => {
    if (!dense) return { x: 600, y: 400 };
    const counts = new Map();
    for (const icon of FMG.pack.relief) {
      const x = Math.floor((icon.x + icon.s / 2) / 60),
        y = Math.floor((icon.y + icon.s / 2) / 40);
      const key = `${x},${y}`;
      const bin = counts.get(key) ?? { x: x * 60 + 30, y: y * 40 + 20, count: 0 };
      bin.count++;
      counts.set(key, bin);
    }
    return [...counts.values()].sort((a, b) => b.count - a.count)[0];
  }, process.argv.includes("--dense"));
  report.startScaleRequested = scale;
  report.panAmplitude = amplitude;
  const delay = ms => new Promise(r => setTimeout(r, ms));
  for (const [round, mode] of (cached
    ? ["Prepared", "Cached", "SVG", "SVG", "Cached", "Prepared"]
    : prepared
      ? ["WebGL", "Prepared", "SVG", "SVG", "Prepared", "WebGL"]
      : ["WebGL", "Worker", "SVG", "SVG", "Worker", "WebGL"]
  ).entries()) {
    const row = page.locator('#native-relief-controls [data-layer="relief"]');
    await row.getByRole("button", { name: mode, exact: true }).click();
    await page.waitForFunction(
      mode =>
        document.querySelector('#native-relief-controls [data-layer="relief"] span').textContent === `${mode} active`,
      mode
    );
    await page.evaluate(
      ({ focus, scale }) => {
        FMG.Dialog.closeAll();
        FMG.zoomTo(focus.x, focus.y, scale, 0);
      },
      { focus: report.focus, scale }
    );
    await delay(800);
    await client.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 600, y: 400 });
    const startCamera = await page.evaluate(() => ({ ...document.querySelector("#map").__zoom }));
    const resourceBefore = mode === "SVG" ? undefined : await page.evaluate(() => hostModule.inspect());
    const before = Object.fromEntries(
      (await client.send("Performance.getMetrics")).metrics.map(v => [v.name, v.value])
    );
    await page.evaluate(mode => beginProbe(mode), mode);
    const start = performance.now(),
      pending = [];
    for (let i = 0; i < 8; i++) {
      const wait = start + i * 50 - performance.now();
      if (wait > 0) await delay(wait);
      pending.push(
        client.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: 600, y: 400, deltaX: 0, deltaY: -40 })
      );
    }
    // Enter pan immediately; do not wait for wheel acknowledgements or the zoom-end timer.
    pending.push(
      client.send("Input.dispatchMouseEvent", {
        type: "mousePressed",
        button: "left",
        buttons: 1,
        clickCount: 1,
        x: 600,
        y: 400
      })
    );
    const panStart = performance.now();
    for (let i = 1; i <= 90; i++) {
      const wait = panStart + (i * 1000) / 60 - performance.now();
      if (wait > 0) await delay(wait);
      pending.push(
        client.send("Input.dispatchMouseEvent", {
          type: "mouseMoved",
          button: "left",
          buttons: 1,
          x: 600 + amplitude * Math.sin((i / 90) * Math.PI * 2),
          y: 400 + (amplitude / 2) * Math.sin((i / 90) * Math.PI * 4)
        })
      );
    }
    pending.push(
      client.send("Input.dispatchMouseEvent", {
        type: "mouseReleased",
        button: "left",
        buttons: 0,
        clickCount: 1,
        x: 600,
        y: 400
      })
    );
    await Promise.all(pending);
    await page.waitForFunction(() => performance.now() - probe.lastChange > 600, null, { timeout: 30000 });
    const data = await page.evaluate(() => {
      probe.active = false;
      probe.observer.disconnect();
      delete probe.observer;
      return probe;
    });
    const after = Object.fromEntries((await client.send("Performance.getMetrics")).metrics.map(v => [v.name, v.value]));
    const down = data.events.find(e => e.type === "pointerdown"),
      up = data.events.find(e => e.type === "pointerup");
    const wheel = data.events.filter(e => e.type === "wheel" && e.time <= down.time).at(-1);
    const panFrames = data.frames.filter(f => f.time >= down.time && f.time <= up.time);
    const intervals = panFrames
      .slice(1)
      .map((f, i) => f.time - panFrames[i].time)
      .sort((a, b) => a - b);
    const prior = data.frames.filter(f => f.time < down.time).at(-1);
    const change = panFrames.find(f => f.transform !== prior?.transform);
    const resourceAfter = mode === "SVG" ? undefined : await page.evaluate(() => hostModule.inspect());
    const workerSamples = panFrames.filter(f => f.worker);
    const result = {
      round,
      mode,
      resourceBefore,
      resourceAfter,
      startCamera,
      summary: {
        startScale: startCamera.k,
        panStartScale: down.camera.k,
        panEndScale: up.camera.k,
        maxScale: Math.max(...data.frames.map(frame => frame.camera.k)),
        workerAckBehindSamples: workerSamples.filter(f => f.worker.submitted?.sequence !== f.worker.requested).length,
        workerSamples: workerSamples.length,
        surfaceAtPointerDown: down.surface,
        wheelToPointerMs: down.time - wheel.time,
        firstChangedFrameMs: change?.time - down.time,
        panP50: intervals[Math.floor(intervals.length * 0.5)],
        panP95: intervals[Math.floor(intervals.length * 0.95)],
        panMax: Math.max(...intervals),
        panFrames: panFrames.length,
        panEventDurationMs: up.time - down.time
      },
      metrics: Object.fromEntries(
        [
          "TaskDuration",
          "ScriptDuration",
          "LayoutDuration",
          "RecalcStyleDuration",
          "LayoutCount",
          "RecalcStyleCount"
        ].map(k => [k, after[k] - before[k]])
      ),
      ...data
    };
    if (result.summary.maxScale <= startCamera.k * 1.05 || panFrames.length < 3)
      throw new Error("Gesture did not exercise zoom and pan");
    report.runs.push(result);
    await writeFile(`${out}/results.json`, JSON.stringify(report, null, 2));
    console.log(mode, JSON.stringify(result.summary));
  }
  if (report.errors.length) throw new Error(JSON.stringify(report.errors));
} finally {
  await writeFile(`${out}/results.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
