// Browser-mode tests (vitest.browser.config.ts): the sources and tiles the icon picker opens with
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { CustomIcons, Icons } from "@/model/icons";
import "@/model/physical/relief-generator"; // the models own the set definitions the picker lists
import "@/model/political/burgs-generator";
import "@/model/economy/goods-generator";
import { DIALOGS_MARKUP, dialogButton } from "@/ui/dialog/dialog-testing";
import { IconPicker } from ".";

const pictures = vi.hoisted(() => ({ fromLink: vi.fn(), fromFile: vi.fn(), fit: vi.fn() }));
vi.mock("./pictures", () => ({ IconPictures: pictures }));

beforeEach(() => {
  vi.spyOn(Icons, "load");
  (globalThis as Record<string, unknown>).options = { map: { customIcons: [] } };
  (globalThis as Record<string, unknown>).Options = { save: vi.fn(), iconsChanged: vi.fn() };
  document.body.innerHTML = `${DIALOGS_MARKUP}<div id="statusLine"></div><svg id="defElements"><defs></defs></svg>`;
});

afterEach(async () => {
  await Promise.all(vi.mocked(Icons.load).mock.results.map(result => result.value));
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const open = (current: string, onPick = vi.fn()) => {
  IconPicker.open({ current, onPick, live: true });
  const dialog = document.getElementById("iconPicker")!;
  return {
    dialog,
    onPick,
    source: () => dialog.querySelector<HTMLElement>("nav .active")?.dataset.source,
    show: (source: string) => dialog.querySelector<HTMLElement>(`nav [data-source="${source}"]`)!.click(),
    pressed: () => [...dialog.querySelectorAll<HTMLElement>(".choices .pressed")].map(button => button.dataset.icon)
  };
};

test("a slot opens where its current icon is: a glyph on Emoji, a custom icon on Custom", () => {
  options.map.customIcons = [
    { id: "custom-1a2b3c4d", kind: "image", content: "https://a.b/c.png", viewBox: "0 0 100 100" }
  ];
  const glyph = open("glyph-58-49-56");
  expect(glyph.source()).toMatch(/^glyph\//); // typed text: the first emoji theme
  expect(glyph.dialog.querySelector<HTMLInputElement>(".glyphText input")!.value).toBe("XIV");

  const custom = open("custom-1a2b3c4d");
  expect(custom.source()).toBe("custom");
  expect(custom.pressed()).toEqual(["custom-1a2b3c4d"]);

  const none = open("");
  expect(none.source()).toBe("burgs-atlas"); // no icon yet: the first built-in entry
  expect(none.dialog.querySelector(".current .name")!.textContent).toBe("None");
});

test("picking presses the tile, names it in the header and hands its reference back; typed text is a glyph", () => {
  const { dialog, onPick, pressed, show } = open("goods-wood");
  dialog.querySelector<HTMLElement>('button[data-icon="goods-iron"]')!.click();
  expect(onPick).toHaveBeenLastCalledWith("goods-iron");
  expect(pressed()).toEqual(["goods-iron"]);
  expect(dialog.querySelector(".current .name")!.textContent).toBe("Iron");

  show("glyph/War & power");
  const input = dialog.querySelector<HTMLInputElement>(".glyphText input")!;
  input.value = "XIV";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  expect(onPick).toHaveBeenLastCalledWith("glyph-58-49-56");
});

test("without live, the pick is handed back on Apply only", () => {
  const onPick = vi.fn();
  IconPicker.open({ current: "goods-wood", onPick });
  document.querySelector<HTMLElement>('#iconPicker button[data-icon="goods-iron"]')!.click();
  expect(onPick).not.toHaveBeenCalled();
  dialogButton("Apply", "iconPicker").click();
  expect(onPick).toHaveBeenCalledExactlyOnceWith("goods-iron");
});

const LINKED = { kind: "image", content: "https://a.b/c.png", viewBox: "0 0 100 100" } as const;

test("a linked picture becomes a new custom icon and is picked; replacing keeps the id", async () => {
  pictures.fromLink.mockResolvedValue(LINKED);
  const { dialog, onPick, show } = open("");
  show("custom");
  dialog.querySelector<HTMLInputElement>(".customAdd input")!.value = "https://a.b/c.png";
  dialog.querySelector<HTMLElement>('[data-action="link"]')!.click();
  await vi.waitFor(() => expect(onPick).toHaveBeenCalled());
  const [added] = CustomIcons.all;
  expect(onPick).toHaveBeenLastCalledWith(added.id);
  expect(document.getElementById(added.id)?.tagName).toBe("symbol");
  expect(dialog.querySelectorAll(".panel [data-icon]")).toHaveLength(1);
  expect(dialog.querySelector('nav [data-source="custom"] small')!.textContent).toBe("1");

  pictures.fromLink.mockResolvedValue({ ...LINKED, content: "https://a.b/d.png" });
  dialog.querySelector<HTMLElement>('.currentActions [data-action="replace"]')!.click();
  expect(dialog.querySelector<HTMLElement>(".replacing")!.hidden).toBe(false);
  dialog.querySelector<HTMLElement>('[data-action="link"]')!.click();
  await vi.waitFor(() => expect(CustomIcons.get(added.id)?.content).toBe("https://a.b/d.png"));
  expect(CustomIcons.all).toHaveLength(1);
  expect(dialog.querySelector<HTMLElement>(".replacing")!.hidden).toBe(true);
});

test("removing tells how many slots use the icon, and removes it once confirmed", () => {
  options.map.customIcons = [{ id: "custom-1a2b3c4d", ...LINKED }];
  vi.spyOn(Icons, "uses").mockReturnValue({ marker: 12, good: 1 });
  const { dialog } = open("custom-1a2b3c4d");
  dialog.querySelector<HTMLElement>('.currentActions [data-action="remove"]')!.click();
  expect(document.querySelector(".dialog-message")!.textContent).toContain("markers (12), goods (1)");
  dialogButton("Remove").click();
  expect(CustomIcons.all).toEqual([]);
  expect(dialog.querySelector(".panel [data-icon]")).toBeNull();
  expect(dialog.querySelector(".currentActions")).toBeNull();
});
