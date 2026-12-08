import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const dpr = process.argv.includes("--dpr2") ? 2 : 1;
const redraw = process.argv.includes("--settled") ? "settled" : "continuous";
const legacyTextures = process.argv.includes("--legacy-textures");
const output = resolve(
  process.env.RESULT_DIR ??
    `docs/research/native-tiles-results/${legacyTextures ? "real-map" : "real-map-refined"}${dpr === 2 || redraw !== "continuous" ? `-${dpr}-${redraw}` : ""}`
);
await mkdir(output, { recursive: true });
const server = process.argv.includes("--serve")
  ? spawn(
      process.execPath,
      ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", "5214", "--strictPort"],
      { stdio: "ignore" }
    )
  : undefined;
let browser;
const errors = [];
try {
  if (server) {
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      if (server.exitCode !== null) throw new Error("Benchmark server exited before becoming ready");
      try {
        ready = (await fetch("http://127.0.0.1:5214/Fantasy-Map-Generator/")).ok;
      } catch {}
      if (ready) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (!ready) throw new Error("Benchmark server did not become ready");
  }
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH ?? "/run/current-system/sw/bin/chromium",
    headless: process.argv.includes("--headless"),
    args: process.argv.includes("--headless") ? ["--enable-gpu", "--use-angle=gl"] : []
  });
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: dpr });
  page.on("pageerror", error => {
    errors.push(String(error));
    console.log("PAGE ERROR", String(error));
  });
  page.on("crash", () => console.log("PAGE CRASH"));
  page.on("console", msg => {
    if (msg.type() === "error") console.log("CONSOLE", msg.text().slice(0, 300));
  });
  await page.addInitScript(() => localStorage.setItem("version", "99.0.0"));
  await page.goto("http://127.0.0.1:5214/Fantasy-Map-Generator/?renderer=svg", { waitUntil: "load", timeout: 60000 });
  await page.waitForFunction(() => window.FMG?.mapHistory.length > 0, null, { timeout: 120000 });
  await page.waitForTimeout(1000);
  const state = await page.evaluate(() => ({
    cells: FMG.pack.cells.i.length,
    relief: FMG.pack.relief?.length,
    styles: FMG.styles.relief,
    graph: FMG.options.map.graph,
    layers: FMG.Layers.state,
    performance: FMG.options.app.performance
  }));
  console.log(JSON.stringify(state));
  await writeFile(`${output}/probe.json`, JSON.stringify({ browser: browser.version(), state, errors }, null, 2));
  if (process.argv.includes("--probe")) process.exitCode = 0;
  else {
    const report = {
      browser: browser.version(),
      dpr,
      redraw,
      legacyTextures,
      headless: process.argv.includes("--headless"),
      baseline: "5a31ae7f66854da34cbaab8f6218b16915d6fbb0",
      date: new Date().toISOString(),
      maps: [],
      errors
    };
    const reportFile = `${output}/${process.argv.includes("--smoke") ? "smoke" : "results"}.json`;
    const save = () => writeFile(reportFile, JSON.stringify(report, null, 2));
    const configurations = process.argv.includes("--smoke")
      ? [{ points: 4, density: 0.4, set: "colored" }]
      : [
          { points: 4, density: 0.4, set: "simple" },
          { points: 13, density: 0.4, set: "simple" },
          { points: 13, density: 0.8, set: "colored" }
        ];
    for (const config of configurations.filter(
      x =>
        (!process.argv.includes("--large") || x.points === 13) &&
        (!process.argv.includes("--dense") || x.density === 0.8)
    )) {
      console.log("GENERATE", JSON.stringify(config));
      const data = await page.evaluate(
        async ({ config, redraw, legacyTextures }) => {
          window.reliefBench = await import("/Fantasy-Map-Generator/experiments/native-tiles/real-relief.ts");
          reliefBench.dispose();
          if (legacyTextures)
            reliefBench.configureTextures({ storage: "atlas", resolution: 512, mipmaps: false, antialias: true });
          FMG.Layers.set([]);
          FMG.Pins.set("points", config.points);
          FMG.Pins.set("template", "continents");
          const { generate } = await import("/Fantasy-Map-Generator/app/lifecycle.ts");
          await generate({ seed: "1352", width: 1200, height: 800 });
          FMG.styles.relief.options.set = config.set;
          FMG.styles.relief.options.density = config.density;
          FMG.Relief.generate();
          FMG.options.app.performance.viewportRedraw = redraw;
          const metadata = await reliefBench.prepare();
          const bins = new Map();
          for (const icon of FMG.pack.relief) {
            const key = `${Math.floor((icon.x + icon.s / 2) / 100)},${Math.floor((icon.y + icon.s / 2) / 100)}`;
            bins.set(key, (bins.get(key) || 0) + 1);
          }
          const [key] = [...bins.entries()].sort((a, b) => b[1] - a[1])[0];
          const [bx, by] = key.split(",").map(Number);
          return { metadata, center: [bx * 100 + 50, by * 100 + 50], fixture: JSON.stringify(FMG.pack.relief) };
        },
        { config, redraw, legacyTextures }
      );
      const map = {
        config,
        ...data.metadata,
        center: data.center,
        hash: createHash("sha256").update(data.fixture).digest("hex"),
        cold: [],
        runs: [],
        edits: []
      };
      await writeFile(`${output}/${config.points}-${config.density}-${config.set}-fixture.json`, data.fixture);
      report.maps.push(map);
      await save();
      console.log("MAP", JSON.stringify({ ...map, cold: undefined, runs: undefined, edits: undefined }));
      for (const backend of ["svg", "webgl"]) {
        const cold = await page.evaluate(async backend => {
          await reliefBench.position(600, 400, 1);
          return reliefBench.selectBackend(backend, true);
        }, backend);
        if (cold.native && /SwiftShader|llvmpipe|softpipe/.test(cold.native.renderer)) throw new Error("Software GPU");
        map.cold.push({ backend, ...cold });
      }
      const rounds = process.argv.includes("--smoke") ? 1 : 3;
      const steps = process.argv.includes("--smoke") ? 12 : 48;
      for (const scale of [1, 4, 12]) {
        for (const backend of ["svg", "webgl"]) {
          await page.evaluate(
            async ({ backend, center, scale }) => {
              await reliefBench.selectBackend(backend);
              await reliefBench.position(...(scale === 1 ? [600, 400] : center), scale);
            },
            { backend, center: data.center, scale }
          );
          await page.screenshot({
            path: `${output}/${config.points}-${config.density}-${config.set}-z${scale}-${backend}.png`
          });
        }
        for (const kind of scale === 1 ? ["zoom"] : ["pan", "zoom"]) {
          for (let round = -1; round < rounds; round++) {
            for (const backend of round % 2 ? ["webgl", "svg"] : ["svg", "webgl"]) {
              const result = await page.evaluate(
                async ({ backend, center, scale, kind, steps }) => {
                  await reliefBench.selectBackend(backend);
                  await reliefBench.position(...(scale === 1 ? [600, 400] : center), scale);
                  return reliefBench.gesture(kind, steps);
                },
                { backend, center: data.center, scale, kind, steps }
              );
              if (result.changes < steps / 2) throw new Error(`Camera did not move: ${result.changes}/${steps}`);
              if (round >= 0) map.runs.push({ scale, round, ...result });
              if (round >= 0) await save();
            }
          }
          const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
          console.log(
            "RESULT",
            JSON.stringify({
              config,
              scale,
              kind,
              ...Object.fromEntries(
                ["svg", "webgl"].map(backend => [
                  backend,
                  median(
                    map.runs
                      .filter(x => x.scale === scale && x.kind === kind && x.backend === backend)
                      .map(x => x.gestureMs)
                  )
                ])
              )
            })
          );
        }
      }
      for (const backend of ["svg", "webgl"]) {
        await page.evaluate(async backend => {
          await reliefBench.selectBackend(backend);
          await reliefBench.position(600, 400, 1);
        }, backend);
        for (let i = 0; i < 5; i++)
          map.edits.push({
            backend,
            ...(await page.evaluate(() => reliefBench.editOne(Math.floor(FMG.pack.relief.length / 2))))
          });
      }
      await save();
    }
  }
} finally {
  await browser?.close();
  server?.kill();
}
