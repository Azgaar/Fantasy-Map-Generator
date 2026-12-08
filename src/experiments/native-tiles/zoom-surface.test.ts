// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cloneMapSvg } from "@/renderers/map-snapshot";
import { createZoomSurface } from "./zoom-surface";

const hooks = vi.hoisted(() => ({ settled: () => {}, layers: () => {} }));
vi.mock("@/renderers/layers", () => ({
  Layers: {
    subscribe: (fn: () => void) => {
      hooks.layers = fn;
      return () => {
        hooks.layers = () => {};
      };
    }
  }
}));
vi.mock("@/ui/map/zoom", () => ({
  onViewportSettled: (fn: () => void) => {
    hooks.settled = fn;
    return () => {
      hooks.settled = () => {};
    };
  }
}));
vi.mock("@/renderers/viewport/viewport", () => ({ viewport: { width: 1200, height: 800 } }));

let host: ReturnType<typeof createZoomSurface>;
let map: SVGSVGElement;
let terrain: SVGGElement;
let slot: SVGForeignObjectElement;
let canvas: HTMLCanvasElement;
beforeEach(() => {
  document.body.innerHTML =
    '<svg id="map"><g id="viewbox" transform="scale(4)"><g id="land"/><g id="relief"><foreignObject><canvas style="opacity:1"></canvas></foreignObject></g><g id="labels"><text>Town</text></g><g id="routes"/></g><g id="scaleBar"/></svg>';
  globalThis.styles = { relief: { attrs: { opacity: 0.5 } } } as typeof styles;
  map = document.querySelector("#map")!;
  terrain = document.querySelector("#relief")!;
  slot = terrain.querySelector("foreignObject")!;
  canvas = slot.querySelector("canvas")!;
  host = createZoomSurface(terrain);
});
afterEach(() => host.stop());

function wheel() {
  map.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
  host.present(canvas, slot);
}

test("only wheel zoom uses the temporary surface; settling restores nodes and opacity", () => {
  const labels = document.querySelector("#labels");
  host.present(canvas, slot);
  expect(host.active).toBe(false);
  wheel();
  expect(host.active).toBe(true);
  expect(canvas.style.opacity).toBe("0.5");
  expect(document.querySelectorAll("#viewbox")).toHaveLength(1);
  expect(document.querySelector("[data-native-zoom] #labels")).toBe(labels);
  hooks.settled();
  expect(host.active).toBe(false);
  expect(canvas.parentNode).toBe(slot);
  expect(canvas.style.opacity).toBe("1");
  expect(document.querySelector("#viewbox")?.children[2]).toBe(labels);
  expect(document.querySelector("#scaleBar")?.parentNode).toBe(map);
});

test("saving or exporting during zoom clones the complete restored SVG", () => {
  wheel();
  const clone = cloneMapSvg();
  expect(clone.querySelector("#labels text")?.textContent).toBe("Town");
  expect(clone.querySelector("#scaleBar")?.parentNode).toBe(clone);
  expect(clone.querySelectorAll("canvas")).toHaveLength(1);
  expect(document.querySelector("[data-native-zoom]")).toBeNull();
  host.present(canvas, slot);
  expect(host.active).toBe(false);
});

test("pointer input restores the real targets and blocks re-entry until gesture end", () => {
  wheel();
  document.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  wheel();
  expect(host.active).toBe(false);
  expect(document.querySelector("#labels")?.parentElement?.id).toBe("viewbox");
  hooks.settled();
  wheel();
  expect(host.active).toBe(true);
});

test("registry reordering during zoom is preserved", () => {
  wheel();
  const viewbox = document.querySelector("#viewbox")!;
  viewbox.append(document.querySelector("#routes")!, document.querySelector("#labels")!);
  hooks.layers();
  expect([...viewbox.children].map(node => node.id)).toEqual(["land", "relief", "routes", "labels"]);
  expect(document.querySelector("[data-native-zoom]")).toBeNull();
});

test("stop restores the scene, removes subscriptions, and does not revive a destroyed canvas", () => {
  wheel();
  canvas.remove();
  host.stop();
  map.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
  expect(canvas.isConnected).toBe(false);
  expect(document.querySelector("#labels")?.parentElement?.id).toBe("viewbox");
  expect(document.querySelector("[data-native-zoom]")).toBeNull();
});

test("another native layer keeps its existing presentation", () => {
  document
    .querySelector("#viewbox")!
    .append(Object.assign(document.createElement("div"), { innerHTML: "<i data-native-primitives></i>" }));
  wheel();
  expect(host.active).toBe(false);
});
