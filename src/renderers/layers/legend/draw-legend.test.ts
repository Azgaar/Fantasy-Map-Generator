// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import "@/model/styles/styles";
import { Legends } from "@/model/annotations/legends";
import { Options } from "@/model/options/options-model";
import { viewport } from "@/renderers/viewport/viewport";
import type { LegendItem } from "@/types/legend";
import { dragLegendBox, redrawLegend } from "./draw-legend";

beforeEach(() => {
  globalThis.pack = { legends: [] } as unknown as typeof pack;
  document.body.innerHTML = /* html */ `<svg id="map" width="800" height="600">
      <g id="legend" data-layer="legend" font-size="13" data-x="99" data-y="93"></g>
    </svg>
    <input id="styleLegendColItems" value="8" />
    <input id="styleLegendBack" value="#ffffff" />
    <input id="styleLegendOpacity" value="1" />`;

  // jsdom has no layout engine
  (SVGElement.prototype as unknown as { getBBox: () => object }).getBBox = () => ({
    x: 0,
    y: 0,
    width: 60,
    height: 40
  });
  (SVGElement.prototype as unknown as { getComputedTextLength: () => number }).getComputedTextLength = () => 30;
  viewport.resize(800, 600);
  options = Options.getDefaultOptions();
});

// what LegendBoxes does: change the boxes in the map data, then draw the layer
const drawLegend = (name: string, items: LegendItem[]) => {
  Legends.set(name, items);
  redrawLegend();
};
const clearLegend = (name: string) => {
  Legends.remove(name);
  redrawLegend();
};
const hasLegend = (name: string) => Legends.has(name);

const items: LegendItem[] = [
  ["state1", "#ff0000", "Alpha"],
  ["state2", "#00ff00", "Beta"]
];

const zones: LegendItem[] = [["zone1", "#0000ff", "Gamma"]];

const boxOf = (name: string) => document.querySelector(`#legend > g[data-legend="${name}"]`);

describe("drawLegend", () => {
  it("lays the box out from the store font size", () => {
    styles.legend.attrs["font-size"] = "20px";
    drawLegend("States", items);
    const tall = boxOf("States")!.querySelector(".legendBox")!.getAttribute("height");
    styles.legend.attrs["font-size"] = "13px";
    drawLegend("States", items);
    expect(Number(tall)).toBeGreaterThan(Number(boxOf("States")!.querySelector(".legendBox")!.getAttribute("height")));
  });

  it("redraws the box from the store, not from the attrs the drawn box carried", () => {
    drawLegend("States", items);

    const box = boxOf("States")!.querySelector(".legendBox")!;
    box.setAttribute("fill", "#f0e0c0"); // a stale DOM value the store never learned about
    styles.legend.groups.box.attrs.fill = "#abcdef";
    styles.legend.groups.box.attrs["fill-opacity"] = 0.6;
    styles.legend.attrs.fill = "#334455";
    styles.legend.options.columns = 1;

    redrawLegend();

    const redrawn = boxOf("States")!.querySelector(".legendBox")!;
    expect(redrawn.getAttribute("data-columns")).toBe("1");
    expect(redrawn.getAttribute("fill")).toBe("#abcdef");
    expect(redrawn.getAttribute("fill-opacity")).toBe("0.6");
    expect(document.querySelector("#legend")?.getAttribute("fill")).toBe("#334455");
    const labels = boxOf("States")!.querySelector("g[stroke='none']")!;
    expect(labels.getAttribute("fill")).toBeNull();
    expect(boxOf("States")!.querySelector(".legendLabel")?.textContent).toBe("States");
    expect(document.querySelectorAll("#legend text")).toHaveLength(3); // 2 items + the label
    styles.legend.options.columns = 8;
    styles.legend.groups.box.attrs.fill = "#ffffff";
    styles.legend.attrs.fill = "#000000";
  });

  it("dragLegendBox stores the dragged position of the dragged box alone", () => {
    drawLegend("States", items);
    const box = boxOf("States")!;
    box.setAttribute("transform", "translate(100,100)");

    dragLegendBox({
      x: 0,
      y: 0,
      sourceEvent: { target: box.querySelector(".legendBox") },
      on: (_type: string, cb: (e: { x: number; y: number }) => void) => cb({ x: 60, y: 20 })
    } as never);

    // (100+60+60)/800*100 = 27.5 ; (100+20+40)/600*100 = 26.67
    expect(Legends.getPosition("States")).toEqual({ x: 27.5, y: 26.67, dragged: true });
  });
});

