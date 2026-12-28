// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/ui/map/camera", () => ({ Camera: { zoomTo: vi.fn() } }));
vi.mock("@/renderers/overlays/fogging", () => ({ fog: vi.fn(), unfog: vi.fn() }));
vi.mock("@/controllers", () => ({ Controllers: { BurgEditor: { open: vi.fn() } } }));
vi.mock("@/renderers/viewport/viewport", () => ({
  viewport: { width: 1400, height: 900, scale: 1, x: 0, y: 0 }
}));
vi.mock("@/utils/path-utils", async () => {
  const actual = await vi.importActual<typeof import("@/utils/path-utils")>("@/utils/path-utils");
  return {
    ...actual,
    getIsolines: vi.fn(() => ({})),
    getVertexPath: vi.fn(() => "")
  };
});

import { Controllers } from "@/controllers";
import { fog, unfog } from "@/renderers/overlays/fogging";
import { Camera } from "@/ui/map/camera";
import { getIsolines } from "@/utils/path-utils";
import { applyPinFocus, reapplyPinFocus } from "./pin-focus";

afterEach(() => {
  applyPinFocus(null);
  vi.clearAllMocks();
  document.body.innerHTML = "";
});

function stubPack(): void {
  vi.stubGlobal("pack", {
    burgs: [{ i: 0 }, { i: 1, name: "Thornhallow", x: 10, y: 20, province: 1, state: 1, cell: 3 }],
    provinces: [{ i: 0 }, { i: 1, name: "Highvale", state: 1, pole: [30, 40], center: 3 }],
    states: [{ i: 0 }, { i: 1, name: "Northreach", fullName: "Kingdom of Northreach", pole: [50, 60], center: 3 }],
    zones: [{ i: 1, name: "Oldwood", cells: [3] }],
    cells: {
      i: [0, 1, 2, 3],
      p: [
        [0, 0],
        [1, 1],
        [2, 2],
        [12, 22]
      ],
      state: [0, 1, 1, 1],
      province: [0, 1, 1, 1]
    }
  });
}

