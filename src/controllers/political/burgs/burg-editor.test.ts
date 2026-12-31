// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/renderers/layers/layers", async () => ({
  Layers: { ...(await import("@/renderers/layers/layers.testing")).layerLookup, show: vi.fn() }
}));
vi.mock("@/ui/map/viewbox-events", () => ({ applyDefaultViewboxEvents: vi.fn() }));
vi.mock("@/controllers", () => ({ Controllers: {} }));
vi.mock("@/renderers/layers/emblems/map-emblems", () => ({ MapEmblems: { redraw: vi.fn() } }));
vi.mock("@/renderers/emblems/renderer", () => ({ EmblemRenderer: { trigger: vi.fn() } }));
vi.mock("@/ui/dialog/dialog-helpers", async importActual => {
  const { noteButton, nameEditButton } = await importActual<typeof import("@/ui/dialog/dialog-helpers")>();
  return { noteButton, nameEditButton };
});

import { Production } from "@/model/economy/production-generator";
import { Options } from "@/model/options/options-model";
import { Climate } from "@/model/physical/climate/climate";
import { Koppen } from "@/model/physical/climate/koppen";
import { BurgPreview, PREVIEW_GENERATORS, type Preview } from "@/model/political/burg-preview/burg-preview";
import { Burgs } from "@/model/political/burgs-generator";
import { Dialog } from "@/ui/dialog/dialog";
import { BurgEditor } from "./burg-editor";
import { BurgGroupEditor } from "./burg-group-editor";

const show = (generator: string, link: string): Preview => ({
  link,
  frame: link,
  generator: PREVIEW_GENERATORS[generator]
});
const watabou = show("watabou-city", "https://watabou.github.io/city-generator/?seed=1&size=55&preview=1");
const settlemaker = show("settlemaker", "https://settlemaker.com/fmg#i=abc");
const frame = () => document.querySelector<HTMLIFrameElement>("#burgPreviewObject iframe");

