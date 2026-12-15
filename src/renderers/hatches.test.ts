// @vitest-environment jsdom
import { beforeEach, expect, test } from "vitest";
import { requireFill } from "@/utils/color-utils";
import { Hatches } from "./hatches";

beforeEach(() => {
  document.body.innerHTML = `<svg><g id="defs-hatching">
    <pattern id="hatch6" patternTransform="rotate(45 0 0)"><circle style="fill: black" /><line style="stroke: black; stroke-width: 2" /></pattern>
  </g></svg><svg id="map"></svg>`;
});

test("black hatchings keep the base pattern id", () => {
  expect(Hatches.fill({ hatch: "hatch6", color: "#000000" })).toBe("url(#hatch6)");
  expect(Hatches.fill({ hatch: "hatch6", color: "#c0392b" })).toBe("url(#hatch6-c0392b)");
  expect(Hatches.fill({ hatch: "hatch6", size: 150 })).toBe("url(#hatch6-s150)");
  expect(Hatches.fill({ hatch: "hatch6", color: "#c0392b", size: 55 })).toBe("url(#hatch6-c0392b-s55)");
  expect(Hatches.parse("url(#hatch6)")).toEqual({
    hatch: "hatch6",
    color: "#000000",
    background: "",
    angle: 0,
    size: 100
  });
  expect(Hatches.parse("url(#hatch6-c0392b-s55)")).toMatchObject({ color: "#c0392b", background: "", size: 55 });
  expect(Hatches.parse("#c0392b")).toBeNull();
});

test("a background follows the ink, which is then always written", () => {
  expect(Hatches.fill({ hatch: "hatch47", background: "#ffffff" })).toBe("url(#hatch47-000000-ffffff)");
  const hatching = { hatch: "hatch47", color: "#c0392b", background: "#f2e6d0", angle: 30, size: 150 };
  const fill = Hatches.fill(hatching);
  expect(fill).toBe("url(#hatch47-c0392b-f2e6d0-r30-s150)");
  expect(Hatches.parse(fill)).toEqual(hatching);
});

test("requireFill accepts colored hatchings", () => {
  expect(requireFill("url(#hatch6-c0392b)")).toBe("url(#hatch6-c0392b)");
  expect(requireFill("url(#hatch6-s200)")).toBe("url(#hatch6-s200)");
  expect(requireFill("url(#hatch6-c0392b-f2e6d0-s200)")).toBe("url(#hatch6-c0392b-f2e6d0-s200)");
  expect(() => requireFill("url(#hatch6-red)")).toThrow();
  expect(requireFill("url(#hatch6-r180-s1000)")).toBe("url(#hatch6-r180-s1000)");
  expect(() => requireFill("url(#hatch6-s24)")).toThrow();
  expect(() => requireFill("url(#hatch6-s1001)")).toThrow();
  expect(() => requireFill("url(#hatch6-r181)")).toThrow();
  expect(() => requireFill("url(#hatch6-s150-r30)")).toThrow();
});

test("ensure recolors a copy of the base pattern once", () => {
  Hatches.ensure("url(#hatch6-c0392b)");
  Hatches.ensure("url(#hatch6-c0392b)");
  const patterns = document.querySelectorAll("#hatch6-c0392b");
  expect(patterns).toHaveLength(1);
  expect(patterns[0].querySelector<SVGElement>("circle")!.style.fill).toBe("rgb(192, 57, 43)");
  expect(patterns[0].querySelector<SVGElement>("line")!.style.stroke).toBe("rgb(192, 57, 43)");
  expect(document.querySelector<SVGElement>("#hatch6 line")!.style.stroke).toBe("black");
});

test("rotation turns the base pattern's own transform, scale applies last", () => {
  Hatches.ensure("url(#hatch6-r30-s150)");
  expect(document.querySelector("#hatch6-r30-s150")!.getAttribute("patternTransform")).toBe(
    "rotate(30) rotate(45 0 0) scale(1.5)"
  );
});

test("a background is a tile-sized rect under the ink", () => {
  document.querySelector("#hatch6")!.setAttribute("width", "5");
  document.querySelector("#hatch6")!.setAttribute("height", "5");
  Hatches.ensure("url(#hatch6-c0392b-f2e6d0)");
  const rect = document.querySelector("#hatch6-c0392b-f2e6d0")!.firstElementChild!;
  expect([rect.tagName, rect.getAttribute("width"), rect.getAttribute("height")]).toEqual(["rect", "5", "5"]);
  expect(rect.getAttribute("fill")).toBe("#f2e6d0");
});

test("sync keeps the derived hatchings the map data uses and removes the rest", () => {
  options.map.biomes.list = [{ color: "url(#hatch6-00ff00)" }] as typeof options.map.biomes.list;
  globalThis.pack = {
    states: [{ color: "#00ff00" }, { color: "url(#hatch6)" }],
    provinces: [0, { color: "url(#hatch6-00ff00-s150)" }],
    legends: [{ name: "States", items: [[1, "url(#hatch6-0000ff)", "One"]] }],
    ...Object.fromEntries(["cultures", "religions", "zones", "markets"].map(key => [key, []]))
  } as unknown as typeof globalThis.pack;
  Hatches.ensure("url(#hatch6-c0392b)"); // tried in the picker, then dropped
  Hatches.sync();
  const ids = Array.from(document.querySelectorAll("pattern"), ({ id }) => id);
  expect(ids).toEqual(["hatch6", "hatch6-00ff00", "hatch6-00ff00-s150", "hatch6-0000ff"]);
});

test("bases skip the recolored copies", () => {
  Hatches.ensure("url(#hatch6-c0392b)");
  expect(Hatches.bases().map(({ id }) => id)).toEqual(["hatch6"]);
});
