// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/renderers/layers/layers", async () => ({
  Layers: { ...(await import("@/renderers/layers/layers.testing")).layerLookup, show: vi.fn(), draw: vi.fn() }
}));
vi.mock("@/renderers/layers/icons/marker-icons", () => ({ MarkerIcons: { setFilter: vi.fn(), redraw: vi.fn() } }));
vi.mock("@/controllers", () => ({
  Controllers: {
    MarkerCreator: { toggle: vi.fn() },
    MarkersSettings: { open: vi.fn() },
    MarkersEditor: { open: vi.fn() }
  }
}));

import { Markers } from "@/model/story/markers-generator";
import { dialogState } from "@/ui/dialog/state";
import { MarkersOverview } from "./markers-overview";

describe("MarkersOverview", () => {
  beforeEach(() => {
    dialogState.remove("markersOverview", "filters");
    dialogState.remove("markersOverview", "sorting");
    document.body.innerHTML = '<div id="dialogs"></div>';
    options.app.mode = null;
    Object.assign(Markers, {
      getConfig: () => [{ type: "volcano", icon: "🌋" }],
      setPinned: vi.fn(),
      setLocked: vi.fn()
    });
    vi.stubGlobal("pack", {
      markers: [
        { i: 1, type: "volcano", icon: "🌋", name: "Mount Doom", cell: 10, x: 100, y: 200 },
        { i: 2, type: "inn", icon: "🍺", name: "The Prancing Pony", cell: 20, x: 300, y: 400 },
        { i: 3, type: "mines", icon: "⛏️", name: "Moria", cell: 30, x: 500, y: 600 }
      ],
      states: [],
      cultures: [],
      cells: {
        state: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        culture: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
      }
    });
  });

  it("filters markers by name", () => {
    MarkersOverview.open();

    const searchInput = document.getElementById("markersSearch") as HTMLInputElement;
    searchInput.value = "prancing";
    searchInput.dispatchEvent(new Event("input"));

    const rows = document.querySelectorAll("#markersBody .states");
    expect(rows).toHaveLength(1);
    expect(rows[0].querySelector('[data-col="name"]')?.textContent).toBe("The Prancing Pony");
  });

  it("filters markers by type", () => {
    MarkersOverview.open();

    const searchInput = document.getElementById("markersSearch") as HTMLInputElement;
    searchInput.value = "volcano";
    searchInput.dispatchEvent(new Event("input"));

    const rows = document.querySelectorAll("#markersBody .states");
    expect(rows).toHaveLength(1);
    expect(rows[0].querySelector('[data-col="name"]')?.textContent).toBe("Mount Doom");
  });

  it("sorts markers by name when header is clicked", () => {
    MarkersOverview.open();

    const nameHeader = document.querySelector('#markersOverviewHeader [data-col="name"]') as HTMLElement;
    nameHeader.click();

    const names = Array.from(document.querySelectorAll("#markersBody .states")).map(
      row => row.querySelector('[data-col="name"]')?.textContent
    );
    expect(names).toEqual(["Moria", "Mount Doom", "The Prancing Pony"]);
  });
});
