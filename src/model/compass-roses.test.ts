import { describe, expect, test } from "vitest";
import "@/model/options/options-model";
import { CompassRoses } from "./compass-roses";
import { Styles } from "./styles/styles";

describe("compass roses", () => {
  test.each(Object.keys(CompassRoses.presets))("the %s preset is valid and known by its name once it is on", name => {
    CompassRoses.set(CompassRoses.presets[name]);
    expect(CompassRoses.preset).toBe(name);
  });

  test("the Default style has the classic rose, and so has a map saved before roses had options", () => {
    const { compass } = Styles.defaults;
    const old = { ...Styles.defaults, compass: { ...compass, groups: { compassRose: {} } } };
    expect(Styles.parse(old).compass.groups.compassRose).toEqual({ options: CompassRoses.presets.classic });
  });

  test("a rose keeps to its corner on a map of any size", () => {
    for (const map of [
      { width: 1000, height: 600 },
      { width: 3000, height: 2000 }
    ]) {
      styles.compass.options = { corner: "top-left", x: 80, y: 90, size: 0.3, rotation: 0 };
      expect(CompassRoses.getPlace(map)).toEqual({ x: 80, y: 90, size: 0.3, rotation: 0 });
      styles.compass.options.corner = "bottom-right";
      expect(CompassRoses.getPlace(map)).toEqual({ x: map.width - 80, y: map.height - 90, size: 0.3, rotation: 0 });
      styles.compass.options.rotation = 45;
      expect(CompassRoses.getPlace(map).rotation).toBe(45);
    }
  });

  test("a random rose is valid on any sea and keeps the rhumb lines as they are", () => {
    for (const sea of ["#ffffff", "#aadaff", "#466eab", "#4e6964", "#141518", "#000000"]) {
      styles.ocean.groups.base.attrs.fill = sea;
      for (const lines of ["solid", "none"] as const) {
        CompassRoses.set({ ...CompassRoses.current, lines });
        for (let index = 0; index < 50; index++) {
          CompassRoses.shuffle(); // throws on a wrong value
          expect(CompassRoses.current.lines).toBe(lines);
        }
      }
    }
  });
});
