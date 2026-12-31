// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/renderers/layers/layers", async () => ({
  Layers: { ...(await import("@/renderers/layers/layers.testing")).layerLookup, draw: vi.fn(), setCamera: vi.fn() }
}));
vi.mock("@/renderers/viewport/viewport-renderer", () => ({
  ViewportLayers: { schedule: vi.fn(), renderNow: vi.fn() }
}));

import "@/model/styles/styles";
import { viewport } from "@/renderers/viewport/viewport";
import { ViewportLayers } from "@/renderers/viewport/viewport-renderer";
import { Camera } from "./camera";

beforeEach(() => {
  document.body.innerHTML = /* html */ `
    <div id="map">
      <svg id="viewbox">
        <g id="states"><g data-group="statesHalo"></g></g>
        <g id="burgIcons"></g>
        <g id="markers"></g>
        <g id="labels"></g>
      </svg>
      <div id="mapShield" hidden></div>
    </div>
  `;

  const map = document.getElementById("map")!;
  Object.defineProperties(map, {
    clientWidth: { value: 1000 },
    clientHeight: { value: 600 }
  });

  Object.assign(globalThis, {
    options: {
      app: {
        mode: null,
        performance: {
          shapeRendering: "optimizeSpeed",
          viewportRedraw: "continuous"
        }
      }
    }
  });
  viewport.resize(1000, 600);
  viewport.moveTo(1, 0, 0);

  vi.stubGlobal(
    "requestAnimationFrame",
    vi.fn(() => 1)
  );
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.mocked(ViewportLayers.schedule).mockClear();
  vi.mocked(ViewportLayers.renderNow).mockClear();
  Camera.attach();
});

describe("Camera.zoomTo", () => {
  beforeEach(() => {
    Camera.setScaleExtent(1, 20);
    Camera.setTranslateExtent(0, 0, 1000, 600);
  });

  it("centres a point that has room on every side", () => {
    Camera.zoomTo(500, 300, 4, 0);
    expect(viewport).toMatchObject({ scale: 4, x: -1500, y: -900 });
  });

  it("stops at the map edge instead of centring a point next to it", () => {
    Camera.zoomTo(10, 10, 4, 0);
    expect(viewport).toMatchObject({ scale: 4, x: 0, y: 0 });

    Camera.zoomTo(990, 590, 4, 0);
    expect(viewport).toMatchObject({ scale: 4, x: -3000, y: -1800 });
  });

  it("clamps the requested scale to the extent", () => {
    Camera.setScaleExtent(2, 6);
    Camera.zoomTo(500, 300, 8, 0);
    expect(viewport.scale).toBe(6);
  });
});

describe("a map frame", () => {
  it("leaves no edge of the map under it, at any zoom", () => {
    viewport.inset = 10;
    Camera.setScaleExtent(0.98, 20);
    Camera.setTranslateExtent(0, 0, 1000, 600);

    Camera.reset(0);
    expect(viewport).toMatchObject({ scale: 0.98, x: 10, y: 10 });
    Camera.zoomTo(0, 0, 4, 0);
    expect(viewport).toMatchObject({ scale: 4, x: 10, y: 10 });
    Camera.zoomTo(1000, 600, 4, 0);
    expect(viewport).toMatchObject({ scale: 4, x: 990 - 4000, y: 590 - 2400 });
    viewport.inset = 0;
  });
});

describe("viewport redraw during zoom", () => {
  it("skips the per-frame redraw when set to redraw after the zoom only", () => {
    options.app.performance.viewportRedraw = "settled";
    Camera.setScale(4);

    expect(ViewportLayers.schedule).not.toHaveBeenCalled();
    expect(ViewportLayers.renderNow).toHaveBeenCalledTimes(1);
  });
});

it("narrows the states halo and its blur on zoom, but not in the style", () => {
  const { attrs } = styles.states.groups.statesHalo;
  Object.assign(attrs, { "stroke-width": 8, filter: "blur(3px)" });
  Camera.setScale(4);

  const halo = document.querySelector("[data-group=statesHalo]")!;
  expect(halo.getAttribute("stroke-width")).toBe("4");
  expect(halo.getAttribute("filter")).toBe("blur(1.5px)");
  expect(attrs).toMatchObject({ "stroke-width": 8, filter: "blur(3px)" });
});
