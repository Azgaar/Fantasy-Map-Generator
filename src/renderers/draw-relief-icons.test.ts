// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Styles } from "@/model/styles/styles";
import { Layers } from "@/renderers/layers";
import { StyleWriter } from "@/renderers/style-writer";
import { setViewportSize, setViewportTransform } from "@/renderers/viewport/viewport";
import { ViewportLayers } from "@/renderers/viewport/viewport-renderer";
import { drawRelief, installReliefPresentation, removeRelief } from "./draw-relief-icons";

vi.mock("@/renderers/layers", async () => ({
  Layers: { ...(await import("@/renderers/layers.testing")).layerLookup, isOn: () => true, draw: vi.fn() }
}));
vi.mock("@/model/icons", () => ({
  Icons: { areSettled: () => true, href: (id: string) => `#${id}` }
}));

beforeEach(() => {
  document.body.innerHTML = '<svg id="map"><g id="viewbox"><g id="relief" data-layer="relief"></g></g></svg>';
  Styles.set(Styles.parse(Styles.defaults));
  globalThis.pack = { relief: [{ type: "mount", x: 10, y: 20, s: 4 }] } as unknown as typeof pack;
  setViewportSize(1000, 1000);
  setViewportTransform(1, 0, 0);
});

test("the style size scales the drawn icon about its anchor without touching the data", async () => {
  styles.relief.options.size = 1;
  await drawRelief();
  let use = document.querySelector("#relief use")!;
  expect(use.getAttribute("x")).toBe("10");
  expect(use.getAttribute("y")).toBe("20");
  expect(use.getAttribute("width")).toBe("4");

  styles.relief.options.size = 2;
  await drawRelief();
  use = document.querySelector("#relief use")!;
  expect(use.getAttribute("x")).toBe("8"); // 10 - (8 - 4) / 2
  expect(use.getAttribute("y")).toBe("18"); // 20 - (8 - 4) / 2: the anchor stays at (12, 22)
  expect(use.getAttribute("width")).toBe("8");
  expect(pack.relief[0]).toEqual({ type: "mount", x: 10, y: 20, s: 4 });
});

test("a bigger icon above a smaller one stays behind it, at any size", async () => {
  // pack.relief is ordered by the anchor; the big icon's box bottom is lower, but its anchor is not,
  // so it must draw first and the smaller hill below it must cover it
  globalThis.pack = {
    relief: [
      { type: "mount", x: 0, y: 0, s: 40 }, // anchor 20, box bottom 40
      { type: "hill", x: 30, y: 20, s: 12 } // anchor 26, box bottom 32
    ]
  } as unknown as typeof pack;

  for (const size of [1, 0.5, 3]) {
    styles.relief.options.size = size;
    await drawRelief();
    const uses = Array.from(document.querySelectorAll("#relief use"));
    expect(uses, `size ${size}`).toHaveLength(2);
    // the drawn anchor is the data anchor at every size, so the array order stays the paint order
    const anchors = uses.map(use => Number(use.getAttribute("y")) + Number(use.getAttribute("height")) / 2);
    expect(anchors, `size ${size}`).toEqual([20, 26]);
  }
});

test("a library icon draws itself; a type draws its pinned or the style's set", async () => {
  pack.relief = [
    { type: "mount", variant: 2, x: 0, y: 0, s: 4 },
    { type: "mount", set: "gray", x: 0, y: 0, s: 4 },
    { icon: "custom-a", x: 0, y: 0, s: 4 }
  ];
  await drawRelief();
  const hrefs = Array.from(document.querySelectorAll("#relief use"), use => use.getAttribute("href"));
  expect(hrefs).toEqual(["#relief-simple-mount-2", "#relief-gray-mount-1", "#custom-a"]);
});

