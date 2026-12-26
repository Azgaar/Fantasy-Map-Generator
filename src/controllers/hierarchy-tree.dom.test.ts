// Browser-mode tests (vitest.browser.config.ts): editing origins in the tree
import { afterEach, beforeEach, expect, test } from "vitest";
import { Dialog } from "@/ui/dialog/dialog";
import { DIALOGS_MARKUP, dialogButton } from "@/ui/dialog/dialog-testing";
import { HierarchyTree } from "./hierarchy-tree";

const click = (selector: string) =>
  document.querySelector(selector)!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
const selector = () => document.getElementById("hierarchyTree_originSelector");
const ancestries = () =>
  [...document.querySelectorAll<SVGGElement>('#hierarchyTree_nodes > g[data-id^="-"]')].map(node => node.textContent);

beforeEach(() => {
  document.body.innerHTML = DIALOGS_MARKUP;
  const cultures = [
    { i: 0, name: "Wildlands", origins: [null] },
    { i: 1, name: "Dunirr", code: "Du", ancestry: "Dwarven", origins: [0] },
    { i: 2, name: "Uruk", code: "Ur", ancestry: "Orkish", origins: [0] },
    { i: 3, name: "Eldar", code: "El", ancestry: "Elfish", origins: [0] }
  ];
  (globalThis as Record<string, unknown>).pack = { cultures };

  HierarchyTree.open({
    type: "cultures",
    data: pack.cultures,
    onNodeEnter: () => {},
    onNodeLeave: () => {},
    getDescription: () => "",
    getShape: () => undefined
  });
});

afterEach(() => {
  Dialog.close("hierarchyTree");
  document.body.replaceChildren();
});

test("the origin selector lists the other cultures and applies the choice, time after time", () => {
  click('#hierarchyTree_nodes > g[data-id="1"]');
  click("#hierarchyTree_selectedSelectButton");
  expect(selector()!.offsetHeight).toBeGreaterThan(0);
  expect(selector()!.querySelectorAll("form > div")).toHaveLength(3); // the top level and two cultures

  click('#hierarchyTree_originSelector input[type="radio"][value="3"]');
  dialogButton("Select").click();
  expect(selector()).toBeNull();
  expect(pack.cultures[1].origins).toEqual([3]);

  click("#hierarchyTree_selectedSelectButton");
  expect(selector()!.querySelector<HTMLInputElement>("input:checked")!.value).toBe("3"); // not the old origin
  click('#hierarchyTree_originSelector input[type="radio"][value="0"]');
  dialogButton("Select").click();
  expect(pack.cultures[1].origins).toEqual([0, 3]);
});

test("an ancestry leaves the tree with its last top-level culture, the others keep their labels", () => {
  expect(ancestries()).toEqual(["Dw", "Or", "EL"]);
  click('#hierarchyTree_nodes > g[data-id="1"]');
  click("#hierarchyTree_selectedSelectButton");
  click('#hierarchyTree_originSelector input[type="radio"][value="3"]');
  dialogButton("Select").click();
  expect(ancestries()).toEqual(["Or", "EL"]);
});
