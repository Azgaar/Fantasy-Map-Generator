import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
const require = createRequire(import.meta.url);
const { PNG } = require(join(dirname(require.resolve("playwright-core/package.json")), "lib/utilsBundle.js"));
const backend = process.argv.includes("--cached")
  ? "cached"
  : process.argv.includes("--prepared")
    ? "prepared"
    : process.argv.includes("--worker")
      ? "worker"
      : "main";
const output =
  process.argv.find(x => x.startsWith("--output="))?.slice(9) ?? "docs/research/native-tiles-results/layer-host";
await mkdir(output, { recursive: true });
const server = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", "5214", "--strictPort"],
  { stdio: "ignore" }
);
let browser;
const report = { checks: [], errors: [] };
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
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  page.on("pageerror", e => report.errors.push(String(e)));
  if (backend === "worker")
    await page.route("**/relief-render.worker.ts*", async route => {
      const response = await route.fetch();
      const source = await response.text();
      await route.fulfill({
        response,
        body: `const originalContext = OffscreenCanvas.prototype.getContext;
      OffscreenCanvas.prototype.getContext = function(...args) {
        const result = originalContext.apply(this, args);
        if (args[0] === "webgl2") globalThis.testGL = result;
        return result;
      };
${source}`
      });
    });
  await page.addInitScript(backend => {
    window.testBackend = backend;
    localStorage.setItem("version", "99.0.0");
  }, backend);
  await page.goto("http://127.0.0.1:5214/Fantasy-Map-Generator/?renderer=svg", { waitUntil: "load" });
  await page.waitForFunction(() => window.FMG?.mapHistory.length, null, { timeout: 120000 });
  await page.addStyleTag({ content: "#loading {display:none!important}" });
  await page.evaluate(async () => {
    FMG.Pins.set("points", 4);
    FMG.Pins.set("template", "continents");
    const { generate } = await import("/Fantasy-Map-Generator/app/lifecycle.ts");
    await generate({ seed: "1352", width: 1200, height: 800 });
    const module = await import("/Fantasy-Map-Generator/experiments/native-tiles/relief-layer-host.ts");
    window.hostModule = { ...module, enable: options => module.enable({ ...options, backend: testBackend }) };
    window.reliefModule = await import("/Fantasy-Map-Generator/renderers/draw-relief-icons.ts");
    window.viewModule = await import("/Fantasy-Map-Generator/renderers/viewport/viewport-renderer.ts");
    FMG.Layers.show("relief");
    await reliefModule.drawRelief();
    window.layerHost = await hostModule.enable();
  });
  const native = async () =>
    page.waitForFunction(
      () => {
        const state = layerHost.status();
        return (
          state.reason === "native" &&
          !state.native?.preparation?.pending &&
          (state.backend !== "worker" ||
            (state.native?.submitted?.sequence === state.native?.requested &&
              state.native?.sceneRevision === state.native?.requestedSceneRevision))
        );
      },
      null,
      { timeout: 30000 }
    );
  const check = async (name, fn) => {
    const result = await fn();
    assert.ok(result, name);
    report.checks.push({ name, result });
    console.log("PASS", name);
  };
  await native();
  report.native = await page.evaluate(() => layerHost.status());
  assert.doesNotMatch(report.native.native.renderer, /SwiftShader|llvmpipe|softpipe/);
  await page.screenshot({ path: `${output}/full-map.png` });
  await check("viewport slot remains aligned through fractional zoom", async () => {
    await page.evaluate(() => FMG.zoomTo(650, 400, 3.75, 0));
    await page.waitForTimeout(100);
    return page.evaluate(() => {
      const r = document.querySelector("#relief foreignObject").getBoundingClientRect();
      if (testBackend === "cached") return r.x <= 0 && r.y <= 0 && r.right >= 1200 && r.bottom >= 800;
      return (
        Math.abs(r.x) < 0.1 && Math.abs(r.y) < 0.1 && Math.abs(r.width - 1200) < 0.1 && Math.abs(r.height - 800) < 0.1
      );
    });
  });
  await check("registry reorder retains native relief in its group", async () => {
    await page.evaluate(() => FMG.Layers.move("relief", "labels"));
    await native();
    return page.evaluate(
      () =>
        document.querySelector("#relief").nextElementSibling?.id === "labels" &&
        document.querySelector("#relief").childElementCount === 1
    );
  });
  await check("export clone materializes all vectors without mutating live native layer", async () =>
    page.evaluate(() => {
      const clone = document.querySelector("#map").cloneNode(true);
      viewModule.ViewportLayers.renderTo(clone);
      return (
        clone.querySelectorAll("#relief use").length === FMG.pack.relief.length &&
        !clone.querySelector("#relief foreignObject") &&
        !!document.querySelector("#relief foreignObject")
      );
    })
  );
  await check("map saving contains no transient canvas", async () =>
    page.evaluate(async () => {
      const saved = await FMG.Services.Save.prepareMapData();
      return !saved.includes("native-relief") && !saved.includes("data-native-relief");
    })
  );
  await check("opacity applied once by SVG group", async () => {
    const before = await page.evaluate(() => layerHost.status().native);
    await page.evaluate(() => {
      FMG.styles.relief.attrs.opacity = 0.5;
      FMG.StyleWriter.write("relief");
    });
    await native();
    const after = await page.evaluate(() => layerHost.status().native);
    assert.equal(after.id, before.id);
    assert.deepEqual(after.uploads, before.uploads);
    return page.evaluate(
      () =>
        document.querySelector("#relief").getAttribute("opacity") === "0.5" &&
        document.querySelector("#native-relief").style.opacity === "1"
    );
  });
  await check("size changes reuse textures and instances", async () => {
    const before = await page.evaluate(() => layerHost.status().native);
    await page.evaluate(() => {
      FMG.styles.relief.options.size *= 1.1;
      FMG.StyleWriter.write("relief");
    });
    await native();
    const after = await page.evaluate(() => layerHost.status().native);
    assert.equal(after.id, before.id);
    assert.deepEqual(after.uploads, before.uploads);
    return true;
  });
  await check("one coordinate edit uploads only one float", async () => {
    const before = await page.evaluate(() => layerHost.status().native);
    await page.evaluate(async () => {
      FMG.pack.relief[0].x += 8;
      await reliefModule.drawRelief();
    });
    await native();
    const after = await page.evaluate(() => layerHost.status().native);
    assert.equal(after.id, before.id);
    assert.equal(after.uploads.textureLayers, before.uploads.textureLayers);
    assert.equal(after.uploads.instanceBytes - before.uploads.instanceBytes, 4);
    return true;
  });
  await check("add, remove and reorder reuse artwork and match fresh rendering", async () => {
    const before = await page.evaluate(() => layerHost.status().native);
    await page.evaluate(async () => {
      const icon = FMG.pack.relief[0];
      FMG.pack.relief.push({ ...icon, x: 640, y: 390, s: 35 });
      await reliefModule.drawRelief();
    });
    await native();
    const added = await page.evaluate(() => layerHost.status().native);
    assert.equal(added.id, before.id);
    assert.equal(added.instanceBytes, before.instanceBytes + 16);
    await page.evaluate(async () => {
      FMG.pack.relief.splice(1, 1);
      FMG.pack.relief.reverse();
      await reliefModule.drawRelief();
    });
    await native();
    const after = await page.evaluate(() => layerHost.status().native);
    assert.equal(after.id, before.id);
    assert.equal(after.instanceBytes, before.instanceBytes);
    assert.equal(after.uploads.textureLayers, before.uploads.textureLayers);
    const hiddenUi = await page.addStyleTag({
      content: "body > :not(#map):not(#defElements) { visibility:hidden!important; }"
    });
    const reused = PNG.sync.read(
      await page.locator("#map").screenshot({ path: `${output}/reused.png`, animations: "disabled" })
    );
    await page.evaluate(() => {
      layerHost.stop();
      layerHost = hostModule.enable();
    });
    await native();
    const fresh = PNG.sync.read(
      await page.locator("#map").screenshot({ path: `${output}/fresh.png`, animations: "disabled" })
    );
    assert.ok(reused.data.equals(fresh.data), "reused and fresh native pixels");
    await hiddenUi.evaluate(node => node.remove());
    return true;
  });
  await check("stroke changes rebuild baked artwork", async () => {
    const before = await page.evaluate(() => layerHost.status().native.id);
    await page.evaluate(() => {
      FMG.styles.relief.attrs.stroke = "#ff0000";
      FMG.StyleWriter.write("relief");
    });
    await native();
    assert.notEqual(await page.evaluate(() => layerHost.status().native.id), before);
    return true;
  });
  await check("filter switches to SVG and removing it resumes native", async () => {
    await page.evaluate(() => {
      FMG.styles.relief.attrs.filter = "url(#blur1)";
      FMG.StyleWriter.write("relief");
    });
    await page.waitForFunction(() => layerHost.status().reason === "effect");
    assert.ok(
      await page.evaluate(
        () => document.querySelectorAll("#relief use").length > 0 && !document.querySelector("#relief foreignObject")
      )
    );
    await page.evaluate(() => {
      FMG.styles.relief.attrs.filter = null;
      FMG.StyleWriter.write("relief");
    });
    await native();
    return true;
  });
  await check("unvalidated artwork sets and explicit icon references use SVG", async () => {
    await page.evaluate(() => {
      FMG.styles.relief.options.set = "gray";
      FMG.StyleWriter.write("relief");
    });
    await page.waitForFunction(() => layerHost.status().reason === "artwork set");
    await page.evaluate(() => {
      FMG.styles.relief.options.set = "simple";
      FMG.StyleWriter.write("relief");
    });
    await native();
    await page.evaluate(async () => {
      window.savedIcon = FMG.pack.relief[0];
      FMG.pack.relief[0] = { icon: "relief-simple-mount-1", x: 20, y: 20, s: 20 };
      await reliefModule.drawRelief();
    });
    await page.waitForFunction(() => layerHost.status().reason === "custom artwork");
    await page.evaluate(async () => {
      FMG.pack.relief[0] = savedIcon;
      await reliefModule.drawRelief();
    });
    await native();
    return true;
  });
  await check("global map filter uses SVG without requiring a relief redraw", async () => {
    await page.evaluate(() => {
      FMG.styles.map.attrs.filter = "url(#blur1)";
      FMG.StyleWriter.write("map");
    });
    await page.waitForFunction(() => layerHost.status().reason === "effect");
    await page.evaluate(() => {
      FMG.styles.map.attrs.filter = null;
      FMG.StyleWriter.write("map");
    });
    await native();
    return true;
  });
  await check("editor handoff materializes SVG; resume reuses resources with updated data", async () => {
    const before = await page.evaluate(() => layerHost.status().native);
    await page.evaluate(async () => {
      layerHost.enterEditing();
      await FMG.Controllers.ReliefEditor.open(document.querySelector("#relief use"));
    });
    assert.equal(await page.evaluate(() => layerHost.status().reason), "editing");
    assert.equal(await page.evaluate(() => layerHost.status().retained), true);
    assert.ok(
      await page.evaluate(
        () => FMG.Dialog.isOpen("reliefEditor") && document.querySelectorAll("#relief use").length > 0
      )
    );
    await page.evaluate(async () => {
      FMG.pack.relief[0].x += 2;
      await reliefModule.drawRelief();
      FMG.Dialog.close("reliefEditor");
      layerHost.resume();
    });
    await native();
    const after = await page.evaluate(() => layerHost.status().native);
    assert.equal(after.id, before.id);
    assert.equal(after.uploads.textureLayers, before.uploads.textureLayers);
    assert.equal(after.uploads.instanceBytes - before.uploads.instanceBytes, 4);
    return true;
  });
  await check("editing retention expires and next resume rebuilds", async () => {
    await page.evaluate(() => {
      layerHost.stop();
      layerHost = hostModule.enable({ retentionMs: 100 });
    });
    await native();
    const before = await page.evaluate(() => layerHost.status().native.id);
    await page.evaluate(() => layerHost.enterEditing());
    await page.waitForFunction(() => !layerHost.status().native && layerHost.status().reason === "editing");
    await page.evaluate(() => layerHost.resume());
    await native();
    assert.notEqual(await page.evaluate(() => layerHost.status().native.id), before);
    await page.evaluate(() => {
      layerHost.stop();
      layerHost = hostModule.enable();
    });
    await native();
    return true;
  });
  await check("hide during asynchronous rebuild cannot resurrect canvas", async () => {
    await page.evaluate(async () => {
      FMG.styles.relief.attrs.stroke = "#000000";
      await reliefModule.drawRelief();
      if (!layerHost.status().pending) throw new Error("Expected asynchronous artwork rebuild");
      FMG.Layers.hide("relief");
    });
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => document.querySelector("#relief").childElementCount), 0);
    assert.ok(await page.evaluate(() => !layerHost.status().native && !layerHost.status().pending));
    await page.evaluate(() => FMG.Layers.show("relief"));
    await native();
    return true;
  });
  await check("SVG occluder follows layer order in rendered pixels", async () => {
    await page.evaluate(() => {
      window.originalLayers = FMG.Layers.state;
      FMG.Layers.set(["relief", "debug"]);
      FMG.Layers.move("debug", "relief");
      document.querySelector("#debug").style.opacity = "1";
      const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      rect.setAttribute("width", String(FMG.options.map.graph.width));
      rect.setAttribute("height", String(FMG.options.map.graph.height));
      rect.setAttribute("fill", "#0000ff");
      rect.dataset.hostTest = "";
      document.querySelector("#debug").append(rect);
    });
    await native();
    const below = await page.screenshot({ path: `${output}/occluder-below.png` });
    await page.evaluate(() => FMG.Layers.move("debug"));
    await page.waitForTimeout(50);
    const above = await page.screenshot({ path: `${output}/occluder-above.png` });
    const blue = buffer => {
      const p = PNG.sync.read(buffer);
      let n = 0;
      for (let i = 0; i < p.data.length; i += 4)
        if (p.data[i] === 0 && p.data[i + 1] === 0 && p.data[i + 2] === 255) n++;
      return n;
    };
    const gained = blue(above) - blue(below);
    assert.ok(gained > 100, `blue pixels gained ${gained}`);
    report.occlusionPixels = gained;
    await page.evaluate(() => {
      document.querySelector("[data-host-test]").remove();
      document.querySelector("#debug").style.removeProperty("opacity");
      FMG.Layers.restore(originalLayers);
      FMG.Layers.drawAll();
    });
    await native();
    return true;
  });
  await check("real map click opens the editor with native presentation", async () => {
    const point = await page.evaluate(() => {
      layerHost.enterEditing();
      for (const use of document.querySelectorAll("#relief use")) {
        const r = use.getBoundingClientRect();
        for (const f of [0.5, 0.25, 0.75])
          for (const g of [0.5, 0.25, 0.75]) {
            const x = r.x + r.width * f,
              y = r.y + r.height * g;
            if (x < 600 || y < 200 || x > 1100 || y > 650) continue;
            const hit = document.elementFromPoint(x, y);
            if (hit?.closest("#relief") && hit.hasAttribute("data-id")) {
              window.pickedIcon = FMG.pack.relief[Number(hit.getAttribute("data-id"))];
              return { x, y };
            }
          }
      }
      throw new Error("No visible relief click target");
    });
    await page.evaluate(() => layerHost.resume());
    await native();
    await page.mouse.click(point.x, point.y);
    await page.waitForFunction(() => FMG.Dialog.isOpen("reliefEditor"));
    assert.equal(await page.evaluate(() => layerHost.status().reason), "native");
    assert.ok(await page.evaluate(() => layerHost.status().nativeEditing));
    await page.evaluate(point => {
      window.dragPoint = point;
    }, point);
    return true;
  });
  await check("native mouse drag moves the data without panning or materializing SVG", async () => {
    const before = await page.evaluate(() => ({
      x: pickedIcon.x,
      y: pickedIcon.y,
      host: layerHost.status(),
      transform: document.querySelector("#viewbox").getAttribute("transform"),
      point: dragPoint
    }));
    await page.mouse.move(before.point.x, before.point.y);
    await page.mouse.down();
    await page.mouse.move(before.point.x + 30, before.point.y + 15, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(80);
    const after = await page.evaluate(() => ({
      x: pickedIcon.x,
      y: pickedIcon.y,
      host: layerHost.status(),
      transform: document.querySelector("#viewbox").getAttribute("transform")
    }));
    assert.ok(Math.abs(after.x - before.x - 8) < 0.03, JSON.stringify({ before, after }));
    assert.ok(Math.abs(after.y - before.y - 4) < 0.03);
    assert.equal(after.transform, before.transform);
    assert.equal(after.host.native.id, before.host.native.id);
    assert.equal(after.host.reason, "native");
    assert.equal(after.host.nodes, 1);
    assert.ok(await page.evaluate(() => !document.querySelector("[data-relief-picking]")));
    return true;
  });
  await check("native resize and reorder preserve selected data identity", async () => {
    const before = await page.evaluate(() => ({
      id: layerHost.status().native.id,
      s: pickedIcon.s,
      x: pickedIcon.x,
      y: pickedIcon.y,
      size: FMG.styles.relief.options.size
    }));
    await page.locator("#reliefMoveBack").click();
    assert.ok(await page.evaluate(() => FMG.pack.relief[0] === pickedIcon));
    await page.locator("#reliefSizeNumber").fill(String((before.s + 2) * before.size));
    await page.waitForTimeout(60);
    await page.locator("#reliefMoveFront").click();
    await page.waitForTimeout(60);
    const after = await page.evaluate(() => ({
      same: FMG.pack.relief.at(-1) === pickedIcon,
      s: pickedIcon.s,
      x: pickedIcon.x,
      y: pickedIcon.y,
      host: layerHost.status()
    }));
    assert.ok(after.same);
    assert.ok(Math.abs(after.s - before.s - 2) < 0.01);
    assert.ok(Math.abs(after.x - before.x + 1) < 0.02);
    assert.ok(Math.abs(after.y - before.y + 1) < 0.02);
    assert.equal(after.host.native.id, before.id);
    assert.equal(after.host.nodes, 1);
    return true;
  });
  await check("changing to existing artwork updates the selected native instance", async () => {
    const choice = await page.evaluate(async () => {
      const { Relief } = await import("/Fantasy-Map-Generator/model/physical/relief-generator.ts");
      const current = Relief.symbolId(FMG.pack.relief.at(-1), FMG.styles.relief.options.set);
      const icon = FMG.pack.relief.find(
        icon => "type" in icon && Relief.symbolId(icon, FMG.styles.relief.options.set) !== current
      );
      return {
        symbol: Relief.symbolId(icon, FMG.styles.relief.options.set),
        type: icon.type,
        variant: icon.variant ?? 1,
        id: layerHost.status().native.id
      };
    });
    await page.locator(`#reliefSetIcons svg[data-symbol="${choice.symbol}"]`).click();
    await page.waitForTimeout(80);
    const after = await page.evaluate(() => ({ icon: FMG.pack.relief.at(-1), host: layerHost.status() }));
    assert.equal(after.icon.type, choice.type);
    assert.equal(after.icon.variant ?? 1, choice.variant);
    assert.equal(after.host.native.id, choice.id);
    assert.equal(after.host.nodes, 1);
    return true;
  });
  await check("unsupported artwork selected in the editor falls back and can return native", async () => {
    await page.locator("#reliefEditorSet").selectOption("gray");
    await page.waitForFunction(() => layerHost.status().reason === "artwork set");
    assert.ok(
      await page.evaluate(
        () => FMG.Dialog.isOpen("reliefEditor") && document.querySelectorAll("#relief use").length > 0
      )
    );
    await page.locator("#reliefEditorSet").selectOption("");
    await native();
    assert.ok(await page.evaluate(() => FMG.Dialog.isOpen("reliefEditor") && layerHost.status().nativeEditing));
    return true;
  });
  await check("native copy and delete update instances and release selection on close", async () => {
    const before = await page.evaluate(() => ({ count: FMG.pack.relief.length, id: layerHost.status().native.id }));
    await page.locator("#reliefCopy").click();
    await page.waitForTimeout(60);
    assert.equal(await page.evaluate(() => FMG.pack.relief.length), before.count + 1);
    await page.locator("#reliefRemove").click();
    await page.getByRole("button", { name: "Remove", exact: true }).last().click();
    await page.waitForTimeout(80);
    const after = await page.evaluate(() => ({
      count: FMG.pack.relief.length,
      host: layerHost.status(),
      editor: FMG.Dialog.isOpen("reliefEditor")
    }));
    assert.equal(after.count, before.count);
    assert.equal(after.host.native.id, before.id);
    assert.equal(after.host.nodes, 1);
    assert.equal(after.editor, false);
    assert.equal(after.host.nativeEditing, false);
    return true;
  });
  await check("bulk mode falls back to SVG and individual mode restores native", async () => {
    const point = await page.evaluate(() => {
      layerHost.enterEditing();
      for (const use of document.querySelectorAll("#relief use")) {
        const r = use.getBoundingClientRect();
        const x = r.x + r.width / 2,
          y = r.y + r.height / 2;
        if (x < 600 || x > 1100 || y < 200 || y > 650) continue;
        const hit = document.elementFromPoint(x, y);
        if (hit?.closest("#relief") && hit.hasAttribute("data-id")) return { x, y };
      }
      throw new Error("No target");
    });
    await page.evaluate(point => {
      window.editPoint = point;
      layerHost.resume();
    }, point);
    await native();
    await page.mouse.click(point.x, point.y);
    await page.waitForFunction(() => FMG.Dialog.isOpen("reliefEditor") && layerHost.status().nativeEditing);
    const id = await page.evaluate(() => layerHost.status().native.id);
    await page.locator("#reliefBulkRemove").click();
    await page.waitForFunction(() => layerHost.status().reason === "editing");
    assert.ok(await page.evaluate(() => document.querySelectorAll("#relief use").length > 0));
    await page.locator("#reliefIndividual").click();
    await native();
    assert.equal(await page.evaluate(() => layerHost.status().native.id), id);
    await page.locator("#reliefBulkRemove").click();
    await page.waitForFunction(() => layerHost.status().reason === "editing");
    await page.mouse.click(point.x, point.y);
    await page.waitForFunction(() => layerHost.status().reason === "native" && layerHost.status().nativeEditing);
    assert.equal(await page.evaluate(() => layerHost.status().native.id), id);
    await page.evaluate(() => FMG.Dialog.close("reliefEditor"));
    await native();
    return true;
  });
  await check("native picking respects SVG occlusion and view-only mode", async () => {
    const point = await page.evaluate(() => editPoint);
    await page.evaluate(() => {
      FMG.Layers.show("debug");
      FMG.Layers.move("debug");
      const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      rect.setAttribute("width", String(FMG.options.map.graph.width));
      rect.setAttribute("height", String(FMG.options.map.graph.height));
      rect.setAttribute("fill", "blue");
      rect.dataset.pickOccluder = "";
      document.querySelector("#debug").append(rect);
    });
    await page.mouse.click(point.x, point.y);
    assert.ok(await page.evaluate(() => !FMG.Dialog.isOpen("reliefEditor") && layerHost.status().reason === "native"));
    await page.evaluate(() => document.querySelector("[data-pick-occluder]").remove());
    await page.evaluate(() => {
      FMG.options.map.viewOnly = true;
    });
    await page.mouse.click(point.x, point.y);
    assert.ok(await page.evaluate(() => !FMG.Dialog.isOpen("reliefEditor")));
    await page.evaluate(() => {
      FMG.options.map.viewOnly = false;
    });
    await page.mouse.click(point.x, point.y);
    await page.waitForFunction(() => FMG.Dialog.isOpen("reliefEditor") && layerHost.status().nativeEditing);
    await page.evaluate(() => FMG.Dialog.close("reliefEditor"));
    return true;
  });
  await check("hiding relief during native drag cancels the gesture and closes its editor", async () => {
    const point = await page.evaluate(() => editPoint);
    await page.mouse.click(point.x, point.y);
    await page.waitForFunction(() => FMG.Dialog.isOpen("reliefEditor") && layerHost.status().nativeEditing);
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    assert.equal(await page.evaluate(() => layerHost.status().dragging), true);
    const before = await page.evaluate(() => {
      window.beforeHiddenDrag = JSON.stringify(FMG.pack.relief);
      FMG.Layers.hide("relief");
      return layerHost.status();
    });
    assert.equal(before.dragging, false);
    assert.equal(before.native, undefined);
    assert.ok(await page.evaluate(() => !FMG.Dialog.isOpen("reliefEditor")));
    await page.mouse.move(point.x + 30, point.y + 15);
    await page.mouse.up();
    assert.ok(await page.evaluate(() => JSON.stringify(FMG.pack.relief) === beforeHiddenDrag));
    await page.evaluate(() => FMG.Layers.show("relief"));
    await native();
    return true;
  });
  await check("erasing a world with native selection clears the editor and GPU state", async () => {
    const point = await page.evaluate(() => editPoint);
    await page.mouse.click(point.x, point.y);
    await page.waitForFunction(() => FMG.Dialog.isOpen("reliefEditor") && layerHost.status().nativeEditing);
    await page.evaluate(() => FMG.Layers.eraseAll());
    assert.ok(
      await page.evaluate(
        () => !FMG.Dialog.isOpen("reliefEditor") && !layerHost.status().native && !layerHost.status().nativeEditing
      )
    );
    await page.evaluate(() => FMG.Layers.drawAll());
    await native();
    return true;
  });
  await check("context loss falls back to SVG", async () => {
    if (backend === "worker") {
      const worker = page.workers().find(worker => worker.url().includes("relief-render.worker"));
      assert.ok(worker, "real relief worker exists");
      await worker.evaluate(() => testGL.getExtension("WEBGL_lose_context").loseContext());
    } else
      await page.evaluate(() =>
        document.querySelector("#native-relief").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext()
      );
    await page.waitForFunction(() => layerHost.status().reason === "context lost");
    return page.evaluate(
      () => document.querySelectorAll("#relief use").length > 0 && !document.querySelector("#relief foreignObject")
    );
  });
  await check("registry erasure releases the native surface", async () => {
    await page.evaluate(() => {
      layerHost.resume();
    });
    await native();
    await page.evaluate(() => FMG.Layers.eraseAll());
    assert.ok(await page.evaluate(() => !document.querySelector("#native-relief") && !layerHost.status().native));
    await page.evaluate(() => FMG.Layers.drawAll());
    await native();
    return true;
  });
  await check("stop restores SVG and supports a fresh install", async () => {
    await page.evaluate(async () => {
      layerHost.stop();
      layerHost = await hostModule.enable();
    });
    await native();
    await page.evaluate(() => layerHost.stop());
    return page.evaluate(
      () => !document.querySelector("#native-relief") && document.querySelectorAll("#relief use").length > 0
    );
  });
  assert.deepEqual(report.errors, []);
} finally {
  await writeFile(`${output}/results.json`, JSON.stringify(report, null, 2));
  await browser?.close();
  server.kill();
}
