import { chromium } from "playwright";
import { writeFile } from "node:fs/promises";
const output = process.argv[2] ?? "/tmp/fmg-idle-before.json";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  args: ["--enable-gpu", "--use-angle=gl"]
});
const report = [];
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.addInitScript(() => {
    localStorage.setItem("version", "99.0.0");
    window.counts = { gpuQueries: 0, draws: 0, intervals: 0, frames: 0 };
    for (const [method, key] of [
      ["getParameter", "gpuQueries"],
      ["getContextAttributes", "gpuQueries"],
      ["drawArraysInstanced", "draws"]
    ]) {
      const original = WebGL2RenderingContext.prototype[method];
      WebGL2RenderingContext.prototype[method] = function (...args) {
        window.counts[key]++;
        return original.apply(this, args);
      };
    }
    const interval = window.setInterval;
    window.setInterval = (fn, ...args) =>
      interval(
        () => {
          window.counts.intervals++;
          fn();
        },
        ...args
      );
    const frame = window.requestAnimationFrame;
    window.requestAnimationFrame = fn =>
      frame(time => {
        window.counts.frames++;
        fn(time);
      });
  });
  await page.goto("http://127.0.0.1:5215/Fantasy-Map-Generator/");
  await page.waitForFunction(() => window.FMG?.mapHistory.length);
  await page.waitForTimeout(3500);
  await page.evaluate(() => FMG.Layers.show("precipitation", "population"));
  await page.waitForTimeout(3000);
  const client = await page.context().newCDPSession(page);
  await client.send("Performance.enable");
  for (const mode of ["native", "native-no-splash", "svg"]) {
    if (mode === "native-no-splash")
      await page.evaluate(() => (document.querySelector("#loading").style.display = "none"));
    if (mode === "svg") {
      for (const id of ["relief", "precipitation", "population"])
        await page
          .locator(`#native-relief-controls [data-layer="${id}"]`)
          .getByRole("button", { name: "SVG", exact: true })
          .click();
      await page.waitForTimeout(3000);
    }
    const observer = await page.evaluate(() => {
      window.mutations = 0;
      window.observer = new MutationObserver(records => (window.mutations += records.length));
      observer.observe(document.querySelector("#native-relief-controls"), {
        subtree: true,
        attributes: true,
        childList: true,
        characterData: true
      });
      return { ...window.counts };
    });
    const before = Object.fromEntries(
      (await client.send("Performance.getMetrics")).metrics.map(x => [x.name, x.value])
    );
    await client.send("Profiler.enable");
    await client.send("Profiler.start");
    await page.waitForTimeout(5000);
    const profile = await client.send("Profiler.stop");
    const after = Object.fromEntries((await client.send("Performance.getMetrics")).metrics.map(x => [x.name, x.value]));
    const counts = await page.evaluate(before => {
      observer.disconnect();
      return {
        ...Object.fromEntries(Object.entries(window.counts).map(([k, v]) => [k, v - before[k]])),
        mutations: window.mutations
      };
    }, observer);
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
    const top = profile.profile.nodes
      .filter(n => n.hitCount)
      .sort((a, b) => b.hitCount - a.hitCount)
      .slice(0, 15)
      .map(n => ({
        name: n.callFrame.functionName,
        url: n.callFrame.url,
        line: n.callFrame.lineNumber,
        hits: n.hitCount
      }));
    const animations = await page.evaluate(() =>
      document.getAnimations().map(a => ({ state: a.playState, target: a.effect?.target?.outerHTML.slice(0, 180) }))
    );
    report.push({ mode, counts, metrics, top, animations });
    console.log(JSON.stringify(report.at(-1)));
  }
} finally {
  await writeFile(output, JSON.stringify(report, null, 2));
  await browser.close();
}
