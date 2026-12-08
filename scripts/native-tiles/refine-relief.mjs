import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { cpus, loadavg } from "node:os";
import { chromium } from "playwright";

const dpr = process.argv.includes("--dpr2") ? 2 : 1;
const timing = process.argv.includes("--timing");
const compareHost = process.argv.includes("--host");
const selected = process.argv.find(x => x.startsWith("--variant="))?.slice("--variant=".length);
const output =
  process.env.RESULT_DIR ??
  process.argv.find(x => x.startsWith("--output="))?.slice("--output=".length) ??
  `docs/research/native-tiles-results/refinement-${dpr}${timing ? "-timing" : ""}`;
const source = "docs/research/native-tiles-results/real-map-2-settled-dense/13-0.8-colored-fixture.json";
const fixture = await readFile(source, "utf8");
const variants = [
  { name: "legacy", storage: "atlas", resolution: 512, mipmaps: false, antialias: true },
  { name: "array-linear", storage: "array", resolution: 512, mipmaps: false, antialias: true },
  { name: "mip512", storage: "array", resolution: 512, mipmaps: true, antialias: true },
  { name: "mip256", storage: "array", resolution: 256, mipmaps: true, antialias: true },
  { name: "mip256-no-msaa", storage: "array", resolution: 256, mipmaps: true, antialias: false },
  { name: "mip256-sharp", storage: "array", resolution: 256, mipmaps: true, antialias: false, lodBias: -0.5 },
  { name: "mip512-sharp", storage: "array", resolution: 512, mipmaps: true, antialias: false, lodBias: -0.5 }
];
await mkdir(output, { recursive: true });
const server = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", "5214", "--strictPort"],
  { stdio: "ignore" }
);
let browser;
const report = {
  date: new Date().toISOString(),
  baseline: "5a31ae7f66854da34cbaab8f6218b16915d6fbb0",
  dpr,
  compareHost,
  fixture: source,
  hash: createHash("sha256").update(fixture).digest("hex"),
  variants,
  cases: [],
  errors: []
};
report.host = { model: cpus()[0]?.model, logicalCpus: cpus().length, loadAverage: loadavg() };
const save = () => writeFile(`${output}/results.json`, JSON.stringify(report, null, 2));
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error("Benchmark server exited");
    try {
      ready = (await fetch("http://127.0.0.1:5214/Fantasy-Map-Generator/")).ok;
    } catch {}
    if (ready) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (!ready) throw new Error("Benchmark server unavailable");
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH ?? "/run/current-system/sw/bin/chromium",
    headless: true,
    args: ["--enable-gpu", "--use-angle=gl"]
  });
  report.browser = browser.version();
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: dpr });
  page.on("pageerror", error => report.errors.push(String(error)));
  await page.addInitScript(() => localStorage.setItem("version", "99.0.0"));
  await page.goto("http://127.0.0.1:5214/Fantasy-Map-Generator/?renderer=svg", { waitUntil: "load" });
  await page.waitForFunction(() => window.FMG?.mapHistory.length, null, { timeout: 120000 });
  await page.evaluate(async fixture => {
    window.refinement = await import("/Fantasy-Map-Generator/experiments/native-tiles/real-relief.ts");
    FMG.pack.relief = JSON.parse(fixture);
    FMG.options.app.performance.viewportRedraw = "settled";
  }, fixture);
  for (const set of timing ? ["colored"] : ["simple", "colored"]) {
    const metadata = await page.evaluate(async set => {
      FMG.styles.relief.options.set = set;
      return refinement.prepare();
    }, set);
    const cases = compareHost
      ? ["sibling", "slot"].map(name => ({ ...variants.find(x => x.name === "mip512-sharp"), name }))
      : timing
        ? variants.filter(x => (selected ? ["legacy", selected].includes(x.name) : x.name !== "array-linear"))
        : [{ name: "svg-speed" }, { name: "svg-auto" }, ...variants].filter(x => !selected || x.name === selected);
    const select = async variant => {
      const setup = await page.evaluate(async variant => {
        if (variant.name === "slot" || variant.name === "sibling") {
          window.hostSession?.stop();
          window.hostSession = undefined;
          await refinement.prepare();
        }
        const svg = variant.name.startsWith("svg-");
        document
          .querySelector("#viewbox")
          .setAttribute("shape-rendering", variant.name === "svg-auto" ? "auto" : "optimizeSpeed");
        if (!svg) refinement.configureTextures(variant);
        await refinement.position(600, 400, 1);
        if (variant.name === "slot") {
          const start = performance.now();
          const host = await import("/Fantasy-Map-Generator/experiments/native-tiles/relief-layer-host.ts");
          window.hostSession = await host.enable();
          while (hostSession.status().reason !== "native") {
            if (performance.now() - start > 30000) throw new Error(JSON.stringify(hostSession.status()));
            await new Promise(requestAnimationFrame);
          }
          await new Promise(requestAnimationFrame);
          return { readyMs: performance.now() - start, native: hostSession.status().native };
        }
        const cold = await refinement.selectBackend(svg ? "svg" : "webgl", true);
        return { ...cold, shapeRendering: getComputedStyle(document.querySelector("#relief")).shapeRendering };
      }, variant);
      if (setup.native && /SwiftShader|llvmpipe|softpipe/.test(setup.native.renderer)) throw new Error("Software GPU");
      return setup;
    };
    for (const variant of cases.filter(
      x =>
        (!process.argv.includes("--reference-only") || x.name.startsWith("svg-")) &&
        (!process.argv.includes("--sharp-only") || x.name === "mip256-sharp")
    )) {
      const item = { set, metadata, variant: variant.name, cold: [], runs: [] };
      report.cases.push(item);
      const setup = await select(variant);
      item.cold.push(setup);
      for (const scale of [1, 4, 12]) {
        await page.evaluate(
          async scale => refinement.position(...(scale === 1 ? [600, 400] : [750, 550]), scale),
          scale
        );
        await page.screenshot({ path: `${output}/${set}-${variant.name}-z${scale}.png` });
      }
      await save();
      console.log(JSON.stringify({ set, variant: variant.name, cold: setup, frames: item.runs.length }));
    }
    if (timing) {
      for (let round = -1; round < 3; round++) {
        for (const variant of round % 2 ? [...cases].reverse() : cases) {
          const item = report.cases.find(x => x.set === set && x.variant === variant.name);
          item.cold.push(await select(variant));
          for (const scale of [1, 4, 12]) {
            await page.evaluate(
              async scale => refinement.position(...(scale === 1 ? [600, 400] : [750, 550]), scale),
              scale
            );
            const result = await page.evaluate(() => refinement.gesture("zoom", 48));
            if (result.changes < 24) throw new Error("Camera did not move");
            if (round >= 0) item.runs.push({ scale, round, loadAverage: loadavg(), ...result });
            await save();
          }
          console.log("ROUND", round, variant.name);
        }
      }
    }
  }
  if (report.errors.length) throw new Error(report.errors.join("\n"));
} finally {
  await save();
  await browser?.close();
  server.kill();
}
