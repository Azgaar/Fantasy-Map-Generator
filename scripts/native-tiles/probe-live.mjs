import { chromium } from "playwright";
import { writeFile } from "node:fs/promises";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  args: ["--enable-gpu", "--use-angle=gl"]
});
const results = [];
try {
  for (const url of [
    "https://azgaar.github.io/Fantasy-Map-Generator/",
    "http://127.0.0.1:5215/Fantasy-Map-Generator/?renderer=svg"
  ]) {
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    page.on("pageerror", e => console.log("PAGE ERROR", url, String(e)));
    await page.goto(url, { waitUntil: "load" });
    await page.waitForTimeout(6000);
    const data = await page.evaluate(() => ({
      title: document.title,
      version: document.querySelector("#versionText")?.textContent,
      hasFMG: !!window.FMG,
      history: window.FMG?.mapHistory?.length,
      performance: window.FMG?.options?.app.performance,
      layers: window.FMG?.Layers?.state,
      relief: window.FMG?.pack?.relief?.length,
      scripts: [...document.scripts].map(s => s.src).filter(Boolean)
    }));
    results.push({ url, ...data });
    console.log(JSON.stringify(results.at(-1)));
    await page.close();
  }
} finally {
  await writeFile("/tmp/fmg-live-probe.json", JSON.stringify(results, null, 2));
  await browser.close();
}
