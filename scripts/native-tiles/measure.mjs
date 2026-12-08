import { mkdir, writeFile } from "node:fs/promises";
import { cpus, release } from "node:os";
import { resolve } from "node:path";
import { chromium } from "playwright";

const output = resolve(process.env.RESULT_DIR || "docs/research/native-tiles-results");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/run/current-system/sw/bin/chromium",
  headless: false
});
const report = { date: new Date().toISOString(), os: release(), cpu: cpus()[0].model, runs: [], errors: [] };
try {
  report.browser = browser.version();
  const page = await browser.newPage({ viewport: { width: 1200, height: 1200 }, deviceScaleFactor: 1 });
  page.on("pageerror", error => report.errors.push(String(error)));
  await page.goto(`${process.env.FMG_URL || "http://127.0.0.1:5213"}/experiments/native-tiles/index.html`);
  report.gpu = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2");
    if (!gl) throw new Error("WebGL2 unavailable");
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = String(gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return renderer;
  });
  console.log(JSON.stringify({ browser: report.browser, gpu: report.gpu, cpu: report.cpu }));
  if (/SwiftShader|llvmpipe|softpipe|unknown/i.test(report.gpu) || report.gpu === "WebKit WebGL") {
    throw new Error("No verified hardware renderer; refusing a hardware performance claim");
  }
  const cases = [
    { count: 100000, pixels: 512, zoom: 0.25 },
    { count: 100000, pixels: 1024, zoom: 0.25 },
    { count: 10000, pixels: 512, zoom: 1 },
    { count: 100000, pixels: 512, zoom: 1 },
    { count: 100000, pixels: 1024, zoom: 1 },
    { count: 100000, pixels: 512, zoom: 4 },
    { count: 100000, pixels: 1024, zoom: 4 },
    { count: 100000, pixels: 512, zoom: 12 }
  ];
  for (const config of cases) {
    const measurement = await page.evaluate(async config => {
      const tasks = [];
      const observer = new PerformanceObserver(list => tasks.push(...list.getEntries().map(entry => entry.duration)));
      observer.observe({ type: "longtask" });
      try {
        const result = await window.nativeTileBenchmark({ ...config, rounds: 7 });
        return { ...result, longTasks: tasks };
      } finally {
        observer.disconnect();
      }
    }, config);
    if (/SwiftShader|llvmpipe|softpipe/i.test(measurement.renderer)) throw new Error("Worker uses software rendering");
    report.runs.push(measurement);
    await writeFile(`${output}/transport.json`, JSON.stringify(report, null, 2));
    const med = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
    console.log(
      JSON.stringify({
        ...config,
        ...Object.fromEntries(
          ["svg", "bitmap"].map(sink => {
            const batches = measurement.rows.filter(row => row.sink === sink && "batchInstallMs" in row);
            return [
              sink,
              { install: med(batches.map(row => row.batchInstallMs)), ready: med(batches.map(row => row.batchReadyMs)) }
            ];
          })
        )
      })
    );
  }
  report.pixelCheck = await page.evaluate(() => window.nativeTileVerify());
  console.log(JSON.stringify({ pixelCheck: report.pixelCheck }));
  await page.addStyleTag({
    content: "body, main { margin: 0; max-width: none; } #preview { width: 1024px; height: 1024px; }"
  });
  for (const sink of ["svg", "bitmap"]) {
    await page.evaluate(async sink => {
      await window.nativeTileBenchmark({ count: 100000, pixels: 512, zoom: 1, rounds: 1, sink });
    }, sink);
    await page.locator("#preview").screenshot({ path: `${output}/${sink}.png` });
  }
  await writeFile(`${output}/transport.json`, JSON.stringify(report, null, 2));
  if (report.errors.length) throw new Error(report.errors.join("\n"));
} finally {
  await browser.close();
}
