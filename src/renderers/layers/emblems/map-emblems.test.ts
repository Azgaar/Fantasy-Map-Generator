// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Province } from "@/model/political/provinces-generator";
import { Layer } from "@/renderers/layers/layer";
import { viewport } from "@/renderers/viewport/viewport";
import { ViewportLayers } from "@/renderers/viewport/viewport-renderer";

const mocks = vi.hoisted(() => ({
  frames: [] as (() => void)[],
  request: vi.fn(),
  renderer: { remove: vi.fn(), trigger: vi.fn(async () => {}), subscribe: vi.fn() }
}));
vi.mock("@/renderers/emblems/renderer", () => ({ EmblemRenderer: mocks.renderer }));
vi.mock("@/renderers/canvas/svg-pictures", () => ({
  SvgPictures: class {
    request = mocks.request;
    get = () => null;
    trim = vi.fn();
    clear = vi.fn();
  }
}));

import "@/model/styles/styles";
import { MapEmblems } from "./map-emblems";

const subscribed = mocks.renderer.subscribe.mock.calls[0];

const layer = new Layer({ id: "emblems", parent: "viewbox", canvas: MapEmblems });
const nextFrame = () => {
  for (const callback of mocks.frames.splice(0)) callback();
};
const draw = () => {
  MapEmblems.draw(layer);
  nextFrame(); // the places
  nextFrame(); // the picture
};
const redraw = () => {
  MapEmblems.redraw();
  nextFrame();
};
const lookAt = (scale: number, x: number, y: number) => {
  viewport.moveTo(scale, -x * scale, -y * scale);
  ViewportLayers.renderNow();
  nextFrame();
};
/** the emblems in view, as an export writes them */
const shown = () => {
  const copy = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  copy.innerHTML = '<g data-layer="emblems"></g>';
  ViewportLayers.renderTo(copy, ViewportLayers.getVisibleBounds());
  return Array.from(copy.querySelectorAll("use"), ({ id }) => id);
};
const arms = () => ({ shield: "heater", t1: "gules" });
const province = () => ({ i: 1, center: 1, coa: arms() }) as unknown as Province;

beforeEach(() => {
  document.body.innerHTML = '<svg><g id="coas"></g></svg>';
  document.body.append(layer.mount());
  HTMLCanvasElement.prototype.getContext = (() => ({
    clearRect: vi.fn(),
    setTransform: vi.fn(),
    resetTransform: vi.fn()
  })) as never;
  Object.assign(globalThis, {
    requestAnimationFrame: (callback: () => void) => mocks.frames.push(callback),
    cancelAnimationFrame: (id: number) => id && mocks.frames.splice(id - 1, 1, () => {}),
    pack: {
      cells: {
        p: [
          [0, 0],
          [50, 50],
          [500, 50]
        ]
      },
      burgs: [{ i: 0 }],
      provinces: [{ i: 0 }],
      states: [{ i: 0 }, { i: 1, center: 1, coa: arms() }, { i: 2, center: 2, coa: arms() }]
    },
    options: { app: { emblems: { showAll: false } }, map: { graph: { width: 1000, height: 500 } } }
  });
  viewport.resize(200, 200);
  MapEmblems.clear();
  vi.clearAllMocks();
  lookAt(2, 0, 0);
});