describe("several legend boxes", () => {
  it("keeps the boxes side by side, each in its own named group", () => {
    drawLegend("States", items);
    drawLegend("Zones", zones);

    expect(hasLegend("States")).toBe(true);
    expect(hasLegend("Zones")).toBe(true);
    expect(document.querySelectorAll("#legend > g[data-legend]")).toHaveLength(2);
    expect(boxOf("Zones")!.querySelector(".legendLabel")?.textContent).toBe("Zones");
    expect(pack.legends).toEqual([
      { name: "States", items },
      { name: "Zones", items: zones }
    ]);
  });

  it("a box dragged away from the anchor leaves it to the next box", () => {
    Legends.setPosition("States", { x: 10, y: 8, dragged: true });
    drawLegend("States", items);
    drawLegend("Zones", zones);
    expect(Legends.getPosition("Zones")).toEqual({ x: 99, y: 93 });
  });

  it("never auto-places a box partly outside the canvas", () => {
    Legends.setPosition("States", { x: 2, y: 8, dragged: true }); // right edge at 16px, narrower than the 60px box
    drawLegend("States", items);
    drawLegend("Zones", zones);

    const { x, y } = Legends.getPosition("Zones")!;
    expect(800 * (x / 100) - 60).toBeGreaterThanOrEqual(0); // left edge on canvas
    expect(600 * (y / 100) - 40).toBeGreaterThanOrEqual(0); // top edge on canvas
  });

  it("redraws every shown box and leaves the placement alone", () => {
    drawLegend("States", items);
    drawLegend("Zones", zones);
    const placement = structuredClone({ States: Legends.getPosition("States"), Zones: Legends.getPosition("Zones") });

    redrawLegend();

    expect(document.querySelectorAll("#legend > g[data-legend]")).toHaveLength(2);
    expect({ States: Legends.getPosition("States"), Zones: Legends.getPosition("Zones") }).toEqual(placement);
  });

  it("clears one box by name, keeping the others", () => {
    drawLegend("States", items);
    drawLegend("Zones", zones);

    clearLegend("States");
    expect(hasLegend("States")).toBe(false);
    expect(hasLegend("Zones")).toBe(true);
    expect(boxOf("States")).toBeNull();
    expect(pack.legends).toEqual([{ name: "Zones", items: zones }]);
  });

  it("gives an auto-placed slot back when the box is hidden, but keeps a dragged one", () => {
    drawLegend("States", items);
    drawLegend("Zones", zones);
    expect(Legends.getPosition("States")).toEqual({ x: 99, y: 93 });

    clearLegend("States"); // auto-placed: the slot is released so the next box can use it
    expect(Legends.getPosition("States")).toBeUndefined();

    // and the freed anchor slot is reused rather than leaving a gap under the remaining box
    drawLegend("States", items);
    expect(Legends.getPosition("States")).toEqual({ x: 99, y: 93 });
    const dragged = { x: 40, y: 40, dragged: true } as const;
    Legends.setPosition("States", { ...dragged });

    clearLegend("States"); // the user chose this spot, so it survives the box being hidden
    expect(Legends.getPosition("States")).toEqual(dragged);
  });

  it("places against the remembered positions, not the transforms left in the dom", () => {
    drawLegend("States", items);
    drawLegend("Zones", zones);

    // a stale layout in the dom, as a style preset re-render would leave behind
    boxOf("States")!.setAttribute("transform", "translate(0,0)");
    boxOf("Zones")!.setAttribute("transform", "translate(0,0)");
    options.app.legends = {};

    redrawLegend();

    // the stack is rebuilt from the anchor, not from the zeroed transforms
    expect(Legends.getPosition("States")).toEqual({ x: 99, y: 93 });
    expect(Legends.getPosition("Zones")).toEqual({ x: 99, y: 84.67 });
  });

  it("redraws a box with no items as empty, not as one blank row", () => {
    drawLegend("Zones", []); // every zone filtered out

    redrawLegend();

    const swatches = boxOf("Zones")!.querySelectorAll("rect:not(.legendBox)");
    expect(swatches).toHaveLength(0);
    expect(boxOf("Zones")!.textContent).toBe("Zones"); // the title alone, no "undefined" row
  });

  it("draws the boxes of the map and drops the ones it has not", () => {
    drawLegend("Zones", zones);
    pack.legends = [{ name: "States", items }]; // another map took over

    redrawLegend();

    expect(boxOf("Zones")).toBeNull();
    expect(boxOf("States")!.querySelectorAll("rect:not(.legendBox)")).toHaveLength(2);
  });
});
