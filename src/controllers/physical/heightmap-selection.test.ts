// @vitest-environment jsdom
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { generate } from "@/app/lifecycle";
import { GenerationPipeline } from "@/model/generation-pipeline";
import { Pins } from "@/model/options/pins";
import { drawHeights } from "@/renderers/layers/heightmap/draw-heightmap";
import "@/model/graph/grid-generator";
import "@/model/physical/heightmap-generator";
import { Grid } from "@/model/graph/grid-generator";
import { Options } from "@/model/options/options-model";
import { HeightmapGenerator } from "@/model/physical/heightmap-generator";
import { dialogButton } from "@/ui/dialog/dialog-testing";

const { regenerate } = vi.hoisted(() => ({ regenerate: vi.fn() }));
vi.mock("@/ui/app-commands", () => ({ App: { syncOptionInputs: vi.fn(), regeneratePrompt: regenerate } }));
vi.mock("@/ui/dialog/dialog", async importOriginal => {
  const { Dialog } = await importOriginal<typeof import("@/ui/dialog/dialog")>();
  return { Dialog: Object.assign(Dialog, { confirm: vi.fn() }) };
});
vi.mock("@/app/chrome/tabs/options-tab", () => ({ syncOptionInputs: vi.fn() }));
vi.mock("@/app/shell", () => ({ initShell: vi.fn(), warnIfServerless: vi.fn() }));
vi.mock("@/ui/map/camera", () => ({ Camera: { settle: vi.fn(), reset: vi.fn() } }));
vi.mock("@/services/url-params", () => ({ checkLoadParameters: vi.fn() }));
vi.mock("@/services", () => ({ Services: {} }));
vi.mock("@/data/heightmap-templates", () => ({
  heightmapTemplates: { test: { name: "Test", probability: 1, template: "Hill 1 40 75-75 75-75" } }
}));
vi.mock("@/data/precreated-heightmaps", () => ({ precreatedHeightmaps: {} }));
vi.mock("@/renderers/layers/heightmap/draw-heightmap", () => ({
  drawHeightmap: vi.fn(),
  drawHeights: vi.fn(() => "data:image/png;base64,")
}));

let selection: typeof import("./heightmap-selection");

beforeAll(async () => {
  document.body.innerHTML = '<div id="dialogs"></div>';
  localStorage.clear();
  options = Options.getDefaultOptions();
  options.map.graph = { width: 800, height: 600, points: 1000, sampling: "square", jitter: 0.9 };
  options.generation.graph = { width: 800, height: 600, density: 1, sampling: "square", jitter: 0.9 };
  globalThis.grid = Grid.generate("old");
  vi.spyOn(GenerationPipeline, "run").mockImplementation(async ({ graph }) => {
    Grid.prepare(graph);
    await HeightmapGenerator.generate();
  });
  selection = await import("./heightmap-selection");
});

afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllTimers();
});

it.each([
  { width: 1600, height: 900, density: 1, points: 1000, sampling: "square", jitter: 0.9 },
  { width: 800, height: 600, density: 2, points: 2000, sampling: "square", jitter: 0.9 },
  { width: 800, height: 600, density: 1, points: 1000, sampling: "hexPointy", jitter: 0 }
] as const)("builds the selected preview for $width × $height, $points points on $sampling", async requested => {
  const { width, height, density, points, sampling, jitter } = requested;
  options.map.graph = { width: 800, height: 600, points: 1000, sampling: "square", jitter: 0.9 };
  globalThis.grid = Grid.generate("old");
  const original = structuredClone(options.map);
  options.generation.graph = { width, height, density, sampling, jitter };
  options.generation.template = "test";
  Pins.clear("points");
  selection.HeightmapSelection.open();
  expect(options.map).toEqual(original);

  const previewHeights = Array.from(vi.mocked(drawHeights).mock.calls.at(-1)![0].heights);
  dialogButton("New Map", "heightmapSelection").click();
  const config = regenerate.mock.calls.at(-1)![0];
  expect(config).toMatchObject({ width: requested.width, height: requested.height, points: requested.points });

  await generate(config);
  expect(options.map.graph).toEqual({ width, height, points, sampling, jitter });
  expect(grid.sampling).toBe(sampling);
  expect(grid.spacing).toBe(Math.round(Math.sqrt((requested.width * requested.height) / requested.points) * 100) / 100);
  expect(grid.points.some(([x]) => x > requested.width * 0.9)).toBe(true);
  const generated = grid.cells.h;
  expect(Array.from(generated)).toEqual(previewHeights);
  expect(Math.max(...generated)).toBeGreaterThan(0);
});

it("generates the Tectonics map it previewed, and a changed setting is kept for it", async () => {
  options.generation.graph = { width: 800, height: 600, density: 2, sampling: "square", jitter: 0.9 };
  options.generation.tectonics = null;
  selection.HeightmapSelection.open();
  expect(document.getElementById("tectonicsHeights")!.hasAttribute("src")).toBe(true);
  vi.useFakeTimers();
  const land = document.querySelector<HTMLInputElement>('[data-setting="land"]')!;
  land.value = "20";
  land.dispatchEvent(new Event("input", { bubbles: true }));
  vi.runAllTimers();
  vi.useRealTimers();

  const previewHeights = Array.from(vi.mocked(drawHeights).mock.calls.at(-1)![0].heights);
  dialogButton("New Map", "heightmapSelection").click();
  expect(options.generation.template).toBe("tectonics");
  expect(options.generation.tectonics).toMatchObject({ land: 0.2 });

  await generate(regenerate.mock.calls.at(-1)![0]);
  expect(Array.from(grid.cells.h)).toEqual(previewHeights);
});

it("generates the world of a dragged plate", async () => {
  options.generation.graph = { width: 800, height: 600, density: 2, sampling: "square", jitter: 0.9 };
  options.generation.tectonics = null;
  selection.HeightmapSelection.open();
  const heights = () => Array.from(vi.mocked(drawHeights).mock.calls.at(-1)![0].heights);
  document.querySelector<HTMLElement>(".tectonics .regeneratePreview")!.click();
  const rolled = heights();

  const canvas = document.getElementById("tectonicsPlates") as HTMLCanvasElement;
  Object.defineProperties(canvas, { clientWidth: { value: 400 }, clientHeight: { value: 300 } });
  canvas.setPointerCapture = () => {};
  const point = (type: string, x: number, y: number) =>
    canvas.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true }));

  point("pointerdown", 200, 150);
  point("pointerup", 200, 150);
  expect(document.querySelector<HTMLInputElement>("#tectonicsRandom")!.checked).toBe(true); // a click moves nothing

  point("pointerdown", 200, 150);
  point("pointermove", 260, 190);
  point("pointerup", 260, 190);
  const dragged = heights();
  expect(dragged).not.toEqual(rolled);

  dialogButton("New Map", "heightmapSelection").click();
  await generate(regenerate.mock.calls.at(-1)![0]);
  expect(Array.from(grid.cells.h)).toEqual(dragged);
});
