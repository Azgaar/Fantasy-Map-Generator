// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/renderers/layers", async () => ({
  Layers: { ...(await import("@/renderers/layers.testing")).layerLookup, show: vi.fn() }
}));
vi.mock("@/ui/map/viewbox-events", () => ({ applyDefaultViewboxEvents: vi.fn() }));
vi.mock("@/controllers", () => ({ Controllers: {} }));
vi.mock("@/renderers/draw-emblems", () => ({ removeEmblem: vi.fn() }));
vi.mock("@/renderers/emblems/renderer", () => ({ EmblemRenderer: { trigger: vi.fn() } }));
vi.mock("@/ui/dialog/dialog-helpers", async importActual => {
  const { noteButton, nameEditButton } = await importActual<typeof import("@/ui/dialog/dialog-helpers")>();
  return { noteButton, nameEditButton };
});

import { Production } from "@/model/economy/production-generator";
import { Climate } from "@/model/physical/climate/climate";
import { Koppen } from "@/model/physical/climate/koppen";
import { BurgPreview } from "@/model/political/burg-preview/burg-preview";
import { Dialog } from "@/ui/dialog/dialog";
import { BurgEditor } from "./burg-editor";

const preview = "https://watabou.github.io/city-generator/?seed=1&size=55&preview=1";

afterEach(() => {
  Dialog.close("burgEditor");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

beforeEach(() => {
  document.body.innerHTML = '<div id="dialogs"></div><svg id="labels"></svg><svg id="burgIcons"></svg>';
  options.app.mode = null;
  vi.stubGlobal("grid", { cells: { temp: [20] } });
  vi.stubGlobal("pack", {
    burgs: [
      null,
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
  vi.spyOn(BurgPreview, "get").mockResolvedValue({ link: preview, preview });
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
  expect(frames[0].src).toBe(preview);

  Dialog.close("burgEditor");

  expect(reparentedPreviews).toEqual([]);
  expect(document.getElementById("burgEditor")).toBeNull();
});

const settlemaker = "https://settlemaker.com/fmg#i=abc";
const frame = () => document.querySelector<HTMLIFrameElement>("#burgPreviewObject iframe");

it("leaves zooming to Settlemaker and asks it to reset", async () => {
  vi.spyOn(BurgPreview, "get").mockResolvedValue({ link: settlemaker, preview: settlemaker });
  BurgEditor.open(1);
  await vi.waitFor(() => expect(frame()?.style.pointerEvents).toBe("auto"));

  const send = vi.spyOn(frame()!.contentWindow!, "postMessage").mockImplementation(() => {});
  document.querySelector<HTMLElement>("#burgPreviewReset")!.click();
  expect(send).toHaveBeenCalledWith({ type: "settlemaker:reset-camera" }, "https://settlemaker.com");
});

it("ignores the preview of a burg that is no longer shown", async () => {
  const requests: ((preview: Awaited<ReturnType<typeof BurgPreview.get>>) => void)[] = [];
  vi.spyOn(BurgPreview, "get").mockImplementation(() => new Promise(resolve => requests.push(resolve)));
  BurgEditor.open(1);
  BurgEditor.open(2);
  requests[1]({ link: preview, preview });
  requests[0]({ link: settlemaker, preview: settlemaker });
  await vi.waitFor(() => expect(frame()?.src).toBe(preview));

  BurgEditor.open(1);
  Dialog.close("burgEditor");
  requests[2]({ link: preview, preview });
  await Promise.resolve();
  expect(frame()).toBeNull();
});
