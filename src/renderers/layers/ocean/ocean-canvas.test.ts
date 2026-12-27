// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Layer } from "@/renderers/layers/layer";
import { viewport } from "@/renderers/viewport/viewport";
import { type Box, ViewportLayers } from "@/renderers/viewport/viewport-renderer";
import { OceanCanvas } from "./ocean-canvas";

const load = vi.hoisted(() => vi.fn());
vi.mock("@/renderers/svg-picture", () => ({ loadSvgPicture: load }));
vi.mock("./ocean-vectors", () => ({
  getOceanVectors: ({ hasCoast }: { hasCoast: boolean }) => (hasCoast ? "<path/>" : "<rect/>")
}));

const ocean = new Layer({ id: "ocean", parent: "viewbox", canvas: OceanCanvas });
const context = { clearRect: vi.fn(), drawImage: vi.fn(), fillRect: vi.fn() };
// biome-ignore lint/complexity/useLiteralKeys: private test access
const getRegion = (view: Box, scale: number) => OceanCanvas["getRegion"](view, scale);
const settle = () => vi.advanceTimersByTimeAsync(200);
const zoom = async (scale: number, x = 0, y = 0) => {
  viewport.moveTo(scale, x, y);
  OceanCanvas.paint();
  await settle();
};
const taken = () => load.mock.calls.map(([svg]) => svg.getAttribute("viewBox"));

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = `<svg><defs id="featurePaths"><path id="feature_1" d="M0 0H10V10Z"/></defs></svg>
    <canvas id="oceanCanvas"></canvas>`;
  vi.stubGlobal("styles", { ocean: { groups: { base: { attrs: { fill: "#466eab" } } } } });
  vi.stubGlobal("options", {
    map: { graph: { width: 2000, height: 1000 } },
    app: { performance: { shapeRendering: "optimizeSpeed" } }
  });
  vi.stubGlobal(
    "OffscreenCanvas",
    class {
      constructor(
        readonly width: number,
        readonly height: number
      ) {}
      getContext = () => context;
    }
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
  load.mockReset().mockResolvedValue({});
  OceanCanvas.clear();
  viewport.resize(1000, 500);
  viewport.moveTo(1, 0, 0);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("a picture covers the view with room to drag, within the map and the memory limit", () => {
  expect(getRegion({ x0: 400, y0: 200, x1: 800, y1: 400 }, 2)).toMatchObject({ x0: 144, y0: 0, x1: 1056, y1: 656 });
  const { x0, y0, x1, y1, scale } = getRegion({ x0: 0, y0: 0, x1: 2000, y1: 1000 }, 40)!;
  expect((x1 - x0) * (y1 - y0) * scale ** 2).toBeLessThan(16_100_000);
  expect(getRegion({ x0: 3000, y0: 0, x1: 4000, y1: 100 }, 1)).toBeNull();
});

test("the whole map is always there; a zoom adds a sharp picture, which serves until the map is dragged out of it", async () => {
  OceanCanvas.draw(ocean);
  await settle();
  expect(taken()).toEqual(["0 0 2000 1000"]);

  await zoom(4, -2000, -1000);
  expect(load).toHaveBeenCalledTimes(2);
  await zoom(4, -2100, -1000);
  expect(load).toHaveBeenCalledTimes(2);
  await zoom(4, -4500, -1000);
  expect(load).toHaveBeenCalledTimes(3);
  await zoom(1);
  expect(load).toHaveBeenCalledTimes(3);
});

test("no picture is taken while the map moves", async () => {
  OceanCanvas.draw(ocean);
  await settle();
  for (let scale = 2; scale < 12; scale++) {
    viewport.moveTo(scale, 0, 0);
    ViewportLayers.renderNow();
    OceanCanvas.paint();
    await vi.advanceTimersByTimeAsync(60);
  }
  expect(load).toHaveBeenCalledTimes(1);
  await settle();
  expect(load).toHaveBeenCalledTimes(2);
});

test("a changed coast is drawn anew", async () => {
  OceanCanvas.draw(ocean);
  await settle();
  document.getElementById("feature_1")!.setAttribute("d", "M0 0H20V20Z");
  await settle();
  expect(load).toHaveBeenCalledTimes(2);
});

test("the pictures of one draw are taken once, and a late one does not replace a newer", async () => {
  let finishFirst = () => {};
  load.mockImplementationOnce(() => new Promise(resolve => (finishFirst = () => resolve({}))));
  const shown = vi.fn();
  document.getElementById("oceanCanvas")!.addEventListener("drawn", shown);
  OceanCanvas.draw(ocean);
  OceanCanvas.draw(ocean);
  await settle();
  expect(load).toHaveBeenCalledTimes(1);

  OceanCanvas.draw(ocean);
  await settle();
  finishFirst();
  await settle();
  expect(load).toHaveBeenCalledTimes(2);
  expect(shown).toHaveBeenCalledTimes(1);
});

test("a picture that could not be taken is tried again with the next frame", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  load.mockRejectedValueOnce(new Error("no memory"));
  const shown = vi.fn();
  document.getElementById("oceanCanvas")!.addEventListener("drawn", shown);
  OceanCanvas.draw(ocean);
  await settle();
  expect(load).toHaveBeenCalledTimes(1);
  expect(shown).not.toHaveBeenCalled();

  OceanCanvas.paint();
  await settle();
  expect(load).toHaveBeenCalledTimes(2);
  expect(shown).toHaveBeenCalledTimes(1);
});

test("an erased map leaves a sea without a coast, in the picture and in a copy of the map", async () => {
  OceanCanvas.draw(ocean);
  await settle();
  const copy = document.createElement("div");
  copy.innerHTML = `<g data-layer="ocean"></g>`;
  ViewportLayers.renderTo(copy);
  expect(copy.querySelector("path")).not.toBeNull();

  OceanCanvas.clear();
  await settle();
  ViewportLayers.renderTo(copy);
  expect(copy.querySelector("path")).toBeNull();
  expect(load.mock.lastCall![0].querySelector("rect")).not.toBeNull();
});