afterEach(() => {
  Dialog.close("burgEditor");
  Dialog.close("burgGroupsEditor");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

beforeEach(() => {
  document.body.innerHTML = '<div id="dialogs"></div><svg id="labels"></svg><svg id="burgIcons"></svg>';
  options.app.mode = null;
  vi.stubGlobal("options", { ...options, map: { ...options.map, burgs: { groups: Burgs.getDefaultGroups() } } });
  vi.stubGlobal("grid", { cells: { temp: [20] } });
  vi.stubGlobal("pack", {
    burgs: [
      { i: 0 },
      { i: 1, cell: 0, state: 0, name: "Polmabas", group: "city", population: 10 },
      { i: 2, cell: 0, state: 0, name: "Harbridge", group: "city", population: 111.4 }
    ],
    cells: { province: [0], g: [0], h: [30] },
    states: [{ name: "Neutrals" }],
    cultures: []
  });

  Object.assign(Production, { getBurgProduction: () => ({}) });
  vi.spyOn(Koppen, "getClass").mockReturnValue("Csa");
  vi.spyOn(Climate, "getDay").mockReturnValue({ temp: Float32Array.of(20), prec: Float32Array.of(50) });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

it("does not reparent a loaded preview when opening or closing the dialog", async () => {
  vi.spyOn(BurgPreview, "get").mockResolvedValue(watabou);
  const reparentedPreviews: string[] = [];
  const append = HTMLElement.prototype.append;
  vi.spyOn(HTMLElement.prototype, "append").mockImplementation(function (this: HTMLElement, ...nodes) {
    for (const node of nodes) {
      if (node instanceof HTMLElement && node.id === "burgEditor")
        reparentedPreviews.push(...Array.from(node.querySelectorAll("iframe"), frame => frame.src));
    }
    return append.apply(this, nodes);
  });

  BurgEditor.open(1);
  await vi.waitFor(() => expect(frame()).not.toBeNull());

  expect(reparentedPreviews).toEqual([]);
  expect(Dialog.isOpen("burgEditor")).toBe(true);
  expect(document.querySelector("#burgName")!.textContent).toBe("Polmabas");
  const frames = document.querySelectorAll<HTMLIFrameElement>(".dialog-window #burgPreviewObject iframe");
  expect(frames).toHaveLength(1);
  expect(frames[0].src).toBe(watabou.frame);

  Dialog.close("burgEditor");

  expect(reparentedPreviews).toEqual([]);
  expect(document.getElementById("burgEditor")).toBeNull();
});

it("leaves zooming to a page that zooms by itself and asks it to reset", async () => {
  vi.spyOn(BurgPreview, "get").mockResolvedValue(settlemaker);
  BurgEditor.open(1);
  await vi.waitFor(() => expect(frame()?.style.pointerEvents).toBe("auto"));

  const send = vi.spyOn(frame()!.contentWindow!, "postMessage").mockImplementation(() => {});
  document.querySelector<HTMLElement>("#burgPreviewReset")!.click();
  expect(send).toHaveBeenCalledWith({ type: "settlemaker:reset-camera" }, "https://settlemaker.com");
});

it("ignores the preview of a burg that is no longer shown", async () => {
  const requests: ((preview: Preview) => void)[] = [];
  vi.spyOn(BurgPreview, "get").mockImplementation(() => new Promise(resolve => requests.push(resolve)));
  BurgEditor.open(1);
  BurgEditor.open(2);
  requests[1](watabou);
  requests[0](settlemaker);
  await vi.waitFor(() => expect(frame()?.src).toBe(watabou.frame));

  BurgEditor.open(1);
  Dialog.close("burgEditor");
  requests[2](watabou);
  await Promise.resolve();
  expect(frame()).toBeNull();
});

it("changes the Settlemaker style for the map and immediately reloads the preview", async () => {
  const save = vi.spyOn(Options, "save").mockImplementation(() => {});
  const night = show("settlemaker", "https://settlemaker.com/fmg?theme=night#i=abc");
  vi.spyOn(BurgPreview, "get").mockResolvedValueOnce(settlemaker).mockResolvedValue(night);
  BurgGroupEditor.open();
  BurgEditor.open(1);
  await vi.waitFor(() => expect(frame()?.src).toBe(settlemaker.frame));
  const style = document.querySelector<HTMLSelectElement>("#burgPreviewStyle")!;
  expect(style.hidden).toBe(false);
  expect(style.value).toBe("");
  style.value = "night";
  style.dispatchEvent(new Event("change"));
  await vi.waitFor(() => expect(frame()?.src).toBe(night.frame));
  expect(options.map.burgs.settlemakerTheme).toBe("night");
  expect(save).toHaveBeenCalled();
  const groupStyle = document.querySelector<HTMLSelectElement>("#burgGroupsStyle")!;
  expect(groupStyle.value).toBe("night");

  BurgEditor.open(2);
  const nextStyle = document.querySelector<HTMLSelectElement>("#burgPreviewStyle")!;
  expect(nextStyle.value).toBe("night");
  await vi.waitFor(() => expect(frame()?.src).toBe(night.frame));
  groupStyle.value = "";
  document.querySelector<HTMLFormElement>("#burgGroupsForm")!.requestSubmit();
  expect(nextStyle.value).toBe("");
  expect(options.map.burgs.settlemakerTheme).toBeUndefined();
});

it("hides the map style for other generators and custom Settlemaker links", async () => {
  vi.spyOn(BurgPreview, "get").mockResolvedValueOnce(watabou).mockResolvedValue(settlemaker);
  pack.burgs[2].link = settlemaker.link;
  for (const id of [1, 2]) {
    BurgEditor.open(id);
    await vi.waitFor(() => expect(frame()).not.toBeNull());
    expect(document.querySelector<HTMLSelectElement>("#burgPreviewStyle")!.hidden).toBe(true);
  }
});

it("applies a style alone without reassigning burgs and discards cancelled changes", () => {
  vi.spyOn(Options, "save").mockImplementation(() => {});
  const assign = vi.spyOn(Burgs, "defineGroup");
  const style = () => document.querySelector<HTMLSelectElement>("#burgGroupsStyle")!;
  BurgGroupEditor.open();
  style().value = "natural";
  document.querySelector<HTMLFormElement>("#burgGroupsForm")!.requestSubmit();
  expect(options.map.burgs.settlemakerTheme).toBe("natural");
  expect(assign).not.toHaveBeenCalled();
  BurgGroupEditor.open();
  expect(style().value).toBe("natural");
  style().value = "";
  Dialog.close("burgGroupsEditor");
  expect(options.map.burgs.settlemakerTheme).toBe("natural");
});
