// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from "vitest";
import { Styles } from "@/model/styles/styles";
import { Layers } from "@/renderers/layers";
import { StyleWriter } from "@/renderers/style-writer";
import { viewport } from "@/renderers/viewport/viewport";
import { ViewportLayers } from "@/renderers/viewport/viewport-renderer";
import type { IconLook, Sprite } from "./icon-painter";
import { ReliefIcons } from "./relief-icons";

const show = vi.hoisted(() => vi.fn());
vi.mock("@/renderers/layers", async () => ({
  Layers: { ...(await import("@/renderers/layers.testing")).layerLookup, isOn: () => true, draw: vi.fn() }
}));
vi.mock("@/model/icons", () => ({
  Icons: { areSettled: () => true, href: (id: string) => `#${id}` },
  CustomIcons: { subscribe: vi.fn() }
}));
vi.mock("./icon-painter", () => ({
  IconPainter: class {
    show = show;
    clear = vi.fn();
    constructor(readonly canvas: HTMLCanvasElement) {}
  }
}));

const painted = () => show.mock.lastCall as [Sprite[], IconLook];
const draw = () => ReliefIcons.draw(Layers.get("relief"));
const standIns = () => Array.from(document.querySelectorAll("#relief use"), use => Number(use.getAttribute("data-id")));

beforeEach(() => {
  ReliefIcons.clear();
  document.body.innerHTML = /* html */ `<div id="map"><div id="viewbox">
    <div id="reliefLayer"><canvas id="reliefCanvas"></canvas><svg><g id="relief" data-layer="relief"></g></svg></div>
  </div></div>`;
  Styles.set(Styles.parse(Styles.defaults));
  globalThis.pack = { relief: [{ type: "mount", x: 10, y: 20, s: 4 }] } as unknown as typeof pack;
  viewport.resize(1000, 1000);
  viewport.moveTo(1, 0, 0);
});

test("the style size scales the drawn icon about its anchor without touching the data", async () => {
  styles.relief.options.size = 1;
  await draw();
  const { scale } = painted()[0][0];
  expect(painted()[0][0]).toMatchObject({ x: 10, y: 20 });

  styles.relief.options.size = 2;
  await draw();
  expect(painted()[0][0]).toMatchObject({ x: 8, y: 18, scale: scale * 2 }); // the anchor stays at (12, 22)
  expect(pack.relief[0]).toEqual({ type: "mount", x: 10, y: 20, s: 4 });
});

test("a library icon draws itself; a type draws its pinned or the style's set", async () => {
  pack.relief = [
    { type: "mount", variant: 2, x: 0, y: 0, s: 4 },
    { type: "mount", set: "gray", x: 0, y: 0, s: 4 },
    { icon: "custom-a", x: 0, y: 0, s: 4 }
  ];
  await draw();
  expect(painted()[0].map(({ art }) => art.symbol)).toEqual([
    "relief-simple-mount-2",
    "relief-gray-mount-1",
    "custom-a"
  ]);
});

test("the painter gets the stroke and the clip of the style, the canvas its opacity", async () => {
  Object.assign(styles.relief.attrs, { stroke: "#aabbcc", mask: "url(#land)", opacity: 0.5, filter: "sepia(1)" });
  StyleWriter.writeAttr(["relief", "attrs", "stroke"]);
  await draw();
  const [, look] = painted();
  expect(look.clip).toBe("land");
  expect(look.ink).toContain("stroke:");
  expect(document.querySelector("canvas")!.style.opacity).toBe("0.5");
});

test("a filter that only changes colours goes into the pictures, one that spreads stays on the canvas", async () => {
  const filterWith = async (filter: string) => {
    styles.relief.attrs.filter = filter;
    await draw();
    return [painted()[1].ink.includes(`filter:${filter}`), document.querySelector("canvas")!.style.filter];
  };
  expect(await filterWith("sepia(1) saturate(2)")).toEqual([true, ""]);
  expect(await filterWith("blur(2px)")).toEqual([false, "blur(2px)"]);
});

test("the icons under a point stand in for the canvas in paint order, and leave with the pointer", async () => {
  styles.relief.options.size = 1;
  pack.relief = [
    { type: "mount", x: 0, y: 0, s: 40 },
    { type: "hill", x: 100, y: 100, s: 10 },
    { type: "hill", x: 20, y: 20, s: 12 }
  ];
  await draw();
  expect(standIns()).toEqual([]);
  expect(ReliefIcons.standIn([25, 25])).toBe(true);
  expect(standIns()).toEqual([0, 2]);
  const [first] = document.querySelectorAll("#relief use");
  expect(ReliefIcons.standIn([2, 2])).toBe(true);
  expect(standIns()).toEqual([0]);
  expect(document.querySelector("#relief use")).toBe(first);
  expect(ReliefIcons.standIn([2, 2])).toBe(false); // nothing new
  expect(ReliefIcons.standIn([60, 60])).toBe(true);
  expect(standIns()).toEqual([]);
});

test("a stand-in follows its icon through a redraw as the same element, or a touch drag would end", async () => {
  styles.relief.options.size = 1;
  await draw();
  ReliefIcons.standIn([12, 22]);
  const use = document.querySelector("#relief use")!;

  pack.relief[0].x = 60;
  await draw();
  expect(document.querySelector("#relief use")).toBe(use);
  expect(use.getAttribute("x")).toBe("60");

  pack.relief = [{ type: "hill", x: 0, y: 0, s: 4 }];
  await draw();
  expect(use.getAttribute("href")).toContain("hill");
});

test("an export gets the icons of its area as vectors, in paint order", () => {
  styles.relief.options.size = 1;
  pack.relief = Array.from({ length: 6 }, (_, i) => ({ type: "mount", x: i % 2 ? 600 : 100, y: i * 10, s: 4 }));
  const copy = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  copy.innerHTML = '<g id="relief" data-layer="relief"></g>';
  ViewportLayers.renderTo(copy, { scale: 1, x0: 0, y0: 0, x1: 400, y1: 1000 });
  const ids = Array.from(copy.querySelectorAll("use"), use => Number(use.getAttribute("data-id")));
  expect(ids).toEqual([0, 2, 4]);
});
