// @vitest-environment jsdom
import { select } from "d3";
import { beforeEach, expect, it, vi } from "vitest";

const drawMarquee = vi.hoisted(() => vi.fn());
vi.mock("@/renderers/overlays/cell-selection", () => ({ drawMarquee, removeSelection: vi.fn() }));
vi.mock("@/ui/map/viewbox-events", () => ({ applyDefaultViewboxEvents: vi.fn() }));
vi.mock("@/services", () => ({ Services: {} }));

import { viewport } from "@/renderers/viewport/viewport";
import { pickArea, renderPreview, showNewMap } from "./new-map";

const onPick = vi.fn();
const mouse = (type: string, clientX: number, clientY: number, target: EventTarget = window) => {
  const event = new MouseEvent(type, { clientX, clientY, bubbles: true });
  Object.defineProperty(event, "view", { value: window }); // d3 listens there
  target.dispatchEvent(event);
};
const press = (x: number, y: number) => mouse("mousedown", x, y, document.getElementById("viewbox")!);

beforeEach(async () => {
  await new Promise(done => setTimeout(done)); // d3 swallows the clicks of the tick a drag ends in
  vi.clearAllMocks();
  Object.assign(globalThis, {
    options: { map: { graph: { width: 1000, height: 500 } } },
    styles: { ocean: { groups: { base: { attrs: { fill: "#466eab" } } } } }
  });
  document.body.innerHTML = `<div id="map"><div id="viewbox"></div></div>${renderPreview()}`;
  viewport.resize(1000, 500);
  viewport.moveTo(2, -200, -100);
  select("#viewbox").on(".drag", null);
  pickArea(onPick);
});

it("gives the area under a box drawn in any direction, no further than the map", () => {
  press(400, 300);
  mouse("mousemove", 200, -900);
  mouse("mouseup", 200, -900);
  expect(onPick).toHaveBeenLastCalledWith([200, 0, 300, 200]);
});

it("ignores a box too thin to be meant", () => {
  press(400, 300);
  mouse("mousemove", 600, 302);
  mouse("mouseup", 600, 302);
  expect(onPick).not.toHaveBeenCalled();
});

it("gives no area on a click", () => {
  mouse("click", 400, 300, document.getElementById("viewbox")!);
  expect(onPick).toHaveBeenCalledExactlyOnceWith(null);
});

it("places the picture and the outline by the projection of the new map", () => {
  // the part from (100, 50) is enlarged twice and mirrored
  const projection = (x: number, y: number): [number, number] => [800 - (x - 100) * 2, (y - 50) * 2];
  const inverse = (x: number, y: number): [number, number] => [(800 - x) / 2 + 100, y / 2 + 50];
  showNewMap({ width: 800, height: 400, projection, inverse });

  const outline = [
    [500, 50],
    [100, 50],
    [100, 250],
    [500, 250]
  ];
  expect(drawMarquee).toHaveBeenCalledWith(outline, false);
  const preview = document.getElementById("newMapPreview")!;
  expect([preview.style.width, preview.style.height]).toEqual(["400px", "200px"]); // half the new map
  expect(preview.querySelector("canvas")!.style.transform).toBe("matrix(-1,0,0,1,500,-50)");
});