describe("applyPinFocus", () => {
  it("zooms a burg and does not fog", async () => {
    stubPack();
    expect(applyPinFocus({ kind: "burg", name: "Thornhallow" }, "everything")).toBe(true);
    expect(Camera.zoomTo).toHaveBeenCalledWith(10, 20, 8, 1600);
    expect(fog).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(Controllers.BurgEditor.open).toHaveBeenCalledWith(1));
  });

  it("keeps the burg pin view after an embedded resize", async () => {
    stubPack();
    expect(applyPinFocus({ kind: "burg", name: "Thornhallow" }, "everything")).toBe(true);
    await vi.waitFor(() => expect(Controllers.BurgEditor.open).toHaveBeenCalledWith(1));
    vi.mocked(Camera.zoomTo).mockClear();
    vi.mocked(Controllers.BurgEditor.open).mockClear();

    expect(reapplyPinFocus()).toBe(true);
    expect(Camera.zoomTo).toHaveBeenCalledWith(10, 20, 8, 0);
    expect(Controllers.BurgEditor.open).not.toHaveBeenCalled();
  });

  it("zooms a burg crop to the burg and fogs the other states", async () => {
    stubPack();
    document.body.innerHTML = `<svg><path id="state1" d="M0 0"></path></svg>`;
    expect(applyPinFocus({ kind: "burg", name: "Thornhallow" }, "state")).toBe(true);
    expect(Camera.zoomTo).toHaveBeenCalledWith(10, 20, 8, 1600);
    expect(fog).toHaveBeenCalledWith("focusState1", "M0 0");
    await vi.waitFor(() => expect(Controllers.BurgEditor.open).toHaveBeenCalledWith(1));
  });

  it("keeps the burg zoom after a resize when the crop is the containing state", async () => {
    stubPack();
    document.body.innerHTML = `<svg><path id="state1" d="M0 0"></path></svg>`;
    expect(applyPinFocus({ kind: "burg", name: "Thornhallow" }, "state")).toBe(true);
    await vi.waitFor(() => expect(Controllers.BurgEditor.open).toHaveBeenCalledWith(1));
    vi.mocked(Camera.zoomTo).mockClear();
    vi.mocked(Controllers.BurgEditor.open).mockClear();

    expect(reapplyPinFocus()).toBe(true);
    expect(Camera.zoomTo).toHaveBeenCalledWith(10, 20, 8, 0);
    expect(fog).toHaveBeenCalledWith("focusState1", "M0 0");
    expect(Controllers.BurgEditor.open).not.toHaveBeenCalled();
  });

  it("zooms a burg crop to the burg and fogs the other provinces", () => {
    stubPack();
    document.body.innerHTML = `<svg><path id="province1" d="M1 1"></path></svg>`;
    expect(applyPinFocus({ kind: "burg", name: "Thornhallow" }, "province")).toBe(true);
    expect(Camera.zoomTo).toHaveBeenCalledWith(10, 20, 8, 1600);
    expect(fog).toHaveBeenCalledWith("focusProvince1", "M1 1");
  });

  it("fits a state pin and fogs the area", () => {
    stubPack();
    document.body.innerHTML = `<svg><path id="state1" d="M0 0"></path></svg>`;
    expect(applyPinFocus({ kind: "state", name: "Northreach" }, "area", 8)).toBe(true);
    expect(Camera.zoomTo).toHaveBeenCalledWith(6.5, 11.5, 2, 1600);
    expect(fog).toHaveBeenCalled();
  });

  it("finds a state by its full name", () => {
    stubPack();
    document.body.innerHTML = `<svg><path id="state1" d="M0 0"></path></svg>`;
    expect(applyPinFocus({ kind: "state", name: "Kingdom of Northreach" }, "area")).toBe(true);
    expect(Camera.zoomTo).toHaveBeenCalledWith(6.5, 11.5, 2, 1600);
    expect(fog).toHaveBeenCalledWith("focusState1", "M0 0");
  });

  it("unfogs when an area pin crop is everything", () => {
    stubPack();
    expect(applyPinFocus({ kind: "state", name: "Northreach" }, "everything")).toBe(true);
    expect(Camera.zoomTo).toHaveBeenCalledWith(6.5, 11.5, 2, 1600);
    expect(unfog).toHaveBeenCalled();
    expect(fog).not.toHaveBeenCalled();
  });

  it("still fits a state pin when the area path is missing", () => {
    stubPack();
    expect(applyPinFocus({ kind: "state", name: "Northreach" }, "area")).toBe(true);
    expect(Camera.zoomTo).toHaveBeenCalledWith(6.5, 11.5, 2, 1600);
    expect(fog).not.toHaveBeenCalled();
  });

  it("fogs a state pin from the pack isoline when the fill layer is hidden", () => {
    stubPack();
    vi.mocked(getIsolines).mockReturnValue({ 1: { fill: "M1 1" } });
    expect(applyPinFocus({ kind: "state", name: "Northreach" }, "area")).toBe(true);
    expect(fog).toHaveBeenCalledWith("focusState1", "M1 1");
  });

  it("fits a province pin to its state and a state pin to its zone", () => {
    stubPack();
    document.body.innerHTML = `<svg><path id="state1" d="M0 0"></path><path id="zone1" d="M2 2"></path></svg>`;
    expect(applyPinFocus({ kind: "province", name: "Highvale" }, "state")).toBe(true);
    expect(Camera.zoomTo).toHaveBeenCalledWith(6.5, 11.5, 2, 1600);
    expect(fog).toHaveBeenCalledWith("focusState1", "M0 0");

    vi.clearAllMocks();
    expect(applyPinFocus({ kind: "state", name: "Northreach" }, "zone")).toBe(true);
    expect(fog).toHaveBeenCalledWith("focusZone1", "M2 2");
  });

  it("fits a large state below scale 1 so a small map window can show the whole area", () => {
    stubPack();
    vi.stubGlobal("pack", {
      burgs: [{ i: 0 }],
      provinces: [{ i: 0 }],
      states: [{ i: 0 }, { i: 1, name: "Northreach", pole: [1000, 700], center: 1 }],
      zones: [],
      cells: {
        i: [0, 1, 2],
        p: [
          [0, 0],
          [0, 0],
          [2000, 1400]
        ],
        state: [0, 1, 1],
        province: [0, 1, 1]
      }
    });
    expect(applyPinFocus({ kind: "state", name: "Northreach" }, "area")).toBe(true);
    expect(Camera.zoomTo).toHaveBeenCalledTimes(1);
    const [x, y, scale, duration] = vi.mocked(Camera.zoomTo).mock.calls[0];
    expect([x, y, duration]).toEqual([1000, 700, 1600]);
    expect(scale).toBeCloseTo((900 * 0.65) / 1400);
  });
});