test("relief stroke color is a group attribute shared by mixed sets without replacing icons", async () => {
  styles.relief.options.set = "stickers";
  pack.relief = [
    { type: "mount", x: 30, y: 30, s: 40 },
    { type: "hill", x: 30, y: 30, s: 8, set: "gray" },
    { type: "grass", x: 30, y: 30, s: 18, set: "illustrated" }
  ];
  await drawRelief();
  const terrain = document.querySelector("#relief")!;
  const uses = Array.from(terrain.querySelectorAll("use"));
  expect(uses).toHaveLength(3);
  for (const color of ["#aabbcc", "#23343f"]) {
    styles.relief.attrs.stroke = color;
    StyleWriter.writeAttr(["relief", "attrs", "stroke"]);
    expect(terrain.getAttribute("stroke")).toBe(styles.relief.attrs.stroke);
    expect(Array.from(terrain.querySelectorAll("use"))).toEqual(uses);
    for (const use of uses) {
      expect(use.hasAttribute("style")).toBe(false);
      expect(use.hasAttribute("stroke-width")).toBe(false);
      expect(use.hasAttribute("stroke")).toBe(false);
    }
  }
});

test("a pan keeps the drawn icons and puts the new ones in paint order between them", async () => {
  // even icons on the left, odd ones off to the right: widening the view interleaves new icons with kept ones
  pack.relief = Array.from({ length: 10 }, (_, i) => ({ type: "mount", x: i % 2 ? 600 : 100, y: i * 10, s: 4 }));
  styles.relief.options.size = 1;
  setViewportSize(400, 1000);
  await drawRelief();
  const ids = () => Array.from(document.querySelectorAll("#relief use"), use => Number(use.getAttribute("data-id")));
  expect(ids()).toEqual([0, 2, 4, 6, 8]);
  const kept = document.querySelector('#relief use[data-id="4"]');

  setViewportSize(1000, 1000);
  ViewportLayers.renderNow();
  expect(ids()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect(document.querySelector('#relief use[data-id="4"]')).toBe(kept);

  setViewportTransform(1, -500, 0); // the left column leaves the view
  ViewportLayers.renderNow();
  expect(ids()).toEqual([1, 3, 5, 7, 9]);
});

let uninstall: (() => void) | undefined;
afterEach(() => {
  uninstall?.();
  uninstall = undefined;
});
test("a live presentation never replaces vectors in export clones", async () => {
  await drawRelief();
  const clear = vi.fn();
  uninstall = installReliefPresentation({
    render: root => {
      root.innerHTML = "<foreignObject/>";
      return true;
    },
    invalidate: vi.fn(),
    clear
  });
  const clone = document.querySelector("#map")!.cloneNode(true) as SVGSVGElement;
  ViewportLayers.renderTo(clone);
  expect(clone.querySelector("foreignObject")).toBeNull();
  expect(clone.querySelectorAll("#relief use")).toHaveLength(1);
  expect(document.querySelector("#relief foreignObject")).not.toBeNull();
  expect(clear).not.toHaveBeenCalled();
});

test("declining native presentation preserves the ordinary SVG path", async () => {
  await drawRelief();
  uninstall = installReliefPresentation({ render: () => false, invalidate: vi.fn(), clear: vi.fn() });
  expect(document.querySelectorAll("#relief use")).toHaveLength(1);
});

test("redraw invalidates native data, removal releases it, and uninstall restores vectors", async () => {
  await drawRelief();
  const invalidate = vi.fn(),
    clear = vi.fn();
  uninstall = installReliefPresentation({
    render: root => {
      root.innerHTML = "<foreignObject/>";
      return true;
    },
    invalidate,
    clear
  });
  await drawRelief();
  expect(invalidate).toHaveBeenCalledOnce();
  removeRelief(Layers.get("relief"));
  expect(clear).toHaveBeenCalledOnce();
  expect(document.querySelector("#relief")!.childElementCount).toBe(0);
  await drawRelief();
  uninstall();
  expect(document.querySelectorAll("#relief use")).toHaveLength(1);
});
