// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/renderers/layers", async () => ({
  Layers: { ...(await import("@/renderers/layers.testing")).layerLookup, draw: vi.fn() }
}));
vi.mock("@/renderers/viewport/viewport-renderer", () => ({
  ViewportLayers: { schedule: vi.fn(), renderNow: vi.fn() }
}));

import "@/model/styles/styles";
import { setViewportSize, setViewportTransform, viewport } from "@/renderers/viewport/viewport";
import { ViewportLayers } from "@/renderers/viewport/viewport-renderer";
import { applyZoomBehavior, setMapZoom, setTranslateExtent, setZoomExtent, zoomTo } from "./zoom";

beforeEach(() => {
  document.body.innerHTML = /* html */ `
    <svg id="map">
      <g id="viewbox"></g>
      <g id="burgIcons"></g>
      <g id="markers"></g>
      <g id="labels"></g>
      <g id="emblems" style="display: none"></g>
      <g id="statesHalo"></g>
    </svg>
  `;

  const map = document.getElementById("map")!;
  Object.defineProperties(map, {
    width: { value: { baseVal: { value: 1000 } } },
    height: { value: { baseVal: { value: 600 } } }
  });

  Object.assign(globalThis, {
    options: {
      app: {
        mode: null,
        performance: {
          shapeRendering: "optimizeSpeed",
          stateHalos: false,
          viewportRedraw: "continuous"
        }
      }
    }
  });
  setViewportSize(1000, 600);
  setViewportTransform(1, 0, 0);

  vi.stubGlobal(
    "requestAnimationFrame",
    vi.fn(() => 1)
  );
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.mocked(ViewportLayers.schedule).mockClear();
  vi.mocked(ViewportLayers.renderNow).mockClear();
  applyZoomBehavior();
});

describe("zoomTo", () => {
  beforeEach(() => {
    setZoomExtent(1, 20);
    setTranslateExtent(0, 0, 1000, 600);
  });

  it("centres a point that has room on every side", () => {
    zoomTo(500, 300, 4, 0);
    expect(viewport).toMatchObject({ scale: 4, x: -1500, y: -900 });
  });

  it("stops at the map edge instead of centring a point next to it", () => {
    zoomTo(10, 10, 4, 0);
    expect(viewport).toMatchObject({ scale: 4, x: 0, y: 0 });

    zoomTo(990, 590, 4, 0);
    expect(viewport).toMatchObject({ scale: 4, x: -3000, y: -1800 });
  });

  it("clamps the requested scale to the extent", () => {
    setZoomExtent(2, 6);
    zoomTo(500, 300, 8, 0);
    expect(viewport.scale).toBe(6);
  });
});

describe("viewport redraw during zoom", () => {
  it("skips the per-frame redraw when set to redraw after the zoom only", () => {
    options.app.performance.viewportRedraw = "settled";
    setMapZoom(4);

    expect(ViewportLayers.schedule).not.toHaveBeenCalled();
    expect(ViewportLayers.renderNow).toHaveBeenCalledTimes(1);
  });
});
