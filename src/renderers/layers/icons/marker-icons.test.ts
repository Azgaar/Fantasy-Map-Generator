// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from "vitest";
import type { Marker } from "@/model/story/markers-generator";
import { Layers } from "@/renderers/layers/layers";
import { viewport } from "@/renderers/viewport/viewport";
import { ViewportLayers } from "@/renderers/viewport/viewport-renderer";
import type { Sprite } from "./icon-painter";

const show = vi.hoisted(() => vi.fn());
vi.mock("@/renderers/layers/layers", async () => ({
  Layers: { ...(await import("@/renderers/layers/layers.testing")).layerLookup, isOn: () => true }
}));
vi.mock("./icon-painter", () => ({
  IconPainter: class {
    show = show;
    clear = vi.fn();
  }
}));

import "@/model/styles/styles";
import "@/model/physical/relief-generator"; // the models own the icon sets references resolve against
import "@/model/political/burgs-generator";
import "@/model/economy/goods-generator";
import { MarkerIcons } from "./marker-icons";

const marker = (i: number, x = 50, y = 50): Marker =>
  ({ i, x, y, icon: "glyph-1f30b", type: "volcano", name: "Volcano", cell: 0 }) as Marker;
const draw = () => MarkerIcons.draw(Layers.get("markers"));
const sprites = () => show.mock.lastCall![0] as Sprite[];
const drawn = () => sprites().map(({ id }) => id);
const exported = () => {
  const copy = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  copy.innerHTML = '<g id="markers" data-layer="markers"></g>';
  ViewportLayers.renderTo(copy);
  return Array.from(copy.querySelectorAll("#markers > svg"), ({ id }) => id);
};

beforeEach(() => {
  MarkerIcons.clear();
  MarkerIcons.setFilter(null);
  MarkerIcons.setEdited(null);
  viewport.resize(100, 100);
  viewport.moveTo(1, 0, 0);
  document.body.innerHTML = `<svg><defs id="defs-icons"></defs></svg><div id="markersLayer"><canvas id="markersCanvas"></canvas><svg><g id="markers" data-layer="markers"></g></svg></div>`;
  globalThis.pack = { markers: [marker(1), marker(2, 500)] } as never;
});

test("pins, the overview filter and hidden markers apply on screen and in an export", async () => {
  await draw();
  expect(drawn()).toEqual(["marker1", "marker2"]);
  expect(exported()).toEqual(["marker1", "marker2"]);

  pack.markers = [marker(1), { ...marker(2), pinned: true }, { ...marker(3), pinned: true, hidden: true }];
  await draw();
  expect(drawn()).toEqual(["marker2"]);
  MarkerIcons.setFilter([1]);
  await draw();
  expect(drawn()).toEqual([]);
  expect(exported()).toEqual([]);
});

test("the edited marker is on top and shown whatever the filter, until it is gone", async () => {
  const [edited] = pack.markers;
  MarkerIcons.setFilter([2]);
  MarkerIcons.setEdited(edited);
  await draw();
  expect(drawn()).toEqual(["marker2", "marker1"]);
  pack.markers = [pack.markers[1]];
  await draw();
  expect(drawn()).toEqual(["marker2"]);
});

test("markers that look the same share a picture; its frame holds an icon larger than the pin", async () => {
  pack.markers.push({ ...marker(3), fill: "#ff0000" }, { ...marker(4), px: 40, dy: 0 });
  await draw();
  const [first, second, red, large] = sprites().map(({ art }) => art);
  expect(second).toBe(first);
  expect(red).not.toBe(first);
  expect(first).toMatchObject({ left: -15, top: -30, side: 30 });
  expect(large.top).toBeLessThan(-50);
});

test("the pointer finds a marker by its place and an outline by its id", async () => {
  await draw();
  expect(MarkerIcons.standIn([50, 40])).toBe(true);
  expect(document.querySelector("#marker1 use")?.getAttribute("href")).toBe("#glyph-1f30b");
  expect(MarkerIcons.standIn("marker2")).toBe(true);
  expect(document.getElementById("marker1")).toBeNull();
  expect(document.getElementById("marker2")).not.toBeNull();
});

test("a marker an editor holds follows its data in the same element, wherever the pointer is", async () => {
  await draw();
  MarkerIcons.standIn("marker1");
  const element = document.getElementById("marker1")!;
  element.classList.add("draggable");
  pack.markers[0].x = 60;
  await draw();
  MarkerIcons.standIn([500, 500]);
  expect(document.getElementById("marker1")).toBe(element);
  expect(element.getAttribute("x")).toBe("60");
  expect(element.classList.contains("draggable")).toBe(true);
});