describe("emblems layer", () => {
  it("asks for pictures of the emblems in view only", () => {
    draw();
    expect(mocks.request.mock.calls.map(([shield]) => shield)).toEqual(["stateCOA1"]);
    expect(shown()).toEqual(["stateEmblem1"]);

    lookAt(2, 450, 0);
    expect(mocks.request).toHaveBeenLastCalledWith("stateCOA2", expect.anything());
  });

  it("places the emblems as they are by the time it draws, and none once it is off", () => {
    MapEmblems.draw(layer);
    pack.provinces.push(province());
    nextFrame();
    expect(shown()).toEqual(["provinceEmblem1", "stateEmblem1"]);

    MapEmblems.draw(layer);
    MapEmblems.clear();
    nextFrame();
    MapEmblems.standIn([50, 50]);
    expect(layer.getEl().childElementCount).toBe(0);
  });

  it("shows the types too small or too large for the screen only on request, those of no size never", () => {
    draw();
    lookAt(0.1, 0, 0);
    expect(shown()).toEqual([]);
    options.app.emblems.showAll = true;
    expect(shown()).toEqual(["stateEmblem1", "stateEmblem2"]);

    styles.emblems.groups.stateEmblems.options.size = 0;
    draw();
    styles.emblems.groups.stateEmblems.options.size = 1;
    expect(shown()).toEqual([]);
  });

  it("follows edits of the data, and keeps the places of the rest", () => {
    draw();
    const place = MapEmblems.getPlace("state", 2);
    pack.states[1].coa.size = 0;
    pack.provinces.push(province());
    redraw();
    expect(shown()).toEqual(["provinceEmblem1"]);

    pack.states[1].coa.size = 1;
    pack.provinces[1].removed = true;
    redraw();
    expect(shown()).toEqual(["stateEmblem1"]);
    expect(MapEmblems.getPlace("state", 2)).toEqual(place);
  });

  it("follows a pole that moved, unless the emblem was placed by hand", () => {
    draw();
    pack.states[1].pole = [75, 75];
    redraw();
    expect(MapEmblems.getPlace("state", 1)).toEqual([75, 75]);

    Object.assign(pack.states[1].coa, { x: 20, y: 30 });
    redraw();
    pack.states[1].pole = [60, 60];
    draw();
    expect(MapEmblems.getPlace("state", 1)).toEqual([20, 30]);
  });

  it("keeps a dragged emblem where it is held while the map moves", () => {
    draw();
    MapEmblems.move("state", 1, [60, 40]);
    lookAt(2, 10, 0);
    expect(MapEmblems.getPlace("state", 1)).toEqual([60, 40]);
  });

  it("puts a raised emblem over the others and under the pointer", () => {
    pack.provinces.push(province());
    Object.assign(pack.provinces[1].coa!, { x: 50, y: 50 });
    Object.assign(pack.states[1].coa, { x: 50, y: 50 });
    options.app.emblems.showAll = true;
    draw();
    MapEmblems.standIn([50, 50]);
    MapEmblems.raise("province", 1);
    const standing = Array.from(layer.getEl().querySelectorAll("use"), ({ id }) => id);
    expect(standing).toEqual(["stateEmblem1", "provinceEmblem1"]);
  });

  it("shows a shield drawn anew elsewhere, and never brings the old one back", () => {
    draw();
    const drawings = mocks.renderer.trigger.mock.calls.length;
    mocks.request.mockClear();
    subscribed[0]();
    nextFrame();
    expect(mocks.request.mock.calls.map(([shield]) => shield)).toEqual(["stateCOA1"]);
    expect(mocks.renderer.trigger).toHaveBeenCalledTimes(drawings);
  });

  it("frees the shields panning left behind, not those on the map or in a dialog", () => {
    draw();
    const coas = document.getElementById("coas")!;
    for (let i = 0; i < 250; i++) coas.insertAdjacentHTML("beforeend", `<g id="burgCOA${i}"></g>`);
    coas.insertAdjacentHTML("beforeend", '<g id="stateCOA1"></g><g id="stateCOA2"></g>');
    document.body.insertAdjacentHTML("beforeend", '<svg><use href="#stateCOA2"></use></svg>');
    ViewportLayers.renderNow();
    expect(mocks.renderer.remove).toHaveBeenCalledTimes(250);
    expect(mocks.renderer.remove).not.toHaveBeenCalledWith("stateCOA1");
    expect(mocks.renderer.remove).not.toHaveBeenCalledWith("stateCOA2");
  });

  it("gives a copy of the map its shields, and drops those only it needed", async () => {
    mocks.renderer.trigger.mockImplementation(async (...args: unknown[]) => {
      if (!document.getElementById(String(args[0])))
        document.getElementById("coas")!.insertAdjacentHTML("beforeend", `<g id="${args[0]}"></g>`);
    });
    draw();
    const copy = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    copy.innerHTML = '<defs></defs><g data-layer="emblems"></g>';
    options.app.emblems.showAll = true;
    ViewportLayers.renderTo(copy);
    await MapEmblems.copyDrawings(copy, copy.querySelector("defs")!);
    expect(Array.from(copy.querySelector("defs")!.children, ({ id }) => id)).toEqual(["stateCOA1", "stateCOA2"]);
    expect(mocks.renderer.remove.mock.calls).toEqual([["stateCOA2"]]);
  });
});
