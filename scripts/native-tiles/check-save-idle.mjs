import assert from "node:assert/strict";
import { chromium } from "playwright";
import { writeFile } from "node:fs/promises";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  args: ["--enable-gpu", "--use-angle=gl"]
});
const report = { checks: [], errors: [] };
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  page.on("pageerror", error => report.errors.push(String(error)));
  page.on("crash", () => {
    report.errors.push("Page crashed");
    console.log("PAGE CRASH");
  });
  await page.route("https://*.dropboxapi.com/**", route => route.abort());
  await page.route("**/dropbox.js*", route =>
    route.fulfill({
      contentType: "application/javascript",
      body: `
 export class DropboxAuth {
  setAccessToken(){} setRefreshToken(){} setAccessTokenExpiresAt(){}
  getAuthenticationUrl(){return Promise.resolve("https://example.test/simulated-oauth");}
  getAccessTokenFromCode(){return Promise.resolve({result:{access_token:"test-token",refresh_token:"test-refresh",expires_in:3600}});}
 }
 export class Dropbox {
  async filesUpload(args) {
   if(window.authTest.expire && !window.authTest.expired){window.authTest.expired=true;await new Promise(r=>setTimeout(r,6100));throw {status:401};}
   window.authTest.log.push({event:"upload",bytes:args.contents.length,path:args.path,transient:args.contents.includes("data-native-primitives")});
   return {result:{}};
  }
 }
 export default {Dropbox,DropboxAuth};
 `
    })
  );
  await page.addInitScript(() => {
    localStorage.setItem("version", "99.0.0");
    window.authTest = { log: [], expire: false, expired: false };
    const serialize = XMLSerializer.prototype.serializeToString;
    XMLSerializer.prototype.serializeToString = function (node) {
      if (node.id === "map") authTest.log.push({ event: "serialize" });
      return serialize.call(this, node);
    };
    window.open = () => {
      authTest.log.push({ event: "popup", active: navigator.userActivation.isActive });
      if (!navigator.userActivation.isActive) return null;
      return {
        close() {},
        location: {
          set href(value) {
            const channel = new BroadcastChannel("dropbox-auth");
            channel.postMessage({ type: "code", code: "test-code" });
            channel.close();
          }
        }
      };
    };
  });
  await page.goto("http://127.0.0.1:5215/Fantasy-Map-Generator/");
  await page.waitForFunction(() => window.FMG?.mapHistory.length);
  await page.waitForTimeout(3500);
  await page.evaluate(() => {
    FMG.Layers.show("precipitation", "population");
    const button = document.createElement("button");
    button.id = "testCloudSave";
    button.textContent = "Test cloud save";
    button.style.cssText = "position:fixed;top:20px;right:20px;z-index:99999";
    button.onclick = () => FMG.Services.Save.toDropbox();
    document.body.append(button);
    authTest.log = [];
  });
  await page.waitForTimeout(2700);
  await page.locator("#testCloudSave").click();
  await page
    .waitForFunction(() => authTest.log.some(x => x.event === "upload"))
    .catch(async error => {
      console.log(
        "SAVE STATE",
        await page.evaluate(() => ({
          log: authTest.log,
          messages: [...document.querySelectorAll(".dialog-message")].map(n => n.textContent)
        }))
      );
      throw error;
    });
  const initial = await page.evaluate(() => authTest.log);
  assert.equal(initial[0].event, "popup");
  assert.equal(initial[0].active, true);
  assert.deepEqual(
    initial.map(x => x.event),
    ["popup", "serialize", "upload"]
  );
  assert.ok(initial[2].bytes > 10000);
  assert.equal(initial[2].transient, false);
  report.checks.push(
    "Popup opens under user activation before serialization; simulated upload receives map without transient GPU nodes"
  );
  console.log("PASS", report.checks.at(-1));
  await page.evaluate(() => {
    authTest.log = [];
    authTest.expire = true;
  });
  await page.locator("#testCloudSave").click();
  // Do not poll the page while activation expires: automation evaluations can refresh it.
  await page.waitForTimeout(7000);
  await page.waitForSelector("#dropboxSignIn", { timeout: 15000 }).catch(async error => {
    if (!page.isClosed())
      console.log(
        "RETRY STATE",
        await page.evaluate(() => ({
          log: authTest.log,
          messages: [...document.querySelectorAll(".dialog-message")].map(n => n.textContent)
        }))
      );
    throw error;
  });
  assert.equal(await page.evaluate(() => authTest.log.some(x => x.event === "popup")), false);
  await page
    .locator(".dialog-window:has(#dropboxSignIn)")
    .getByRole("button", { name: "Sign in", exact: true })
    .click();
  await page
    .waitForFunction(() => authTest.log.some(x => x.event === "upload"))
    .catch(async error => {
      console.log(
        "SAVE STATE",
        await page.evaluate(() => ({
          log: authTest.log,
          messages: [...document.querySelectorAll(".dialog-message")].map(n => n.textContent)
        }))
      );
      throw error;
    });
  const retry = await page.evaluate(() => authTest.log);
  assert.equal(retry.find(x => x.event === "popup").active, true);
  assert.equal(retry.filter(x => x.event === "serialize").length, 1);
  report.checks.push("Expired-token response after six seconds requests fresh sign-in and retries the original upload");
  console.log("PASS", report.checks.at(-1));
  await page.evaluate(async () => {
    const loading = await import("/Fantasy-Map-Generator/app/loading.ts");
    loading.showLoading();
    loading.hideLoading();
    setTimeout(() => loading.showLoading(), 2500);
  });
  await page.waitForTimeout(3300);
  assert.equal(await page.locator("#loading").evaluate(n => getComputedStyle(n).display === "none"), false);
  await page.evaluate(async () => {
    const loading = await import("/Fantasy-Map-Generator/app/loading.ts");
    loading.hideLoading();
  });
  await page.waitForTimeout(3300);
  assert.equal(await page.locator("#loading").evaluate(n => getComputedStyle(n).display), "none");
  assert.equal(
    await page.evaluate(
      () =>
        document.getAnimations().filter(a => a.playState === "running" && a.effect?.target?.closest("#loading")).length
    ),
    0
  );
  report.checks.push(
    "Loading overlay reopens, interrupted fades do not hide an active load, and its hidden animations stop"
  );
  console.log("PASS", report.checks.at(-1));
  assert.deepEqual(report.errors, []);
} finally {
  await writeFile("/tmp/fmg-save-idle-checks.json", JSON.stringify(report, null, 2));
  await browser.close();
}
