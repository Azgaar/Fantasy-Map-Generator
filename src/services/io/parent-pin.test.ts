// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

const layerState = { active: ["provinces", "borders"] };
const layerListeners: Array<() => void> = [];

vi.mock("@/renderers/layers", () => ({
  Layers: {
    get state() {
      return layerState;
    },
    subscribe: (listener: () => void) => {
      layerListeners.push(listener);
      return () => undefined;
    }
  }
}));

import {
  listenForParentApply,
  onParentApply,
  PARENT_APPLY_TYPE,
  PARENT_CATALOG_TYPE,
  PARENT_LAYERS_TYPE,
  PARENT_PIN_TYPE,
  publishCatalog,
  publishLayers,
  publishPin,
  readCatalog
} from "./parent-pin";

afterEach(() => {
  vi.restoreAllMocks();
  options.map.viewOnly = false;
  options.map.inspect = false;
  options.map.pinFromParent = false;
  window.history.replaceState({}, "", "/");
  onParentApply(() => undefined);
});

describe("readCatalog", () => {
  it("lists named places and skips removed or blank names", () => {
    vi.stubGlobal("pack", {
      burgs: [
        { i: 0, name: "" },
        { i: 1, name: "Thornhallow", state: 1, cell: 3 },
        { i: 2, name: "Gone", removed: true }
      ],
      provinces: [{ i: 1, name: "Highvale", fullName: "County of Highvale", state: 1 }],
      states: [{ i: 1, name: "Northreach", fullName: "Kingdom of Northreach" }],
      zones: [{ i: 1, name: "Oldwood", cells: [3] }],
      cells: { province: [0, 0, 0, 1], state: [0, 0, 0, 1] }
    });

    expect(readCatalog()).toEqual({
      burgs: [
        {
          id: 1,
          name: "Thornhallow",
          province: { id: 1, name: "County of Highvale" },
          state: { id: 1, name: "Kingdom of Northreach" },
          zone: { id: 1, name: "Oldwood" },
          zones: [{ id: 1, name: "Oldwood" }]
        }
      ],
      provinces: [
        {
          id: 1,
          name: "County of Highvale",
          state: { id: 1, name: "Kingdom of Northreach" },
          zone: { id: 1, name: "Oldwood" },
          zones: [{ id: 1, name: "Oldwood" }]
        }
      ],
      states: [
        {
          id: 1,
          name: "Kingdom of Northreach",
          zone: { id: 1, name: "Oldwood" },
          zones: [{ id: 1, name: "Oldwood" }]
        }
      ],
      zones: [{ id: 1, name: "Oldwood" }]
    });
  });
});

describe("publishCatalog", () => {
  it("posts the catalog to the parent origin", () => {
    window.history.replaceState({}, "", "/?parentOrigin=https://app.loreandroll.com");
    vi.stubGlobal("pack", {
      burgs: [{ i: 1, name: "Thornhallow" }],
      provinces: [],
      states: [],
      zones: []
    });
    const post = vi.spyOn(window.parent, "postMessage");

    publishCatalog();

    expect(post).toHaveBeenCalledExactlyOnceWith(
      {
        type: PARENT_CATALOG_TYPE,
        burgs: [{ id: 1, name: "Thornhallow" }],
        provinces: [],
        states: [],
        zones: []
      },
      "https://app.loreandroll.com"
    );
  });
});

describe("publishPin", () => {
  it("posts a pin from an editable embedded map", () => {
    window.history.replaceState({}, "", "/?parentOrigin=https://app.loreandroll.com");
    const post = vi.spyOn(window.parent, "postMessage");

    publishPin({ kind: "burg", name: "Thornhallow" }, "everything");

    expect(post).toHaveBeenCalledExactlyOnceWith(
      {
        type: PARENT_PIN_TYPE,
        pin: { kind: "burg", name: "Thornhallow" },
        crop: "everything",
        layers: ["provinces", "borders"]
      },
      "https://app.loreandroll.com"
    );
  });

  it("stays quiet in inspect and view-only", () => {
    window.history.replaceState({}, "", "/?parentOrigin=https://app.loreandroll.com");
    const post = vi.spyOn(window.parent, "postMessage");

    options.map.inspect = true;
    publishPin({ kind: "burg", name: "Thornhallow" });
    options.map.inspect = false;
    options.map.viewOnly = true;
    publishPin({ kind: "burg", name: "Thornhallow" });

    expect(post).not.toHaveBeenCalled();
  });

  it("posts a pin from a reuse inspect map that may manage a pin", () => {
    window.history.replaceState({}, "", "/?parentOrigin=https://app.loreandroll.com");
    const post = vi.spyOn(window.parent, "postMessage");
    options.map.inspect = true;
    options.map.pinFromParent = true;

    publishPin({ kind: "state", name: "Kingdom of Northreach" }, "area");

    expect(post).toHaveBeenCalledExactlyOnceWith(
      {
        type: PARENT_PIN_TYPE,
        pin: { kind: "state", name: "Kingdom of Northreach" },
        crop: "area",
        layers: ["provinces", "borders"]
      },
      "https://app.loreandroll.com"
    );
  });
});

describe("publishLayers", () => {
  it("posts the current layer ids from an embedded map that can pin", () => {
    window.history.replaceState({}, "", "/?parentOrigin=https://app.loreandroll.com");
    const post = vi.spyOn(window.parent, "postMessage");

    publishLayers();

    expect(post).toHaveBeenCalledExactlyOnceWith(
      { type: PARENT_LAYERS_TYPE, layers: ["provinces", "borders"] },
      "https://app.loreandroll.com"
    );
  });

  it("stays quiet in inspect without pin and in view-only", () => {
    window.history.replaceState({}, "", "/?parentOrigin=https://app.loreandroll.com");
    const post = vi.spyOn(window.parent, "postMessage");

    options.map.inspect = true;
    publishLayers();
    options.map.inspect = false;
    options.map.viewOnly = true;
    publishLayers();

    expect(post).not.toHaveBeenCalled();
  });
});

describe("listenForParentApply", () => {
  it("applies a pin from the parent origin and ignores another origin", () => {
    window.history.replaceState({}, "", "/?parentOrigin=https://app.loreandroll.com");
    const applied: unknown[] = [];
    onParentApply(request => applied.push(request));
    listenForParentApply();

    window.dispatchEvent(
      new MessageEvent("message", {
        origin: "https://evil.example",
        source: window.parent,
        data: { type: PARENT_APPLY_TYPE, pin: { kind: "burg", name: "Thornhallow" }, crop: "everything" }
      })
    );
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: "https://app.loreandroll.com",
        source: window.parent,
        data: { type: PARENT_APPLY_TYPE, pin: { kind: "province", name: "Highvale" }, crop: "area" }
      })
    );

    expect(applied).toEqual([{ pin: { kind: "province", name: "Highvale" }, crop: "area" }]);
  });
});
