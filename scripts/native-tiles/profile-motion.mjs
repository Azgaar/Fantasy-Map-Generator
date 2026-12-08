import { chromium } from "playwright";
import { readFile, writeFile, mkdir } from "node:fs/promises";
const output = process.argv.find(a => a.startsWith("--output="))?.slice(9) ?? "/tmp/fmg-motion-before";
const modes = (process.argv.find(a => a.startsWith("--modes="))?.slice(8) ?? "svg,native,native-adaptive").split(",");
const layers = (process.argv.find(a => a.startsWith("--layers="))?.slice(9) ?? "base,relief").split(",");
const redraw = process.argv.includes("--settled") ? "settled" : "continuous";
const fixturePath =
  process.argv.find(a => a.startsWith("--fixture="))?.slice(10) ??
  "docs/research/native-tiles-results/analytical-density-4/fixture.map";
const fixture = await readFile(fixturePath, "utf8");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  args: ["--enable-gpu", "--use-angle=gl"]
});
const results = [];
try {
  for (const mode of modes) {
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 2 });
    page.on("pageerror", e => console.log("PAGE ERROR", mode, String(e)));
    await page.addInitScript(() => {
      localStorage.setItem("version", "99.0.0");
      window.motion = { gpu: {}, frames: [], active: false, frame: 0 };
      const names = new WeakMap();
      const get = WebGL2RenderingContext.prototype.getUniformLocation;
      WebGL2RenderingContext.prototype.getUniformLocation = function (p, n) {
        const loc = get.call(this, p, n);
        if (loc) names.set(loc, n);
        return loc;
      };
      const uniform = WebGL2RenderingContext.prototype.uniform3f;
      WebGL2RenderingContext.prototype.uniform3f = function (loc, x, y, z) {
        if (names.get(loc) === "camera") motion.gpu[this.canvas.id] = { x, y, k: z, at: performance.now() };
        return uniform.call(this, loc, x, y, z);
      };
      window.beginMotion = () => {
        motion.frames = [];
        motion.lastChange = performance.now();
        motion.active = true;
        const tick = time => {
          if (!motion.active) return;
          const transform = document.querySelector("#viewbox").getAttribute("transform");
          if (!motion.frames.length || transform !== motion.frames.at(-1).transform)
            motion.lastChange = performance.now();
          motion.frames.push({
            time,
            transform,
            gpu: { ...motion.gpu }
          });
          motion.frame = requestAnimationFrame(tick);
        };
        motion.frame = requestAnimationFrame(tick);
      };
      window.endMotion = () => {
        motion.active = false;
        cancelAnimationFrame(motion.frame);
        return motion.frames;
      };
    });
    await page.goto(
      mode === "live"
        ? "https://azgaar.github.io/Fantasy-Map-Generator/"
        : "http://127.0.0.1:5215/Fantasy-Map-Generator/?renderer=svg"
    );
    await page.waitForFunction(() => window.FMG?.mapHistory.length, null, { timeout: 120000 });
    await page.evaluate(
      async ({ fixture, redraw }) => {
        await new Promise(resolve => {
          addEventListener("map:generated", resolve, { once: true });
          FMG.Services.Load.uploadMap(new Blob([fixture]));
        });
        FMG.options.app.performance.viewportRedraw = redraw;
        FMG.Dialog.closeAll();
      },
      { fixture, redraw }
    );
    await page.waitForTimeout(3500);
    const meta = await page.evaluate(() => ({
      title: document.title,
      cells: FMG.grid.cells.i.length,
      relief: FMG.pack.relief?.length,
      performance: FMG.options.app.performance,
      active: FMG.Layers.state.active
    }));
    const client = await page.context().newCDPSession(page);
    await client.send("Performance.enable");
    for (const layer of layers) {
      await page.evaluate(
        async ({ mode, layer }) => {
          FMG.Layers.hide("relief", "precipitation", "population");
          window.motionHost?.stop();
          window.motionHost = undefined;
          if (layer !== "base") {
            if (mode.startsWith("native"))
              window.motionHost = (
                await import("/Fantasy-Map-Generator/experiments/native-tiles/relief-layer-host.ts")
              ).enable({ zoomSurface: mode === "native-adaptive" });
            else FMG.Layers.show("relief");
          }
          FMG.zoomTo(600, 400, 4, 0);
        },
        { mode, layer }
      );
      if (mode.startsWith("native") && layer !== "base")
        await page.waitForFunction(() => motionHost.status({ diagnostics: false }).reason === "native");
      if (mode === "native-promoted")
        await page.evaluate(() => {
          document.querySelectorAll("[data-native-relief] canvas").forEach(canvas => {
            canvas.style.transform = "translateZ(0)";
            canvas.style.willChange = "transform";
          });
        });
      if (mode === "native-overlay")
        await page.evaluate(() => {
          const canvas = document.querySelector("[data-native-relief] canvas");
          document.body.append(canvas);
          Object.assign(canvas.style, { position: "fixed", left: "0", top: "0", zIndex: "1" });
        });
      if (mode === "native-bands")
        await page.evaluate(async () => {
          const map = document.querySelector("#map"),
            viewbox = document.querySelector("#viewbox");
          const upperSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          upperSvg.id = "motion-upper";
          const computed = getComputedStyle(map);
          for (const name of [
            "fill",
            "fillRule",
            "color",
            "fontFamily",
            "fontSize",
            "shapeRendering",
            "textRendering",
            "imageRendering"
          ])
            upperSvg.style[name] = computed[name];
          upperSvg.setAttribute("width", map.getAttribute("width"));
          upperSvg.setAttribute("height", map.getAttribute("height"));
          Object.assign(upperSvg.style, { position: "fixed", left: "0", top: "0", pointerEvents: "none", zIndex: "2" });
          const upper = viewbox.cloneNode(false);
          upper.id = "motion-upper-view";
          let next = document.querySelector("#relief").nextElementSibling;
          while (next) {
            const item = next;
            next = next.nextElementSibling;
            upper.append(item);
          }
          upperSvg.append(upper);
          let hud = viewbox.nextElementSibling;
          while (hud) {
            const item = hud;
            hud = hud.nextElementSibling;
            upperSvg.append(item);
          }
          const canvas = document.querySelector("[data-native-relief] canvas");
          document.body.append(canvas, upperSvg);
          Object.assign(canvas.style, { position: "fixed", left: "0", top: "0", zIndex: "1" });
          const { onViewportChange } = await import("/Fantasy-Map-Generator/ui/map/zoom.ts");
          const sync = () => upper.setAttribute("transform", viewbox.getAttribute("transform"));
          sync();
          onViewportChange(sync);
        });
      if (mode === "native-root" || mode === "native-root-split")
        await page.evaluate(async mode => {
          const map = document.querySelector("#map"),
            viewbox = document.querySelector("#viewbox");
          const original = document.querySelector("[data-native-relief]");
          const surface = document.createElementNS("http://www.w3.org/2000/svg", "foreignObject");
          surface.setAttribute("width", original.getAttribute("width"));
          surface.setAttribute("height", original.getAttribute("height"));
          surface.style.pointerEvents = "none";
          surface.dataset.motionRoot = "";
          surface.append(original.querySelector("canvas"));
          viewbox.after(surface);
          if (mode === "native-root-split") {
            const upper = document.createElementNS("http://www.w3.org/2000/svg", "g");
            let next = document.querySelector("#relief").nextElementSibling;
            while (next) {
              const item = next;
              next = next.nextElementSibling;
              upper.append(item);
            }
            surface.after(upper);
            const { onViewportChange } = await import("/Fantasy-Map-Generator/ui/map/zoom.ts");
            const sync = () => upper.setAttribute("transform", viewbox.getAttribute("transform"));
            sync();
            onViewportChange(sync);
          }
        }, mode);
      if (mode === "native-composited" || mode === "native-css")
        await page.evaluate(async mode => {
          const slot = document.querySelector("[data-native-relief]");
          slot.style.willChange = "transform";
          document.querySelector("#relief").style.willChange = "transform";
          document.querySelector("#viewbox").style.willChange = "transform";
          if (mode === "native-css") {
            const { NativeRelief } = await import("/Fantasy-Map-Generator/experiments/native-tiles/real-relief.ts");
            const { viewport } = await import("/Fantasy-Map-Generator/renderers/viewport/viewport.ts");
            const draw = NativeRelief.prototype.draw;
            NativeRelief.prototype.draw = function () {
              draw.call(this);
              const { x, y, scale } = viewport;
              const slot = this.canvas.parentElement;
              slot.removeAttribute("transform");
              slot.style.transform = `matrix(${1 / scale},0,0,${1 / scale},${-x / scale},${-y / scale})`;
              const viewbox = document.querySelector("#viewbox");
              viewbox.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
            };
          }
        }, mode);
      if (mode === "native-sized")
        await page.evaluate(async () => {
          const { NativeRelief } = await import("/Fantasy-Map-Generator/experiments/native-tiles/real-relief.ts");
          const { viewport } = await import("/Fantasy-Map-Generator/renderers/viewport/viewport.ts");
          const draw = NativeRelief.prototype.draw;
          NativeRelief.prototype.draw = function () {
            draw.call(this);
            const { x, y, scale, width, height } = viewport;
            const slot = this.canvas.parentElement;
            slot.removeAttribute("transform");
            slot.setAttribute("x", String(-x / scale));
            slot.setAttribute("y", String(-y / scale));
            slot.setAttribute("width", String(width / scale));
            slot.setAttribute("height", String(height / scale));
            this.canvas.style.width = `${width / scale}px`;
            this.canvas.style.height = `${height / scale}px`;
          };
        });
      if (mode === "native-cached" || mode === "native-anchored")
        await page.evaluate(async mode => {
          const { NativeRelief } = await import("/Fantasy-Map-Generator/experiments/native-tiles/real-relief.ts");
          const { viewport } = await import("/Fantasy-Map-Generator/renderers/viewport/viewport.ts");
          const draw = NativeRelief.prototype.draw,
            anchors = new WeakMap();
          NativeRelief.prototype.draw = function () {
            const current = { ...viewport },
              pad = 128;
            let anchor = anchors.get(this);
            const ratio = anchor ? current.scale / anchor.scale : 1;
            const left = anchor ? current.x - anchor.x * ratio : 1,
              top = anchor ? current.y - anchor.y * ratio : 1;
            if (
              !anchor ||
              (mode !== "native-anchored" &&
                (ratio < 0.8 ||
                  ratio > 1.25 ||
                  left > 0 ||
                  top > 0 ||
                  left + anchor.width * ratio < current.width ||
                  top + anchor.height * ratio < current.height))
            ) {
              anchor = {
                ...current,
                x: current.x + pad,
                y: current.y + pad,
                width: current.width + 2 * pad,
                height: current.height + 2 * pad
              };
              Object.assign(viewport, anchor);
              try {
                draw.call(this);
              } finally {
                Object.assign(viewport, current);
              }
              anchors.set(this, anchor);
            }
            const { x, y, scale, width, height } = anchor,
              slot = this.canvas.parentElement;
            slot.setAttribute("transform", `matrix(${1 / scale} 0 0 ${1 / scale} ${-x / scale} ${-y / scale})`);
            slot.setAttribute("width", String(width));
            slot.setAttribute("height", String(height));
          };
        }, mode);
      if (mode === "native-static")
        await page.evaluate(async () => {
          const { NativeRelief } = await import("/Fantasy-Map-Generator/experiments/native-tiles/real-relief.ts");
          NativeRelief.prototype.draw = function () {};
        });
      await page.waitForTimeout(800);
      for (const gesture of ["pan", "wheel", "trackpad"]) {
        await page.evaluate(() => {
          FMG.Dialog.closeAll();
          FMG.zoomTo(600, 400, 4, 0);
        });
        await page.waitForTimeout(250);
        const before = Object.fromEntries(
          (await client.send("Performance.getMetrics")).metrics.map(x => [x.name, x.value])
        );
        await page.evaluate(() => beginMotion());
        const start = performance.now(),
          sent = [],
          pending = [];
        const count = gesture === "wheel" ? 24 : 120;
        if (gesture === "pan")
          await client.send("Input.dispatchMouseEvent", {
            type: "mousePressed",
            button: "left",
            buttons: 1,
            clickCount: 1,
            x: 600,
            y: 400
          });
        for (let i = 0; i < count; i++) {
          const wait = start + (i * 2000) / count - performance.now();
          if (wait > 0) await new Promise(r => setTimeout(r, wait));
          const at = performance.now() - start;
          const request =
            gesture === "pan"
              ? client.send("Input.dispatchMouseEvent", {
                  type: "mouseMoved",
                  button: "left",
                  buttons: 1,
                  x: 600 + 150 * Math.sin((i / (count - 1)) * Math.PI * 2),
                  y: 400 + 60 * Math.sin((i / (count - 1)) * Math.PI * 2)
                })
              : client.send("Input.dispatchMouseEvent", {
                  type: "mouseWheel",
                  x: 600,
                  y: 400,
                  deltaX: 0,
                  deltaY: (i < count / 2 ? -1 : 1) * (gesture === "wheel" ? 50 : 10)
                });
          pending.push(request.then(() => sent.push({ index: i, at, ack: performance.now() - start })));
        }
        await Promise.all(pending);
        sent.sort((a, b) => a.index - b.index);
        if (gesture === "pan")
          await client.send("Input.dispatchMouseEvent", {
            type: "mouseReleased",
            button: "left",
            buttons: 0,
            clickCount: 1,
            x: 600,
            y: 400
          });
        const inputEnd = performance.now() - start;
        await page.waitForFunction(() => performance.now() - motion.lastChange > 600, null, { timeout: 20000 });
        const drainMs = performance.now() - start - inputEnd;
        const sampled = await page.evaluate(() => endMotion());
        const lastChange = sampled.findLastIndex((f, i) => i && f.transform !== sampled[i - 1].transform);
        const frames = sampled.slice(0, Math.max(2, lastChange + 2));
        const after = Object.fromEntries(
          (await client.send("Performance.getMetrics")).metrics.map(x => [x.name, x.value])
        );
        const intervals = frames.slice(1).map((f, i) => f.time - frames[i].time);
        const sorted = intervals.toSorted((a, b) => a - b);
        const changes = frames.filter((f, i) => i && f.transform !== frames[i - 1].transform);
        const summary = {
          p50: sorted[Math.floor(sorted.length * 0.5)],
          p95: sorted[Math.floor(sorted.length * 0.95)],
          max: Math.max(...intervals),
          over25: intervals.filter(t => t > 25).length,
          frames: frames.length,
          changes: changes.length,
          inputEnd,
          drainMs,
          changeIntervals: changes.slice(1).map((f, i) => f.time - changes[i].time)
        };
        const metrics = Object.fromEntries(
          [
            "TaskDuration",
            "ScriptDuration",
            "LayoutDuration",
            "RecalcStyleDuration",
            "LayoutCount",
            "RecalcStyleCount"
          ].map(k => [k, after[k] - before[k]])
        );
        const state = await page.evaluate(() => ({
          active: FMG.Layers.state.active,
          native: window.motionHost?.status({ diagnostics: false }),
          counts: Object.fromEntries(
            FMG.Layers.all.map(layer => [layer.id, layer.getEl().querySelectorAll("*").length])
          ),
          svgStyle: {
            shapeRendering: getComputedStyle(document.querySelector("#map")).shapeRendering,
            fillRule: getComputedStyle(document.querySelector("#map")).fillRule
          }
        }));
        const run = { mode, layer, gesture, meta, state, summary, metrics, frames, sent };
        results.push(run);
        await writeFile(`${output}/results.json`, JSON.stringify(results, null, 2));
        console.log(
          mode,
          layer,
          gesture,
          JSON.stringify({ summary: { ...summary, changeIntervals: undefined }, metrics })
        );
      }
    }
    if (process.argv.includes("--capture")) {
      await page.evaluate(() => {
        FMG.zoomTo(600, 400, 4, 0);
        FMG.Dialog.closeAll();
      });
      await page.waitForFunction(
        () => document.querySelector("#viewbox").getAttribute("transform") === "translate(-1800 -1200) scale(4)"
      );
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${output}/${mode}.png` });
      const bounds = await page.evaluate(() => {
        const canvas = document.querySelector("#native-relief"),
          r = canvas?.getBoundingClientRect();
        return { rect: r?.toJSON(), connected: canvas?.isConnected, camera: motion.gpu };
      });
      await writeFile(`${output}/${mode}-bounds.json`, JSON.stringify(bounds, null, 2));
    }
    await page.close();
  }
} finally {
  await browser.close();
}
