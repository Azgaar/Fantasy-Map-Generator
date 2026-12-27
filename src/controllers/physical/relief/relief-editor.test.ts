// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Pack } from "@/model/graph/pack-generator";
import type { ReliefIcon, ReliefIconType } from "@/model/physical/relief-generator";
import { Relief } from "@/model/physical/relief-generator";
import { Styles } from "@/model/styles/styles";
import { ReliefIcons } from "@/renderers/layers/icons/relief-icons";
import { dialogButton } from "@/ui/dialog/dialog-testing";
import { ReliefEditor } from "./relief-editor";

vi.mock("@/model/icons", () => ({
  Icons: {
    retry: vi.fn().mockResolvedValue(undefined),
    href: (id: string) => `#${id}`,
    html: (id: string, _paint: unknown, attributes = "") => `<svg${attributes}><use href="#${id}"/></svg>`
  }
}));

// jsdom lays nothing out: the previews keep their frames
Object.assign(SVGElement.prototype, { getBBox: () => ({ x: 0, y: 0, width: 0, height: 0 }) });
const { Controllers } = vi.hoisted(() => ({
  Controllers: { IconPicker: { open: vi.fn() } } as Record<string, Record<string, unknown>>
}));
vi.mock("@/controllers", () => ({ Controllers }));
vi.mock("@/ui/map/viewbox-events", () => ({ applyDefaultViewboxEvents: vi.fn() }));
vi.mock("@/renderers/layers/layers", async () => ({
  Layers: { ...(await import("@/renderers/layers/layers.testing")).layerLookup, show: vi.fn(), draw: vi.fn() }
}));
vi.mock("@/renderers/layers/icons/relief-icons", () => ({ ReliefIcons: { redraw: vi.fn(), getIcon: vi.fn() } }));

/** One fast swipe along y=50: mousedown at x0, a single mousemove to x1, mouseup */
async function swipe(x0: number, x1: number, target = document.getElementById("viewbox")!): Promise<void> {
  const eventView = document.defaultView!;
  const mouseEvent = (type: string, init: MouseEventInit) => {
    const event = new eventView.MouseEvent(type, init);
    Object.defineProperty(event, "view", { value: eventView });
    return event;
  };
  target.dispatchEvent(mouseEvent("mousedown", { bubbles: true, button: 0, clientX: x0, clientY: 50 }));
  eventView.dispatchEvent(mouseEvent("mousemove", { bubbles: true, buttons: 1, clientX: x1, clientY: 50 }));
  eventView.dispatchEvent(mouseEvent("mouseup", { bubbles: true, button: 0, clientX: x1, clientY: 50 }));
  await new Promise(resolve => setTimeout(resolve, 0));
}

/** What the pointer hits where the canvas shows the icon */
function standIn(): SVGUseElement {
  document.getElementById("relief")!.innerHTML = '<use data-id="0"/>';
  return document.querySelector<SVGUseElement>("#relief use")!;
}

async function openBulkMode(button: "reliefBulkAdd" | "reliefBulkRemove"): Promise<ReliefIconType> {
  ReliefEditor.open(document.querySelector("#relief")!);
  await Promise.resolve();
  document.getElementById(button)!.click();
  const icon = document.querySelector<SVGElement>("#reliefIconsDiv svg[data-type]")!;
  icon.classList.add("pressed");
  (document.getElementById("reliefRadiusNumber") as HTMLInputElement).value = "10";
  (document.getElementById("reliefSpacingNumber") as HTMLInputElement).value = "2";
  return icon.dataset.type as ReliefIconType;
}

beforeEach(() => {
  document.body.innerHTML =
    '<div id="dialogs"></div><div id="statusLine"></div><svg id="map"><g id="viewbox"><g id="relief" data-layer="relief"></g></g><g id="controls" data-layer="controls"></g></svg>';
  options.app.mode = null;
  globalThis.styles = Styles.parse(undefined);
  vi.spyOn(Pack, "findCell").mockReturnValue(0);
  document.elementFromPoint = () => document.getElementById("viewbox"); // jsdom has no layout to look in
  globalThis.pack = { cells: { h: new Uint8Array([30]) }, relief: [] } as unknown as typeof pack;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ReliefEditor drag", () => {
  it("moves the icon under the pointer from the moment the editor is open, and nothing else", async () => {
    const icon: ReliefIcon = { type: "mount", x: 1, y: 48, s: 3 };
    pack.relief = [icon];
    vi.mocked(ReliefIcons.getIcon).mockReturnValue(icon);
    const use = standIn();
    ReliefEditor.open(use);

    await swipe(0, 40, use as unknown as HTMLElement);
    expect(icon).toMatchObject({ x: 41, y: 48 });
    await swipe(0, 40);
    expect(icon.x).toBe(41);
  });
});

