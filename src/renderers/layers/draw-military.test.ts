// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from "vitest";
import "@/model/styles/styles";
import type { Regiment } from "@/model/political/military-generator";
import { Layer } from "@/renderers/layers/layer";
import { drawMilitary, drawRegiment, moveRegiment, updateRegimentIcon } from "./draw-military";

vi.mock("@/model/icons", () => ({
  Icons: { href: (id: string) => `#${id}`, kind: (id: string) => (id.startsWith("glyph-") ? "glyph" : "set") },
  CustomIcons: { subscribe: vi.fn() }
}));

beforeEach(() => {
  document.body.innerHTML = '<svg><g id="military" data-layer="military"></g></svg>';
  styles.military.options.boxSize = 5;
  globalThis.pack = { states: [{ i: 0 }, { i: 1, color: "#888888", military: [] }] } as never;
});

const box = () =>
  ["x", "y", "width", "height"].map(name => document.querySelector("use.regimentIcon")!.getAttribute(name));

test("changing the selected icon updates its frame as well as its reference", () => {
  const regiment = { i: 1, state: 1, icon: "glyph-2694-fe0f", x: 50, y: 50, n: 0, a: 10 } as Regiment;
  drawRegiment(regiment, 1);
  const use = document.querySelector<SVGUseElement>("use.regimentIcon")!;
  for (const [icon, frame] of [
    ["custom-image", ["-25", "-5", "10", "10"]],
    ["glyph-2694-fe0f", ["-24", "-4", "8", "8"]]
  ] as const) {
    regiment.icon = icon;
    updateRegimentIcon(use, regiment);
    expect(use.getAttribute("href")).toBe(`#${icon}`);
    expect(box()).toEqual(frame);
  }
});

test("a regiment is drawn around its point, the same on bulk draw, single draw and movement", async () => {
  const regiment = { i: 1, state: 1, icon: "glyph-2694-fe0f", x: 50, y: 50, n: 0, a: 10, angle: 30 } as Regiment;
  pack.states[1].military = [regiment];
  const group = () => document.querySelector<SVGGElement>("#regiment1-1")!;

  drawMilitary(new Layer({ id: "military", parent: "viewbox" }));
  const frame = box();
  expect(group().getAttribute("transform")).toBe("translate(50 50) rotate(30)");
  expect(group().querySelector("svg")!.getAttribute("height")).toBe("0.1em"); // the box height in the layer font

  document.getElementById("military")!.replaceChildren();
  drawRegiment(regiment, 1);
  expect(box()).toEqual(frame);

  moveRegiment(regiment, 51, 51);
  await vi.waitFor(() => expect(group().getAttribute("transform")).toBe("translate(51 51) rotate(30)"));
  expect(box()).toEqual(frame);
});
