import { expect, test } from "@playwright/test";
import { waitForMap } from "./wait-for-map";

test("guided frontier: capital, paint and settlement", async ({ page }) => {
  test.setTimeout(180_000);
  page.on("dialog", dialog => dialog.accept());
  await page.goto("/Fantasy-Map-Generator/?kingdomos=1");
  await waitForMap(page);
  await page.getByRole("button", { name: "Start fresh frontier" }).click();
  await expect(page.getByRole("heading",{name:"Place a capital"})).toBeVisible();

  const capital = await page.evaluate(() => {
    const m = document.querySelector<SVGGElement>("#viewbox")!.getScreenCTM()!;
    const { cells } = pack;
    for (const i of cells.i) {
      if (cells.h[i] < 20 || cells.state[i] || cells.c[i].filter(j=>cells.h[j]>=20).length < 4) continue;
      const [x,y] = cells.p[i];
      const p = new DOMPoint(x,y).matrixTransform(m);
      if (p.x > 240 && p.x < innerWidth - 300 && p.y > 150 && p.y < innerHeight - 300 && document.getElementById("map")?.contains(document.elementFromPoint(p.x,p.y))) return {x:p.x,y:p.y};
    }
    throw new Error("No suitable visible cell");
  });
  await page.getByRole("textbox",{name:"Nation name"}).fill("Tutorial Realm");
  await page.getByRole("textbox",{name:"Capital name"}).fill("Firsthold");
  await page.mouse.click(capital.x, capital.y);
  await expect(page.getByRole("heading",{name:"Paint your kingdom"})).toBeVisible();
  const state = await page.evaluate(()=>pack.states.find(s=>s.i&&!s.removed&&s.name==="Tutorial Realm")!.i);
  // The camera focuses on the capital. Clicking its border is valid, not only adjacent neutral land.
  const border = await page.evaluate(id=>{
    const [x,y] = pack.cells.p[pack.states[id].center];
    const p = new DOMPoint(x,y).matrixTransform(document.querySelector<SVGGElement>("#viewbox")!.getScreenCTM()!);
    return {x:p.x,y:p.y};
  },state);
  await page.mouse.move(border.x-2,border.y-2);
  await page.mouse.move(border.x,border.y);
  await expect(page.locator("#ko-preview polygon").first()).toBeAttached();
  await page.mouse.click(border.x,border.y);
  await expect.poll(()=>page.evaluate(id=>pack.states[id].cells,state)).toBeGreaterThanOrEqual(4);
  await expect(page.getByRole("heading",{name:"Place a settlement"})).toBeVisible();
  const settlement = await page.evaluate(id=>{
    const m = document.querySelector<SVGGElement>("#viewbox")!.getScreenCTM()!;
    for (const i of pack.cells.i) {
      if (pack.cells.state[i]!==id || pack.cells.burg[i]) continue;
      const [x,y] = pack.cells.p[i];
      const p = new DOMPoint(x,y).matrixTransform(m);
      if(p.x>190 && p.x<innerWidth-270 && p.y>80 && p.y<innerHeight-200 && document.getElementById("map")?.contains(document.elementFromPoint(p.x,p.y))) return {x:p.x,y:p.y};
    }
    throw new Error("No visible settlement location");
  },state);
  await page.getByRole("textbox",{name:"Settlement name"}).fill("Secondhold");
  await page.mouse.move(settlement.x,settlement.y);
  await expect(page.locator("#tooltip")).toContainText("Development:");
  await page.mouse.click(settlement.x,settlement.y);
  await expect.poll(()=>page.evaluate(id=>pack.burgs.filter(b=>b?.i&&!b.removed&&b.state===id).length,state)).toBe(2);
  await expect(page.getByRole("button",{name:"Begin history",exact:true})).toBeVisible();
  await expect(page.getByText("Capital: Firsthold",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Focus capital"}).click();
  await page.getByRole("button",{name:"Begin history",exact:true}).click();
  await expect(page.locator(".ko-opportunity")).toBeVisible();
  await expect(page.getByRole("button",{name:"Toggle god mode"})).toBeVisible();
  await expect(page.locator(".ko-guide")).toHaveCount(0);
});
