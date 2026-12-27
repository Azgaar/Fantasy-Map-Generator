// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import "@/model/options/options-model";
import { FRAME_PRESETS } from "@/data/frame-presets";
import "@/model/styles/styles";
import { stylesSchema } from "@/model/styles/styles-schema";
import { Layers } from "@/renderers/layers/layers";
import { viewport } from "@/renderers/viewport/viewport";
import { getFrameInset } from "./draw-frame";

const applyPreset = (name: string) => {
  styles.frame = structuredClone(FRAME_PRESETS[name]);
};

beforeEach(() => {
  // jsdom has no layout engine and no font loading
  (SVGElement.prototype as any).getComputedTextLength = () => 120;
  vi.stubGlobal("document", Object.assign(document, { fonts: { check: () => true } }));
  Layers.hide("frame");
  document.body.replaceChildren(Layers.get("frame").mount());
  viewport.resize(1000, 600);
  applyPreset("redScale");
  options.map.lore.name = "Eldmark";
});

const getTitle = () => Layers.get("frame").getChild("title").querySelector("text");

describe("map frame", () => {
  test.each(Object.keys(FRAME_PRESETS))("the %s preset is a valid style and is drawn", name => {
    applyPreset(name);
    expect(stylesSchema.shape.frame.safeParse(styles.frame).error?.issues ?? []).toEqual([]);
    Layers.show("frame");
    expect(Layers.get("frame").getEl().innerHTML).not.toMatch(/NaN|undefined|Infinity/);
  });

  test("the title is the map's name until the user gives one, shown as typed", () => {
    Layers.show("frame");
    expect(getTitle()?.textContent).toBe("Eldmark");
    styles.frame.groups.title.options.text = "<b>East</b> & West";
    Layers.draw("frame");
    expect(getTitle()?.textContent).toBe("<b>East</b> & West");
    styles.frame.groups.title.options.text = "ülm by-the sea";
    styles.frame.groups.title.options.case = "capitalize";
    Layers.draw("frame");
    expect(getTitle()?.textContent).toBe("Ülm By-The Sea");
  });

  test("the title's box covers the inner half of the frame, at any width of it", () => {
    styles.frame.groups.title.options.position = "top-center"; // measured from the top
    for (const width of [4, 20, 60]) {
      styles.frame.groups.band.options.width = width;
      Layers.show("frame");
      Layers.draw("frame");
      const place = Layers.get("frame").getChild("title").querySelector("[transform]")!.getAttribute("transform")!;
      expect(Number(place.match(/translate\([-\d.]+[ ,]+([-\d.]+)\)/)![1])).toBeCloseTo(
        (styles.frame.options.margin + getFrameInset().side) / 2,
        0
      );
    }
  });

  test("a part turned off is gone from the next drawing, and all of it with the layer", () => {
    Layers.show("frame");
    const parts = ["outer", "band", "title"] as const;
    for (const part of parts) styles.frame.groups[part].options.show = false;
    Layers.draw("frame");
    for (const part of parts) expect(Layers.get("frame").getChild(part).innerHTML).toBe("");
    Layers.hide("frame");
    expect(document.querySelectorAll("#frame path")).toHaveLength(0);
  });

  test("it takes room from what else stays on screen only while it is on", () => {
    expect(getFrameInset()).toEqual({ side: 0, corner: 0 });
    Layers.show("frame");
    expect(getFrameInset().side).toBeGreaterThan(10);
  });
});
