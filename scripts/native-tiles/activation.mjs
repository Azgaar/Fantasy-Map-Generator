import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { loadavg } from "node:os";
import { chromium } from "playwright";

const output =
  process.argv.find(x => x.startsWith("--output="))?.slice(9) ?? "docs/research/native-tiles-results/activation";
const fixture = await readFile(
  "docs/research/native-tiles-results/real-map-2-settled-dense/13-0.8-colored-fixture.json",
  "utf8"
);
const report = {
  browser: "",
  dpr: 2,
  hash: createHash("sha256").update(fixture).digest("hex"),
  code: {},
  runs: [],
  errors: []
};
for (const name of ["real-relief", "relief-layer-host"])
  report.code[name] = createHash("sha256")
    .update(await readFile(`src/experiments/native-tiles/${name}.ts`))
    .digest("hex");
await mkdir(output, { recursive: true });
const server = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", "5214", "--strictPort"],
  { stdio: "ignore" }
);
let browser;
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error("Server exited");
    try {
      ready = (await fetch("http://127.0.0.1:5214/Fantasy-Map-Generator/")).ok;
    } catch {}
    if (ready) break;
    await new Promise(r => setTimeout(r, 100));
  }
  if (!ready) throw new Error("Server unavailable");
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    headless: true,
    args: ["--enable-gpu", "--use-angle=gl"]
  });
  report.browser = browser.version();
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 2 });
  page.on("pageerror", e => report.errors.push(String(e)));
  await page.addInitScript(() => localStorage.setItem("version", "99.0.0"));
  await page.goto("http://127.0.0.1:5214/Fantasy-Map-Generator/?renderer=svg", { waitUntil: "load" });
  await page.waitForFunction(() => window.FMG?.mapHistory.length, null, { timeout: 120000 });
  await page.evaluate(async fixture => {
    window.bench = await import("/Fantasy-Map-Generator/experiments/native-tiles/real-relief.ts");
    window.hostModule = await import("/Fantasy-Map-Generator/experiments/native-tiles/relief-layer-host.ts");
    window.reliefModule = await import("/Fantasy-Map-Generator/renderers/draw-relief-icons.ts");
    FMG.pack.relief = JSON.parse(fixture);
    FMG.styles.relief.options.set = "colored";
    FMG.options.app.performance.viewportRedraw = "settled";
    await bench.prepare();
    await bench.position(600, 400, 1);
  }, fixture);
  for (let round = 0; round < 3; round++) {
    await page.evaluate(async () => {
      window.layerHost?.stop();
      await reliefModule.drawRelief();
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    });
    for (const operation of ["cold", "opacity", "size", "geometry", "resume"]) {
      if (operation === "resume")
        await page.evaluate(async () => {
          layerHost.enterEditing();
          FMG.pack.relief[0].x += 1;
          await reliefModule.drawRelief();
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
        });
      const result = await page.evaluate(
        async ({ operation, round }) => {
          const before = window.layerHost?.status();
          const tasks = [];
          const observer = new PerformanceObserver(list => tasks.push(...list.getEntries().map(x => x.duration)));
          observer.observe({ type: "longtask" });
          const start = performance.now();
          if (operation === "cold") window.layerHost = hostModule.enable();
          if (operation === "opacity") {
            FMG.styles.relief.attrs.opacity = round % 2 ? 0.8 : 0.9;
            FMG.StyleWriter.write("relief");
          }
          if (operation === "size") {
            FMG.styles.relief.options.size = 1 + (round + 1) * 0.01;
            FMG.StyleWriter.write("relief");
          }
          if (operation === "geometry") {
            FMG.pack.relief[0].x += 1;
            await reliefModule.drawRelief();
          }
          if (operation === "resume") layerHost.resume();
          await new Promise(requestAnimationFrame);
          while (layerHost.status().reason !== "native" || layerHost.status().pending) {
            if (performance.now() - start > 30000) throw new Error(JSON.stringify(layerHost.status()));
            await new Promise(requestAnimationFrame);
          }
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
          observer.disconnect();
          return { wallMs: performance.now() - start, before, after: layerHost.status(), longTasks: tasks };
        },
        { operation, round }
      );
      assert.doesNotMatch(result.after.native.renderer, /SwiftShader|llvmpipe|softpipe/);
      report.runs.push({ round, operation, loadAverage: loadavg(), ...result });
      console.log(
        operation,
        round,
        JSON.stringify({
          wallMs: result.wallMs,
          activation: result.after.activation,
          timings: result.after.native.timings,
          id: result.after.native.id
        })
      );
      await writeFile(`${output}/results.json`, JSON.stringify(report, null, 2));
    }
  }
  assert.deepEqual(report.errors, []);
} finally {
  await writeFile(`${output}/results.json`, JSON.stringify(report, null, 2));
  await browser?.close();
  server.kill();
}
