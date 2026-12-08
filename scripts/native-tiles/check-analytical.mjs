import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const output = "docs/research/native-tiles-results/analytical-checks";
await mkdir(output, { recursive: true });
const report = { checks: [], errors: [] };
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
    await new Promise(resolve => setTimeout(resolve, 100));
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
  await page.evaluate(async () => {
    FMG.Pins.set("points", 4);
    FMG.Pins.set("template", "continents");
    await (await import("/Fantasy-Map-Generator/app/lifecycle.ts")).generate({
      seed: "analytical-1352",
      width: 1200,
      height: 800
    });
    window.hosts = await import("/Fantasy-Map-Generator/experiments/native-tiles/analytical-layer-host.ts");
    window.precip = await import("/Fantasy-Map-Generator/renderers/draw-precipitation.ts");
    window.population = await import("/Fantasy-Map-Generator/renderers/draw-population.ts");
    window.views = await import("/Fantasy-Map-Generator/renderers/viewport/viewport-renderer.ts");
    window.precHost = hosts.enableAnalytical("precipitation");
    window.popHost = hosts.enableAnalytical("population");
  });
  const check = async (name, fn) => {
    const result = await fn();
    assert.ok(result, name);
    report.checks.push(name);
    console.log("PASS", name);
  };
  console.log("STATUS", await page.evaluate(() => [precHost.status(), popHost.status()]));
  await check("Both layers use hardware WebGL, no per-item SVG nodes", () =>
    page.evaluate(
      () =>
        [precHost, popHost].every(
          h => h.status().reason === "native" && !/SwiftShader|llvmpipe|softpipe/.test(h.status().native.renderer)
        ) && !document.querySelector("#precipitation circle, #population line")
    )
  );
  await check("Canonical geometry counts and 16 bytes per instance", () =>
    page.evaluate(() => {
      const bars = population.getPopulationBars();
      return (
        precHost.status().native.instances === precip.getPrecipitationCircles().length &&
        popHost.status().native.instances === bars.rural.length + bars.urban.length &&
        popHost.status().native.instanceBytes === (bars.rural.length + bars.urban.length) * 16
      );
    })
  );
  await check("Wind arrows remain SVG", () =>
    page.evaluate(() => !!document.querySelector("#precipitation #wind text"))
  );
  await check("Animation is active on entry", () =>
    page.evaluate(() => precHost.status().animating && popHost.status().animating)
  );
  await page.waitForTimeout(2700);
  await check("Animations stop; idle does not upload or redraw", async () => {
    const before = await page.evaluate(() => [precHost.status(), popHost.status()]);
    await page.waitForTimeout(200);
    const after = await page.evaluate(() => [precHost.status(), popHost.status()]);
    return before.every(
      (h, i) =>
        !h.animating && h.native.frames === after[i].native.frames && h.native.uploads === after[i].native.uploads
    );
  });
  await check("Export clone contains all final vectors and no primitive canvas", () =>
    page.evaluate(() => {
      const clone = document.querySelector("#map").cloneNode(true);
      views.ViewportLayers.renderTo(clone);
      const circles = [...clone.querySelectorAll("#precipitation circle")];
      const bars = [...clone.querySelectorAll("#population line")];
      const expectedCircles = precip.getPrecipitationCircles();
      const expectedBars = Object.values(population.getPopulationBars()).flat();
      return (
        !clone.querySelector("[data-native-primitives]") &&
        circles.length === expectedCircles.length &&
        bars.length === expectedBars.length &&
        circles.every((c, i) => +c.getAttribute("r") === expectedCircles[i][2]) &&
        bars.every((b, i) => +b.getAttribute("y2") === expectedBars[i][2]) &&
        !!document.querySelector("#native-population")
      );
    })
  );
  await check("Save contains no transient primitive canvases or foreignObjects", () =>
    page.evaluate(async () => {
      const data = (await import("/Fantasy-Map-Generator/services/io/save.ts")).Save.prepareMapData();
      return (
        !data.includes("data-native-primitives") &&
        !data.includes('id="native-population"') &&
        !data.includes('id="native-precipitation"')
      );
    })
  );
  await check("Fractional zoom aligns viewport slots without uploading geometry", async () => {
    const before = await page.evaluate(() => [precHost.status().native.uploads, popHost.status().native.uploads]);
    await page.evaluate(() => FMG.zoomTo(575.25, 382.75, 3.25, 0));
    await page.waitForTimeout(150);
    return page.evaluate(before => {
      const map = document.querySelector("#map").getBoundingClientRect();
      const aligned = [...document.querySelectorAll("[data-native-primitives]")].every(s => {
        const r = s.getBoundingClientRect();
        return Math.abs(r.x - map.x) < 0.01 && Math.abs(r.y - map.y) < 0.01 && Math.abs(r.width - map.width) < 0.01;
      });
      return aligned && precHost.status().native.uploads === before[0] && popHost.status().native.uploads === before[1];
    }, before);
  });
  await page.setViewportSize({ width: 1100, height: 750 });
  await page.waitForTimeout(200);
  await check("Resize updates backing resolution at DPR2", () =>
    page.evaluate(
      () =>
        document.querySelector("#native-population").width === 2200 &&
        document.querySelector("#native-precipitation").height === 1500
    )
  );
  await page.setViewportSize({ width: 1200, height: 800 });
  await check("Layer reorder keeps canvas in its SVG layer", () =>
    page.evaluate(() => {
      FMG.Layers.move("precipitation", "population");
      return (
        document.querySelector("#native-population").closest("g").id === "population" &&
        document.querySelector("#native-precipitation").closest("g").id === "precipitation"
      );
    })
  );
  await page.evaluate(() => {
    FMG.styles.population.options.type = "cells";
    FMG.Layers.draw("population");
  });
  await check("Population shaded cells fall back to SVG and release WebGL", () =>
    page.evaluate(
      () =>
        popHost.status().reason === "shaded cells" &&
        !popHost.status().native &&
        !!document.querySelector('[data-group="populationCells"] path')
    )
  );
  await page.evaluate(() => {
    FMG.styles.population.options.type = "bars";
    FMG.Layers.draw("population");
  });
  await check("Switching back to bars restores native rendering", () =>
    page.evaluate(
      () => popHost.status().reason === "native" && !document.querySelector('[data-group="populationCells"] path')
    )
  );
  await page.evaluate(() => {
    FMG.styles.precipitation.attrs["stroke-dasharray"] = "2 2";
    FMG.StyleWriter.write("precipitation");
  });
  await page.waitForTimeout(100);
  await check("Dashed circles use SVG fallback", () =>
    page.evaluate(
      () => precHost.status().reason === "dashed stroke" && !!document.querySelector("#precipitation circle")
    )
  );
  await page.evaluate(() => {
    FMG.styles.precipitation.attrs["stroke-dasharray"] = null;
    FMG.StyleWriter.write("precipitation");
  });
  await page.waitForTimeout(100);
  await check("Compatible style restores WebGL", () => page.evaluate(() => precHost.status().reason === "native"));
  await page.evaluate(() => {
    FMG.styles.population.attrs["stroke-linecap"] = "round";
    FMG.StyleWriter.write("population");
  });
  await page.waitForTimeout(100);
  await check("Unsupported line caps use SVG fallback", () =>
    page.evaluate(() => popHost.status().reason === "line caps" && !!document.querySelector("#population line"))
  );
  await page.evaluate(() => {
    FMG.styles.population.attrs["stroke-linecap"] = "butt";
    FMG.StyleWriter.write("population");
    FMG.styles.precipitation.attrs.opacity = 0.5;
    FMG.StyleWriter.write("precipitation");
  });
  await page.waitForTimeout(100);
  await check("Layer opacity remains on parent exactly once", () =>
    page.evaluate(
      () =>
        getComputedStyle(document.querySelector("#precipitation")).opacity === "0.5" &&
        getComputedStyle(document.querySelector("#native-precipitation")).opacity === "1"
    )
  );
  await page.evaluate(() => {
    FMG.Layers.hide("precipitation", "population");
  });
  await check("Hiding releases both renderers and animation frames", () =>
    page.evaluate(
      () =>
        [precHost, popHost].every(h => !h.status().native && !h.status().animating) &&
        !document.querySelector("[data-native-primitives]")
    )
  );
  await page.evaluate(() => FMG.Layers.show("precipitation", "population"));
  await check("Showing hidden layers rebuilds renderers", () =>
    page.evaluate(() => [precHost, popHost].every(h => h.status().reason === "native"))
  );
  await page.evaluate(() =>
    document
      .querySelector("#native-precipitation")
      .getContext("webgl2")
      .getExtension("WEBGL_lose_context")
      .loseContext()
  );
  await page.waitForTimeout(200);
  await check("Context loss switches safely to SVG", () =>
    page.evaluate(
      () =>
        precHost.status().reason === "context lost" &&
        !precHost.status().native &&
        !!document.querySelector("#precipitation circle")
    )
  );
  await page.evaluate(() => {
    precHost = hosts.enableAnalytical("precipitation");
    FMG.Layers.eraseAll();
  });
  await check("World erasure releases renderers before redraw", () =>
    page.evaluate(
      () => [precHost, popHost].every(h => !h.status().native) && !document.querySelector("[data-native-primitives]")
    )
  );
  await page.evaluate(() => {
    FMG.Layers.drawAll();
    FMG.zoomTo(600, 400, 1, 0);
  });
  await page.waitForTimeout(2800);
  await check("Draw after erasure restores both layers", () =>
    page.evaluate(() => [precHost, popHost].every(h => h.status().reason === "native"))
  );
  await check("GPU circle growth follows the existing 800ms easing", () =>
    page.evaluate(async () => {
      const { NativePrimitives } = await import("/Fantasy-Map-Generator/experiments/native-tiles/native-primitives.ts");
      const renderer = new NativePrimitives(true);
      const gl = renderer.canvas.getContext("webgl2");
      const pixel = (x, y) => {
        const p = new Uint8Array(4);
        gl.readPixels(
          Math.floor(x * devicePixelRatio),
          renderer.canvas.height - 1 - Math.floor(y * devicePixelRatio),
          1,
          1,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          p
        );
        return [...p];
      };
      try {
        renderer.update([
          { geometry: new Float32Array([100, 100, 20, 0]), fill: [0, 0, 1, 1], stroke: [0, 0, 0, 0], width: 0 }
        ]);
        renderer.draw(0);
        const empty = pixel(100, 100)[3] === 0;
        renderer.draw(400);
        const middle = pixel(103, 100)[3] > 240 && pixel(110, 100)[3] === 0;
        renderer.draw(800);
        const full = pixel(110, 100)[3] > 240;
        return empty && middle && full && gl.getError() === gl.NO_ERROR;
      } finally {
        renderer.destroy();
      }
    })
  );
  await check("GPU population growth preserves rural timing and urban 500ms delay", () =>
    page.evaluate(async () => {
      const { NativePrimitives } = await import("/Fantasy-Map-Generator/experiments/native-tiles/native-primitives.ts");
      const renderer = new NativePrimitives(false);
      const gl = renderer.canvas.getContext("webgl2");
      const alpha = (x, y) => {
        const p = new Uint8Array(4);
        gl.readPixels(
          Math.floor(x * devicePixelRatio),
          renderer.canvas.height - 1 - Math.floor(y * devicePixelRatio),
          1,
          1,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          p
        );
        return p[3];
      };
      try {
        renderer.update([
          {
            geometry: new Float32Array([100, 100, 60, 0, 200, 100, 60, 500]),
            fill: [0, 0, 0, 0],
            stroke: [0, 0, 1, 1],
            width: 4
          }
        ]);
        renderer.draw(0);
        const empty = alpha(100, 99) === 0 && alpha(200, 99) === 0;
        renderer.draw(1000);
        const delayed = alpha(100, 92) > 240 && alpha(100, 85) === 0 && alpha(200, 95) === 0 && alpha(200, 98) > 240;
        renderer.draw(1500);
        const urban = alpha(200, 92) > 240;
        renderer.draw(2500);
        const full = alpha(100, 65) > 240 && alpha(200, 65) > 240 && alpha(100, 55) === 0;
        return empty && delayed && urban && full && gl.getError() === gl.NO_ERROR;
      } finally {
        renderer.destroy();
      }
    })
  );
  await check("Translucent circle stroke composites over its fill", () =>
    page.evaluate(async () => {
      const { NativePrimitives } = await import("/Fantasy-Map-Generator/experiments/native-tiles/native-primitives.ts");
      const renderer = new NativePrimitives(true);
      const gl = renderer.canvas.getContext("webgl2");
      try {
        renderer.update([
          { geometry: new Float32Array([100, 100, 20, 0]), fill: [0, 0, 1, 0.25], stroke: [1, 0, 0, 0.5], width: 4 }
        ]);
        renderer.draw(800);
        const pixel = new Uint8Array(4);
        gl.readPixels(
          Math.floor(119 * devicePixelRatio),
          renderer.canvas.height - 1 - Math.floor(100 * devicePixelRatio),
          1,
          1,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          pixel
        );
        return Math.abs(pixel[0] - 128) < 3 && Math.abs(pixel[2] - 32) < 3 && Math.abs(pixel[3] - 159) < 3;
      } finally {
        renderer.destroy();
      }
    })
  );
  await page.evaluate(() => document.querySelector("#map").setAttribute("filter", "url(#blur1)"));
  await page.waitForTimeout(100);
  await check("Ancestor filter falls back for both layers", () =>
    page.evaluate(() => [precHost, popHost].every(h => h.status().reason === "SVG effect" && !h.status().native))
  );
  await page.evaluate(() => document.querySelector("#map").removeAttribute("filter"));
  await page.waitForTimeout(100);
  await check("Removing filter restores both native layers", () =>
    page.evaluate(() => [precHost, popHost].every(h => h.status().reason === "native"))
  );
  await page.evaluate(() => document.querySelector("#precipitation").setAttribute("fill", "url(#customPaint)"));
  await page.waitForTimeout(100);
  await check("Unsupported paint falls back without trapping the renderer", () =>
    page.evaluate(() => precHost.status().reason === "SVG paint")
  );
  await page.evaluate(() => FMG.StyleWriter.write("precipitation"));
  await page.waitForTimeout(2800);
  await check("Restoring solid paint recovers native rendering", () =>
    page.evaluate(() => precHost.status().reason === "native" && !!document.querySelector("#native-precipitation"))
  );
  await page.screenshot({ path: `${output}/combined.png` });
  for (const id of ["precipitation", "population"]) {
    await page.evaluate(id => {
      FMG.Layers.set([id]);
      FMG.styles.precipitation.attrs.opacity = null;
      FMG.StyleWriter.write("precipitation");
      FMG.Layers.draw(id);
    }, id);
    await page.waitForTimeout(2700);
    await page.locator("#map").screenshot({ path: `${output}/${id}-native.png` });
    await page.evaluate(id => (id === "precipitation" ? precHost : popHost).stop(), id);
    await page.waitForTimeout(2700);
    await page.locator("#map").screenshot({ path: `${output}/${id}-svg.png` });
  }
  assert.deepEqual(report.errors, []);
} finally {
  await writeFile(`${output}/results.json`, JSON.stringify(report, null, 2));
  await browser?.close();
  server.kill();
}
