// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from "vitest";
import { Styles } from "@/model/styles/styles";
import { StyleWriter } from "@/renderers/style-writer";
import { setViewportSize, setViewportTransform } from "@/renderers/viewport/viewport";
import { ViewportLayers } from "@/renderers/viewport/viewport-renderer";
import { drawRelief, standInRelief } from "./draw-relief-icons";
import { ReliefPainter } from "./relief-painter";

vi.mock("@/renderers/layers", async () => ({
  Layers: { ...(await import("@/renderers/layers.testing")).layerLookup, isOn: () => true, draw: vi.fn() }
}));
vi.mock("@/model/icons", () => ({
  Icons: { areSettled: () => true, href: (id: string) => `#${id}` },
  CustomIcons: { subscribe: vi.fn() }
}));
vi.mock("./relief-painter", () => ({ ReliefPainter: { show: vi.fn(), clear: vi.fn(), paint: vi.fn() } }));

const painted = () => vi.mocked(ReliefPainter.show).mock.lastCall!;
const standIns = () => Array.from(document.querySelectorAll("#relief use"), use => Number(use.getAttribute("data-id")));

beforeEach(() => {
  document.body.innerHTML = /* html */ `<div id="map"><div id="viewbox">
    <div id="reliefLayer"><canvas id="reliefCanvas"></canvas><svg><g id="relief" data-layer="relief"></g></svg></div>
  </div></div>`;
  Styles.set(Styles.parse(Styles.defaults));
  globalThis.pack = { relief: [{ type: "mount", x: 10, y: 20, s: 4 }] } as unknown as typeof pack;
  setViewportSize(1000, 1000);
  setViewportTransform(1, 0, 0);
});

test("the style size scales the drawn icon about its anchor without touching the data", async () => {
  styles.relief.options.size = 1;
  await drawRelief();
  expect(painted()[1][0]).toMatchObject({ x: 10, y: 20, size: 4 });

  styles.relief.options.size = 2;
  await drawRelief();
  expect(painted()[1][0]).toMatchObject({ x: 8, y: 18, size: 8 }); // the anchor stays at (12, 22)
  expect(pack.relief[0]).toEqual({ type: "mount", x: 10, y: 20, s: 4 });
});

test("a library icon draws itself; a type draws its pinned or the style's set", async () => {
  pack.relief = [
    { type: "mount", variant: 2, x: 0, y: 0, s: 4 },
    { type: "mount", set: "gray", x: 0, y: 0, s: 4 },
    { icon: "custom-a", x: 0, y: 0, s: 4 }
  ];
  await drawRelief();
  expect(painted()[1].map(({ symbol }) => symbol)).toEqual([
    "relief-simple-mount-2",
    "relief-gray-mount-1",
    "custom-a"
  ]);
});

test("the painter gets the stroke, the clip, the opacity and the filter of the style", async () => {
  Object.assign(styles.relief.attrs, { stroke: "#aabbcc", mask: "url(#land)", opacity: 0.5, filter: "sepia(1)" });
  StyleWriter.writeAttr(["relief", "attrs", "stroke"]);
  await drawRelief();
  const [canvas, , look] = painted();
  expect(look.clip).toBe("land");
  expect(look.ink).toContain("stroke:");
  expect([canvas.style.opacity, canvas.style.filter]).toEqual(["0.5", "sepia(1)"]);
});

test("the icons under a point stand in for the canvas in paint order, and leave with the pointer", async () => {
  styles.relief.options.size = 1;
  pack.relief = [
    { type: "mount", x: 0, y: 0, s: 40 },
    { type: "hill", x: 100, y: 100, s: 10 },
    { type: "hill", x: 20, y: 20, s: 12 }
  ];
  await drawRelief();
  expect(standIns()).toEqual([]);
  expect(standInRelief([25, 25])).toBe(true);
  expect(standIns()).toEqual([0, 2]);
  const [first] = document.querySelectorAll("#relief use");
  expect(standInRelief([2, 2])).toBe(true);
  expect(standIns()).toEqual([0]);
  expect(document.querySelector("#relief use")).toBe(first);
  expect(standInRelief([60, 60])).toBe(false);
  expect(standIns()).toEqual([]);
});

test("a stand-in follows its icon through a redraw as the same element, or a touch drag would end", async () => {
  styles.relief.options.size = 1;
  await drawRelief();
  standInRelief([12, 22]);
  const use = document.querySelector("#relief use")!;

  pack.relief[0].x = 60;
  await drawRelief();
  expect(document.querySelector("#relief use")).toBe(use);
  expect(use.getAttribute("x")).toBe("60");

  pack.relief = [{ type: "hill", x: 0, y: 0, s: 4 }];
  await drawRelief();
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
