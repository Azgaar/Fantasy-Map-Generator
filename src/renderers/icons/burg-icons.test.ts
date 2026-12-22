// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from "vitest";
import "@/model/styles/styles";
import { Layers } from "@/renderers/layers";
import { viewport } from "@/renderers/viewport/viewport";
import { ViewportLayers } from "@/renderers/viewport/viewport-renderer";
import { BurgIcons } from "./burg-icons";
import type { Sprite } from "./icon-painter";

const show = vi.hoisted(() => vi.fn());
vi.mock("@/renderers/layers", async () => ({
  Layers: { ...(await import("@/renderers/layers.testing")).layerLookup, isOn: () => true }
}));
// set art is anchored at its frame's corner here, so a group's translate is its shift alone
vi.mock("@/model/icon-sets", () => ({ IconSets: { setForId: () => undefined } }));
vi.mock("@/model/icons", () => ({
  Icons: {
    areSettled: () => true,
    href: (id: string) => `#${id}`,
    anchoredBox: (id: string) => (/^(burgs|ports)-/.test(id) ? [0, 0, 1, 1] : null)
  },
  CustomIcons: { subscribe: vi.fn() }
}));
vi.mock("./icon-painter", () => ({
  IconPainter: class {
    show = show;
    clear = vi.fn();
    constructor(readonly canvas: HTMLCanvasElement) {}
  }
}));

const draw = () => BurgIcons.draw(Layers.get("burgIcons"));
const drawn = () => (show.mock.lastCall![0] as Sprite[]).map(({ id }) => id);
const exported = () => {
  const copy = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  copy.innerHTML = '<g id="burgIcons" data-layer="burgIcons"></g>';
  ViewportLayers.renderTo(copy);
  return copy;
};

beforeEach(() => {
  BurgIcons.clear();
  viewport.resize(100, 100);
  viewport.moveTo(1, 0, 0);
  document.body.innerHTML = `<div id="burgIconsLayer"><canvas id="burgIconsCanvas"></canvas><svg><g id="burgIcons" data-layer="burgIcons"></g></svg></div>`;
  globalThis.pack = { burgs: [{}, { i: 1, group: "town", x: 10, y: 10 }] } as never;
  styles.burgIcons.groups.town.groups.icons.options.size = 3;
  styles.burgIcons.groups.town.groups.icons.options.icon = "burgs-atlas-circle";
  styles.burgIcons.groups.town.groups.anchors.options = { size: 3, icon: "ports-anchor" };
  options.map.burgs.groups = [{ name: "town", order: 0 }] as never;
});

test("a group draws its icons and then its anchors, the lowest group first; the removed and the iconless are left out", async () => {
  options.map.burgs.groups.push({ name: "custom", order: -1 } as never);
  const burg = pack.burgs[1];
  pack.burgs.push(
    { ...burg, i: 2, port: 1 },
    { ...burg, i: 3, group: "custom", port: 1 },
    { ...burg, i: 4, removed: true }
  );
  await draw();
  expect(drawn()).toEqual(["burg3", "anchor3", "burg1", "burg2", "anchor2"]);

  styles.burgIcons.groups.town.groups.icons.options.icon = "";
  await draw();
  expect(drawn()).toEqual(["anchor3", "anchor2"]); // a group without a style of its own takes the town's
});

test("an export has every burg as vectors, in the groups the svg map had", async () => {
  Object.assign(styles.burgIcons.groups.town.groups.anchors.options, { icon: "ports-harbor", dx: -2, dy: 1 });
  pack.burgs.push({ ...pack.burgs[1], i: 2, x: 500, port: 1 });
  const copy = exported();
  const anchor = copy.querySelector('[data-group="town"] > [data-group="anchors"] > #anchor2')!;
  expect(copy.querySelectorAll('[data-group="town"] > [data-group="icons"] > use')).toHaveLength(2);
  expect([anchor.getAttribute("href"), anchor.getAttribute("x"), anchor.getAttribute("width")]).toEqual([
    "#ports-harbor",
    "500",
    "1em"
  ]);
  expect(anchor.parentElement!.getAttribute("style")).toBe("transform: translate(-2em, 1em)");
  expect(anchor.parentElement!.getAttribute("font-size")).toBe("3%");
});

test("markup preserves special characters in group names, symbols and styles", () => {
  const [name, icon, fill] = ['town & "port"', 'burgs-&"circle', 'url(#pattern-&"fill)'];
  options.map.burgs.groups[0].name = name;
  pack.burgs[1].group = name;
  styles.burgIcons.groups.town.groups.icons.options.icon = icon;
  styles.burgIcons.groups.town.groups.icons.attrs.fill = fill;

  const icons = exported().querySelector<SVGElement>('[data-group="icons"]')!;
  expect((icons.parentElement as unknown as SVGElement).dataset.group).toBe(name);
  expect(icons.dataset.icon).toBe(icon);
  expect(icons.getAttribute("fill")).toBe(fill);
  expect(icons.querySelector("use")!.getAttribute("href")).toBe(`#${icon}`);
});

test("a hit follows the zoomed size and the shift of the art", async () => {
  Object.assign(styles.burgIcons.groups.town.groups.anchors.options, { size: 20, dx: 1.5, dy: 0 });
  pack.burgs[1].port = 1;
  await draw();
  const hits = (x: number, y: number) => {
    BurgIcons.standIn([x, y]);
    return Array.from(document.querySelectorAll("#burgIcons use"), use => use.id);
  };
  const boxes = BurgIcons.getBoxes().map(({ box }) => [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2]);
  expect(hits(boxes[0][0], boxes[0][1])).toContain("burg1");
  expect(hits(boxes[1][0], boxes[1][1])).toContain("anchor1");
  expect(boxes[1][0]).toBeGreaterThan(boxes[0][0]);
  expect(hits(90, 90)).toEqual([]);
});

test("the boxes labels avoid follow the map as it is, not as it was drawn", async () => {
  await draw();
  pack.burgs = [{}, { i: 1, group: "town", x: 70, y: 10 }] as never;
  expect(BurgIcons.getBoxes()).toMatchObject([{ burg: 1, box: { x0: 70 } }]);
  BurgIcons.clear();
  expect(BurgIcons.getBoxes()).toEqual([]);
});