describe("ReliefEditor bulk brushes", () => {
  it("type-specific removal preserves explicit references to the same artwork", async () => {
    const type = await openBulkMode("reliefBulkRemove");
    const reference = { icon: Relief.symbolId({ type }, styles.relief.options.set), x: 8, y: 48, s: 4 };
    pack.relief = [{ type, x: 8, y: 48, s: 4 }, reference];

    await swipe(0, 40);

    expect(pack.relief).toEqual([reference]);
    document.querySelector("#reliefIconsDiv svg.pressed")!.classList.remove("pressed");
    document.getElementById("reliefIconsSeletionAny")!.classList.add("pressed");
    await swipe(0, 40);
    expect(pack.relief).toEqual([]);
  });

  it("type-specific delete-all preserves explicit references to the same artwork", async () => {
    const type = await openBulkMode("reliefBulkRemove");
    const reference = { icon: Relief.symbolId({ type }, styles.relief.options.set), x: 8, y: 48, s: 4 };
    pack.relief = [{ type, x: 8, y: 48, s: 4 }, reference];
    document.getElementById("reliefRemove")!.click();
    dialogButton("Remove").click();

    expect(pack.relief).toEqual([reference]);
  });

  it("places icons along the whole path of a fast swipe, not only where the pointer events landed", async () => {
    await openBulkMode("reliefBulkAdd");

    await swipe(0, 400);

    const centers = pack.relief.map(icon => icon.x + icon.s / 2);
    expect(centers.length).toBeGreaterThan(20);
    expect(Math.min(...centers)).toBeLessThan(100);
    expect(Math.max(...centers)).toBeGreaterThan(300);
  });

  it("removes icons along the whole path of a fast swipe", async () => {
    const type = await openBulkMode("reliefBulkRemove");
    pack.relief = Array.from({ length: 21 }, (_, i) => ({ type, variant: 1, x: i * 20 - 2, y: 48, s: 4 })); // one every 20px

    await swipe(0, 400);

    expect(pack.relief).toEqual([]);
  });

  it("brushes hit the drawn centre, which the style size scales about, not the stored box", async () => {
    styles.relief.options.size = 4;
    const type = await openBulkMode("reliefBulkRemove");
    pack.relief = Array.from({ length: 21 }, (_, i) => ({ type, variant: 1, x: i * 20 - 5, y: 45, s: 10 })); // centres on y=50

    await swipe(0, 400);

    expect(pack.relief).toEqual([]);
  });

  it("bulk add keeps its spacing from icons drawn at a larger style size", async () => {
    styles.relief.options.size = 4;
    const type = await openBulkMode("reliefBulkAdd");
    // centres every px on y=50, past both ends of the swipe so the brush never samples beside the row
    const row: ReliefIcon[] = Array.from({ length: 441 }, (_, i) => ({ type, x: i - 22, y: 48, s: 4 }));
    pack.relief = [...row];

    await swipe(0, 400);

    const added = pack.relief.filter(icon => !row.includes(icon));
    expect(added.length).toBeGreaterThan(0);
    // the spacing is 2 from the nearest row centre; the row is 1 apart in x and positions are rounded to 0.01
    for (const icon of added) expect(Math.abs(icon.y + icon.s / 2 - 50)).toBeGreaterThan(1.9);
  });
});

describe("ReliefEditor any icon", () => {
  it("restores the full type descriptor when the picker cancels its preview", () => {
    const original: ReliefIcon = { type: "mount", variant: 3, set: "gray", x: 1, y: 2, s: 3 };
    pack.relief = [original];
    vi.mocked(ReliefIcons.getIcon).mockReturnValue(original);
    let pick: (id: string) => void = () => {};
    Object.assign(Controllers, {
      IconPicker: {
        open: vi.fn(({ onPick }) => {
          pick = onPick;
        })
      }
    });
    ReliefEditor.open(standIn());
    document.getElementById("reliefPickIcon")!.click();

    pick("custom-a");
    expect(pack.relief).toEqual([{ icon: "custom-a", x: 1, y: 2, s: 3 }]);
    pick("");

    expect(pack.relief[0]).toBe(original);
  });

  it("draws the selected icon with an icon picked from the library, in its place", async () => {
    const icon: ReliefIcon = { type: "mount", x: 1, y: 2, s: 3 };
    pack.relief = [icon];
    vi.mocked(ReliefIcons.getIcon).mockReturnValue(icon);
    Object.assign(Controllers, {
      IconPicker: { open: vi.fn(({ onPick }) => onPick("custom-a")) }
    });
    ReliefEditor.open(standIn());

    document.getElementById("reliefPickIcon")!.click();

    expect(Controllers.IconPicker.open).toHaveBeenCalledWith(expect.objectContaining({ current: "" }));
    expect(pack.relief).toEqual([{ icon: "custom-a", x: 1, y: 2, s: 3 }]);
  });
});
