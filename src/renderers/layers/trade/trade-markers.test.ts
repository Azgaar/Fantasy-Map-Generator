// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  frames: [] as (() => void)[],
  now: 0,
  getTrip: vi.fn()
}));

vi.mock("./trade-animation", () => ({ TradeAnimation: { reset: vi.fn(), getTrip: mocks.getTrip } }));
vi.mock("@/renderers/canvas/svg-pictures", () => ({
  SvgPictures: class {
    request() {}
    get() {}
    clear() {}
  }
}));

import { Layer } from "@/renderers/layers/layer";
import { TradeMarkers } from "./trade-markers";

const layer = new Layer({ id: "trade", parent: "viewbox", canvas: TradeMarkers });
const deals = [[1], [2], [3]] as never[];
const way = (type: "land" | "water") => ({
  type,
  points: [
    [0, 0],
    [100, 0]
  ]
});
const step = (ms: number) => {
  mocks.now += ms;
  for (const frame of mocks.frames.splice(0)) frame();
};
/** let `ms` pass in frames of a tenth of a second */
const wait = (ms: number) => {
  for (let passed = 0; passed < ms; passed += 100) step(100);
};
const getStanding = () => layer.getEl().querySelector<SVGElement>(".tradeMarker");

beforeEach(async () => {
  document.body.innerHTML = '<svg><g id="trade-marker-water"></g><g id="trade-marker-land"></g></svg>';
  document.body.append(layer.mount());
  mocks.now = 5000;
  mocks.frames = [];
  vi.stubGlobal("requestAnimationFrame", (run: () => void) => mocks.frames.push(run));
  vi.stubGlobal("cancelAnimationFrame", () => (mocks.frames = []));
  vi.spyOn(performance, "now").mockImplementation(() => mocks.now);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    new Proxy({}, { get: () => () => {}, set: () => true }) as never
  );
  Object.assign(SVGElement.prototype, {
    getTotalLength: () => 100,
    getPointAtLength: (x: number) => ({ x, y: 0 })
  });
  globalThis.styles = { trade: { attrs: {} } } as never;
  Object.assign(options.app.trade.animation, {
    concurrent: 1,
    duration: 10, // a second by water
    landDurationModifier: 2,
    segmentChangePause: 500,
    markerSize: 4
  });
  mocks.getTrip.mockReset();
  mocks.getTrip.mockReturnValueOnce({ deal: deals[0], segments: [way("water"), way("land")] });
  mocks.getTrip.mockReturnValueOnce({ deal: deals[1], segments: [way("water")] });
  mocks.getTrip.mockReturnValue(null);
  await TradeMarkers.draw(layer);
  step(0);
});

afterEach(() => {
  TradeMarkers.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("a marker is found where it is now, and its element follows it", () => {
  wait(500);
  expect(TradeMarkers.standIn([0, 0])).toBe(false);
  expect(TradeMarkers.standIn([50, 0])).toBe(true);
  expect(TradeMarkers.getDeal(getStanding()!.id)).toBe(deals[0]);
  wait(200);
  expect(getStanding()!.getAttribute("transform")).toContain("translate(70, 0)");
});

test("a marker pauses out of sight after each segment, and another follows the last", () => {
  wait(1200);
  expect(TradeMarkers.standIn([100, 0])).toBe(false);
  wait(300 + 1000);
  TradeMarkers.standIn([50, 0]); // half way over land, twice as slow
  expect(getStanding()!.innerHTML).toContain("trade-marker-land");
  wait(1000 + 500 + 300);
  TradeMarkers.standIn([30, 0]);
  expect(TradeMarkers.getDeal(getStanding()!.id)).toBe(deals[1]);
});

test("nothing runs once the layer is off or out of deals", () => {
  wait(1500 + 2500 + 1500);
  expect(mocks.frames).toHaveLength(0);
});

test("a hidden tab does not finish the trips", () => {
  wait(500);
  step(60_000);
  expect(TradeMarkers.standIn([50, 0])).toBe(true);
});
