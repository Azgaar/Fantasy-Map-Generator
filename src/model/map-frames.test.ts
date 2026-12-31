import { describe, expect, test } from "vitest";
import "@/model/options/options-model";
import { MapFrames } from "./map-frames";
import { Styles } from "./styles/styles";

describe("map frames", () => {
  test.each(Object.keys(MapFrames.presets))("the %s preset is valid, known by its name and leaves the title", name => {
    styles.frame.groups.title.options.text = "The Known World";
    MapFrames.set(MapFrames.presets[name]);
    expect(MapFrames.preset).toBe(name);
    expect(styles.frame.groups.title.options.text).toBe("The Known World");
  });

  test("a random frame is valid on any sea and leaves the title", () => {
    Styles.set(structuredClone(Styles.defaults) as typeof styles);
    styles.frame.groups.title.options.text = "The Known World";
    for (const sea of ["#ffffff", "#466eab", "#141518"]) {
      styles.ocean.groups.base.attrs.fill = sea;
      for (let index = 0; index < 100; index++) MapFrames.shuffle(); // throws on a wrong value
    }
    expect(styles.frame.groups.title.options.text).toBe("The Known World");
  });
});
