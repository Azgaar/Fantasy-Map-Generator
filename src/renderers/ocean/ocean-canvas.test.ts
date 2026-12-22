// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Layer } from "@/renderers/layer";
import { viewport } from "@/renderers/viewport/viewport";
import { ViewportLayers } from "@/renderers/viewport/viewport-renderer";
import { getRegion, OceanCanvas } from "./ocean-canvas";

const load = vi.hoisted(() => vi.fn());
vi.mock("@/renderers/svg-picture", () => ({ loadSvgPicture: load }));

const ocean = new Layer({ id: "ocean", parent: "viewbox", canvas: OceanCanvas });
const context = { clearRect: vi.fn(), drawImage: vi.fn() };
const settle = () => vi.advanceTimersByTimeAsync(200);
const zoom = async (scale: number, x = 0, y = 0) => {
  viewport.moveTo(scale, x, y);
  ViewportLayers.renderNow();
  await settle();
};
const taken = () => load.mock.calls.map(([svg]) => svg.getAttribute("viewBox"));

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = `<svg><defs id="featurePaths"><path id="feature_1" d="M0 0H10V10Z"/></defs></svg>
    <div id="oceanLayer"><canvas id="oceanCanvas"></canvas><svg><g id="ocean" data-layer="ocean">
      <g id="oceanWaves" data-group="oceanWaves"></g><g id="oceanBands" data-group="oceanBands"><rect/></g></g></svg></div>`;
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

test("a changed coast is drawn anew", async () => {
  OceanCanvas.draw(ocean);
  await settle();
  document.getElementById("feature_1")!.setAttribute("d", "M0 0H20V20Z");
  await settle();
  expect(load).toHaveBeenCalledTimes(2);
});

test("a picture that comes late does not replace a newer one", async () => {
  let finishFirst = (_picture: unknown) => {};
  load.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finishFirst = resolve;
      })
  );
  OceanCanvas.draw(ocean);
  document.querySelector("#oceanBands rect")!.remove(); // the style has no bands any more
  OceanCanvas.draw(ocean);
  await settle();
  finishFirst({});
  await settle();
  context.drawImage.mockClear();
  OceanCanvas.paint();
  expect(context.drawImage).not.toHaveBeenCalled();
});
