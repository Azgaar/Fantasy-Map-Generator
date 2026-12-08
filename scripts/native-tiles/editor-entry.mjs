import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { loadavg } from "node:os";
import { chromium } from "playwright";

const output =
  process.argv.find(x => x.startsWith("--output="))?.slice(9) ?? "docs/research/native-tiles-results/editor-entry";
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
for (const name of ["real-relief", "relief-layer-host", "relief-picking"])
  report.code[name] = createHash("sha256")
    .update(await readFile(`src/experiments/native-tiles/${name}.ts`))
    .digest("hex");
report.controllerHash = createHash("sha256")
  .update(await readFile("src/controllers/physical/relief/relief-editor.ts"))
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
    window.integratedPicking = await import("/Fantasy-Map-Generator/experiments/native-tiles/relief-picking.ts");
    window.Relief = (await import("/Fantasy-Map-Generator/model/physical/relief-generator.ts")).Relief;
    window.Icons = (await import("/Fantasy-Map-Generator/model/icons.ts")).Icons;
    window.viewportModule = await import("/Fantasy-Map-Generator/renderers/viewport/viewport.ts");
    window.reliefModule = await import("/Fantasy-Map-Generator/renderers/draw-relief-icons.ts");
    FMG.pack.relief = JSON.parse(fixture);
    FMG.styles.relief.options.set = "colored";
    FMG.options.app.performance.viewportRedraw = "settled";
    await bench.prepare();
    // Keep the editor visible while isolating map presentation to relief.
    document.querySelector("#relief-benchmark-style").textContent = `
      body, #map {background:white!important}
      #loading, #options, #tooltip, #welcome {display:none!important}
      #viewbox > :not(#relief), #map > g:not(#viewbox) {display:none!important}`;
    window.probe = null;
    const html = Object.getOwnPropertyDescriptor(Element.prototype, "innerHTML");
    Object.defineProperty(Element.prototype, "innerHTML", {
      ...html,
      set(value) {
        const sample = window.probe;
        if (!sample || !["relief", "reliefSetIcons"].includes(this.id)) return html.set.call(this, value);
        const start = performance.now();
        html.set.call(this, value);
        sample.html.push({
          id: this.id,
          startMs: start - sample.started,
          durationMs: performance.now() - start,
          nodes: this.childElementCount
        });
      }
    });
    const hit = document.elementFromPoint;
    document.elementFromPoint = function (...args) {
      const start = performance.now();
      const result = hit.apply(this, args);
      if (window.probe)
        probe.hits.push({
          startMs: start - probe.started,
          durationMs: performance.now() - start,
          tag: result?.tagName,
          index: result?.getAttribute("data-id")
        });
      return result;
    };
    const box = SVGGraphicsElement.prototype.getBBox;
    SVGGraphicsElement.prototype.getBBox = function (...args) {
      const start = performance.now();
      const result = box.apply(this, args);
      if (window.probe) {
        probe.bboxCalls++;
        probe.bboxMs += performance.now() - start;
      }
      return result;
    };
    const dialog = FMG.Dialog.open;
    FMG.Dialog.open = function (id, ...args) {
      const start = performance.now();
      const result = dialog.call(this, id, ...args);
      if (window.probe && id === "reliefEditor")
        probe.dialog = {
          startMs: start - probe.started,
          durationMs: performance.now() - start,
          endMs: performance.now() - probe.started
        };
      return result;
    };
    window.beginProbe = () => {
      window.probe = { started: performance.now(), html: [], hits: [], bboxCalls: 0, bboxMs: 0 };
    };
    window.addEventListener(
      "click",
      event => {
        if (window.armClick && event.isTrusted) {
          window.armClick = false;
          beginProbe();
        }
      },
      true
    );
    window.localPick = point => {
      if (window.useIntegratedPicking) {
        probe.pickedIndex = null;
        integratedPicking.withReliefTarget(document.querySelector("#relief"), point.x, point.y, (_icon, target) => {
          probe.pickedIndex = target.getAttribute("data-id");
        });
        probe.pickSyncMs = performance.now() - probe.started;
        return;
      }

      const { x, y, scale } = viewportModule.viewport;
      const px = (point.x - x) / scale,
        py = (point.y - y) / scale,
        pad = 4 / scale;
      const size = FMG.styles.relief.options.size;
      const candidates = [];
      for (let i = 0; i < FMG.pack.relief.length; i++) {
        const icon = FMG.pack.relief[i],
          drawn = icon.s * size,
          shift = (drawn - icon.s) / 2;
        const left = icon.x - shift,
          top = icon.y - shift;
        if (left > px + pad || top > py + pad || left + drawn < px - pad || top + drawn < py - pad) continue;
        candidates.push({ i, icon, left, top, drawn });
      }
      probe.scanMs = performance.now() - probe.started;
      const start = performance.now();
      const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
      for (const { i, icon, left, top, drawn } of candidates) {
        const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
        use.setAttribute("href", Icons.href(Relief.symbolId(icon, FMG.styles.relief.options.set)));
        use.setAttribute("data-id", String(i));
        use.setAttribute("x", String(left));
        use.setAttribute("y", String(top));
        use.setAttribute("width", String(drawn));
        use.setAttribute("height", String(drawn));
        group.append(use);
      }
      document.querySelector("#relief").append(group);
      probe.materializeMs = performance.now() - start;
      probe.candidates = candidates.length;
      const hit = document.elementFromPoint(point.x, point.y);
      probe.pickedIndex = hit?.getAttribute("data-id");
      group.remove();
      probe.pickSyncMs = performance.now() - probe.started;
    };
    window.finishProbe = async editor => {
      if (editor) {
        while (
          !FMG.Dialog.isOpen("reliefEditor") ||
          !document.querySelector("#reliefSetIcons svg") ||
          document.querySelector("#reliefSetIcons [data-fit]")
        ) {
          if (performance.now() - probe.started > 30000) throw new Error("Editor readiness timed out");
          await new Promise(requestAnimationFrame);
        }
        probe.editorReadyMs = performance.now() - probe.started;
      }
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      const result = {
        ...probe,
        wallMs: performance.now() - probe.started,
        nodes: document.querySelector("#relief").childElementCount,
        host: layerHost.status()
      };
      window.probe = null;
      return result;
    };
  }, fixture);
  await page.evaluate(value => {
    window.useIntegratedPicking = value;
  }, process.argv.includes("--production-picking"));
  const native = () => page.waitForFunction(() => layerHost.status().reason === "native", null, { timeout: 30000 });
  let firstEditor = true;
  for (const scale of (process.argv.find(x => x.startsWith("--scales="))?.slice(9) ?? "1,4,12")
    .split(",")
    .map(Number)) {
    const point = await page.evaluate(async scale => {
      FMG.Dialog.close("reliefEditor");
      window.layerHost?.stop();
      await bench.position(600, 400, scale);
      await reliefModule.drawRelief();
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      // Resolve a painted target using the existing SVG semantics outside the measurement.
      let point;
      for (const use of document.querySelectorAll("#relief use")) {
        const r = use.getBoundingClientRect();
        const x = r.x + r.width / 2,
          y = r.y + r.height / 2;
        if (x < 600 || x > 1100 || y < 200 || y > 650) continue;
        const hit = document.elementFromPoint(x, y);
        if (hit?.closest("#relief") && hit.hasAttribute("data-id")) {
          point = { x, y, index: hit.getAttribute("data-id") };
          break;
        }
      }
      if (!point) throw new Error("No painted target");
      window.referencePoints = [];
      for (const x of [100, 300, 500, 700, 900, 1100])
        for (const y of [100, 300, 500, 700]) {
          const hit = document.elementFromPoint(x, y);
          const index = hit?.closest("#relief") ? hit.getAttribute("data-id") : null;
          referencePoints.push({ x, y, index });
        }
      referencePoints.push(point);
      window.layerHost = hostModule.enable();
      return point;
    }, scale);
    await native();
    report.renderer = await page.evaluate(() => layerHost.status().native.renderer);
    assert.doesNotMatch(report.renderer, /SwiftShader|llvmpipe|softpipe/);
    for (let round = 0; round < 3; round++) {
      const selectedModes = process.argv
        .find(x => x.startsWith("--modes="))
        ?.slice(8)
        .split(",");
      for (const operation of selectedModes ??
        (round % 2
          ? ["handoff", "dialog-svg", "click", "local-pick"]
          : ["click", "handoff", "dialog-svg", "local-pick"])) {
        await page.evaluate(() => {
          FMG.Dialog.close("reliefEditor");
          layerHost.resume();
        });
        await native();
        await page.evaluate(async () => {
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
        });
        if (operation === "dialog-svg")
          await page.evaluate(async () => {
            layerHost.enterEditing();
            await new Promise(requestAnimationFrame);
            await new Promise(requestAnimationFrame);
          });
        let result;
        if (operation === "click") {
          await page.mouse.move(point.x, point.y);
          await page.waitForTimeout(150);
          await page.evaluate(() => {
            window.armClick = true;
          });
          await page.mouse.click(point.x, point.y);
          result = await page.evaluate(() => finishProbe(true));
          assert.equal(result.hits[0]?.index, point.index);
        } else {
          result = await page.evaluate(
            async ({ operation, point }) => {
              beginProbe();
              if (operation === "local-pick") {
                localPick(point);
              } else if (operation === "handoff") {
                layerHost.enterEditing();
                probe.enterSyncMs = performance.now() - probe.started;
                document.elementFromPoint(point.x, point.y);
              } else {
                const use =
                  operation === "dialog-native"
                    ? document.createElementNS("http://www.w3.org/2000/svg", "use")
                    : document.querySelector(`#relief use[data-id="${point.index}"]`);
                if (operation === "dialog-native") use.setAttribute("data-id", point.index);
                const start = performance.now();
                await FMG.Controllers.ReliefEditor.open(use);
                probe.controllerAwaitMs = performance.now() - start;
              }
              return finishProbe(operation.startsWith("dialog-"));
            },
            { operation, point }
          );
        }
        if (operation === "click" && process.argv.includes("--expect-native")) {
          assert.equal(result.host.reason, "native");
          assert.equal(result.host.nativeEditing, true);
          assert.equal(result.nodes, 1);
          assert.equal(result.html.filter(x => x.id === "relief").length, 0);
        }
        report.runs.push({
          scale,
          round,
          operation,
          firstEditorOpen: ["click", "dialog-svg", "dialog-native"].includes(operation) && firstEditor,
          loadAverage: loadavg(),
          ...result
        });
        if (["click", "dialog-svg", "dialog-native"].includes(operation)) firstEditor = false;
        if (operation === "local-pick") {
          assert.equal(result.pickedIndex, point.index);
          assert.equal(result.host.reason, "native");
        }
        console.log(
          scale,
          round,
          operation,
          JSON.stringify({
            wallMs: result.wallMs,
            enterSyncMs: result.enterSyncMs,
            html: result.html,
            hits: result.hits,
            dialog: result.dialog,
            bboxMs: result.bboxMs,
            nodes: result.nodes,
            pickSyncMs: result.pickSyncMs,
            candidates: result.candidates
          })
        );
        await writeFile(`${output}/results.json`, JSON.stringify(report, null, 2));
      }
    }
    if (process.argv.includes("--parity")) {
      await page.evaluate(() => {
        FMG.Dialog.close("reliefEditor");
        layerHost.resume();
      });
      await native();
      const checks = await page.evaluate(async () => {
        const checks = [];
        for (const point of referencePoints) {
          beginProbe();
          localPick(point);
          const result = await finishProbe(false);
          checks.push({
            point,
            pickedIndex: result.pickedIndex ?? null,
            candidates: result.candidates,
            pickSyncMs: result.pickSyncMs,
            nodes: result.nodes,
            reason: result.host.reason
          });
        }
        return checks;
      });
      for (const c of checks) {
        assert.equal(c.pickedIndex, c.point.index);
        assert.equal(c.reason, "native");
        assert.equal(c.nodes, 1);
      }
      (report.parity ??= []).push({ scale, checks });
      console.log("PASS local/full SVG picking", scale, checks.length);
    }
  }
  assert.deepEqual(report.errors, []);
} finally {
  await writeFile(`${output}/results.json`, JSON.stringify(report, null, 2));
  await browser?.close();
  server.kill();
}
