import { expect, type Page, test } from "@playwright/test";
import { waitForMap } from "./wait-for-map";

// Notes live on the entity they describe, so a note is read back off pack rather than off a side table
const noteOf = (page: Page, path: string) => page.evaluate(`(window.pack.${path} || {}).note`);

/** Put a note on the first burg and on the first regiment, and return the burg the editor should show */
async function seedNotes(page: Page) {
  return page.evaluate(() => {
    const { pack } = window as any;
    const burg = pack.burgs.find((b: any) => b?.i && !b.removed);
    burg.note = "<p>Hello <strong>world</strong></p>";

    const embedBurg = pack.burgs.find((b: any) => b?.i && !b.removed && b.i !== burg.i);
    embedBurg.note = '<div>Dungeon</div><iframe src="about:blank"></iframe>';

    const state = pack.states.find((s: any) => s?.i && !s.removed && s.military?.length);
    state.military[0].note = "<p>Formed in living memory</p>";

    return { burgId: burg.i, burgName: burg.name, embedId: embedBurg.i, stateId: state.i };
  });
}

test.describe("Notes Editor", () => {
  test.beforeEach(async ({ page }) => {
    // a first visit raises the "generator was updated" window 6s in, which would stand in for any
    // alert the editor itself raises. Arriving as a returning visitor keeps the check below honest
    await page.addInitScript(() => localStorage.setItem("version", "99.0.0"));
    await page.goto("/?seed=test-notes&width=1280&height=720");
    await waitForMap(page);
  });

  test.afterEach(async ({ page }) => {
    // nothing the editor does may surface as an alert dialog
    await expect(page.locator(".dialog-window:has(.message):visible")).toHaveCount(0);
  });

  test("edits a note in the bundled rich text editor and writes it onto the entity", async ({ page }) => {
    const { burgId } = await seedNotes(page);
    await page.evaluate(id => (window as any).FMG.Controllers.BurgEditor.open(id), burgId);
    await page.click("#burglLegend");

    const editor = page.locator("#notesEditor .ql-editor");
    await editor.click();
    await page.keyboard.press("End");
    await page.keyboard.type(" again");

    // typing at the end of a bold word continues the bold run, so the new text lands inside <strong>
    expect(await noteOf(page, `burgs[${burgId}]`)).toMatch(/<strong>world again<\/strong>/);
    await expect(page.locator("#notesBody")).toContainText("again");
  });
});
