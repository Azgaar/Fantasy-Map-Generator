import { expect, test } from "@playwright/test";
import { countMaps, waitForMap, waitForNextMap } from "./wait-for-map";

declare const FMG: any;
declare const pack: any;
declare const options: any;

test("controlled territories can have separated parts, including nested lordships", async ({ page }) => {
  test.setTimeout(120000);
  await page.goto("/Fantasy-Map-Generator-Renaissance/");
  await waitForMap(page);

  await page.evaluate(() => FMG.Controllers.ProvincesEditor.open());
  const selection = await page.evaluate(() => {
    const available = new Set(
      Array.from(document.querySelectorAll<HTMLOptionElement>("#controlledProvince option"), o => +o.value)
    );
    const occupied = new Set<number>(options.map.controlledTerritories?.flatMap((t: any) => t.cells) ?? []);
    const { cells, provinces } = pack;
    const allowed = (cell: number) => {
      const province = provinces[cells.province[cell]];
      const forms = [province?.formName, ...(province?.tags ?? [])].map(s => s?.toLowerCase());
      return available.has(cells.province[cell]) && cells.h[cell] >= 20 && !occupied.has(cell) &&
        cells.state[cell] === province.state &&
        !forms.some(s => ["barony", "баронство", "lordship", "лордство"].includes(s));
    };

    // Две несмежные клетки с общей соседней клеткой: её можно добавить, а затем стереть.
    for (const center of cells.i) {
      if (!allowed(center)) continue;
      const [x, y] = cells.p[center];
      if (x < 200 || x > 1700 || y < 150 || y > 750) continue;
      const province = cells.province[center];
      const neighbors: number[] = cells.c[center].filter((n: number) => allowed(n) && cells.province[n] === province);
      for (const a of neighbors) {
        for (const b of neighbors) {
          if (a === b || cells.c[a].includes(b)) continue;
          const [ax, ay] = cells.p[a];
          const [bx, by] = cells.p[b];
          if (Math.hypot(ax - bx, ay - by) <= 9) continue;
          return { province, a, b, center, points: [a, center, b].map(c => cells.p[c]) as [number, number][] };
        }
      }
    }
    throw new Error("No suitable province on the default map");
  });

  async function brush(index: number) {
    const [x, y] = selection.points[index];
    const point = await page.evaluate(([x, y]) => {
      const svg = document.querySelector<SVGGElement>("#viewbox")!;
      const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM()!);
      return { x: p.x, y: p.y };
    }, [x, y]);
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await page.mouse.move(point.x + 1, point.y + 1);
    await page.mouse.up();
  }

  async function setupBrush() {
    await expect(page.locator("#territoryName")).toBeVisible();
    await page.evaluate(([x, y]) => {
      FMG.zoomTo(x, y, 12, 0);
      const size = document.querySelector<HTMLInputElement>("#paintEditorBrush")!;
      size.value = "1";
      size.dispatchEvent(new Event("input", { bubbles: true }));
    }, selection.points[1]);
  }

  const saved = (name: string) => page.evaluate(name => options.map.controlledTerritories?.find((t: any) => t.name === name), name);
  const parentName = "Проверка разрозненных владений";
  const childName = "Разрозненное лордство";
  const separated = [selection.a, selection.b].sort((a, b) => a - b);

  await page.locator("#controlledProvince").selectOption(String(selection.province));
  await page.locator("#addControlled").click();
  await setupBrush();
  await page.locator("#territoryName").fill(parentName);
  await brush(0);
  await brush(2);
  await page.locator("#paintEditorApply").click();
  await expect(page.locator("#territoryName")).toHaveCount(0);
  const parent = await saved(parentName);
  expect([...parent.cells].sort((a, b) => a - b)).toEqual(separated);
  const row = page.locator(`[data-territory="${parent.id}"]`);
  const path = page.locator(`#controlled${parent.id}`);
  await expect(path).toHaveAttribute("d", /^M.*ZM.*Z$/);

  // Добавить перемычку и затем удалить её, не удаляя само владение.
  await row.getByRole("button", { name: "Изменить" }).click();
  await setupBrush();
  await brush(1);
  await page.locator("#paintEditorApply").click();
  await expect(page.locator("#territoryName")).toHaveCount(0);
  expect((await saved(parentName)).cells).toContain(selection.center);
  await row.getByRole("button", { name: "Изменить" }).click();
  await setupBrush();
  await page.locator("#paintEditorSelect").selectOption("0");
  await brush(1);
  await page.locator("#paintEditorApply").click();
  await expect(page.locator("#territoryName")).toHaveCount(0);
  expect([...(await saved(parentName)).cells].sort((a, b) => a - b)).toEqual(separated);

  await row.getByRole("button", { name: "+ Лордство" }).click();
  await setupBrush();
  await page.locator("#territoryName").fill(childName);
  await brush(0);
  await brush(2);
  await brush(1); // Клетка между участками вне границ баронства.
  await page.locator("#paintEditorApply").click();
  await expect(page.locator("#territoryName")).toHaveCount(0);
  const child = await saved(childName);
  expect(child.parent).toBe(parent.id);
  expect([...child.cells].sort((a, b) => a - b)).toEqual(separated);

  // Родитель по-прежнему не может потерять клетки своего лордства.
  await row.getByRole("button", { name: "Изменить" }).click();
  await setupBrush();
  await page.locator("#paintEditorSelect").selectOption("0");
  await brush(0);
  await page.locator("#paintEditorApply").click();
  await expect(page.locator("#paintEditorControls [role=alert]")).toContainText("Сохраните все клетки лордств");
  await page.locator("#paintEditorCancel").click();

  const data = await page.evaluate(() => FMG.Services.Save.prepareMapData());
  const before = await countMaps(page);
  await page.locator("#mapToLoad").setInputFiles({
    name: "controlled-territories.map",
    mimeType: "text/plain",
    buffer: Buffer.from(data)
  });
  await waitForNextMap(page, before);
  const restoredParent = await saved(parentName);
  expect({ ...restoredParent, cells: [...restoredParent.cells].sort((a, b) => a - b) }).toEqual({ ...parent, cells: separated });
  expect(await saved(childName)).toEqual(child);
  await page.evaluate(() => FMG.Layers.show("provinces"));
  await expect(path).toHaveAttribute("d", /^M.*ZM.*Z$/);
  await expect(page.locator(`#controlled${child.id}`)).toHaveAttribute("d", /^M.*ZM.*Z$/);
});
