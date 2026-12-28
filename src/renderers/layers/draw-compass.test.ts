import { describe, expect, test } from "vitest";
import "@/model/options/options-model";
import { getRandomRose } from "@/controllers/style/compasses";
import { COMPASS_PRESETS } from "@/data/compass-presets";
import { COMPASS_CENTERS, COMPASS_POINTS, COMPASS_RINGS, COMPASS_SHAPES } from "@/data/style-choices";
import { Styles } from "@/model/styles/styles";
import { stylesSchema } from "@/model/styles/styles-schema";
import type { CompassRose } from "@/types/styles";
import { getRose } from "./draw-compass";

const schema = stylesSchema.shape.compass.shape.groups.shape.compassRose.shape.options;
const BROKEN = /NaN|undefined|Infinity/;

describe("compass rose", () => {
  test.each(Object.entries(COMPASS_PRESETS))("the %s preset is a valid style and is drawn", (_name, rose) => {
    expect(schema.safeParse(rose).error?.issues ?? []).toEqual([]);
    expect(getRose(rose)).not.toMatch(BROKEN);
  });

  test("the Default style has the classic rose, and so has a map saved before roses had options", () => {
    const attrs = { transform: "translate(300 200) scale(0.5)" };
    const { compass } = Styles.defaults;
    const old = { ...Styles.defaults, compass: { ...compass, groups: { compassRose: { attrs } } } };
    expect(Styles.parse(old).compass.groups.compassRose).toEqual({
      attrs,
      options: COMPASS_PRESETS.classic
    });
  });

  test("any set of parts is drawn", () => {
    const keys = <Key extends string>(choices: Record<Key, string>) => Object.keys(choices) as Key[];
    for (const points of COMPASS_POINTS)
      for (const shape of keys(COMPASS_SHAPES))
        for (const ring of keys(COMPASS_RINGS))
          for (const center of keys(COMPASS_CENTERS)) {
            const rose: CompassRose = { ...COMPASS_PRESETS.mariner, points, shape, ring, center };
            expect(getRose(rose)).not.toMatch(BROKEN);
          }
  });

  test("a random rose is a valid style on any sea and keeps the rhumb lines as they are", () => {
    for (const sea of ["#ffffff", "#aadaff", "#466eab", "#4e6964", "#141518", "#000000"]) {
      styles.ocean.groups.base.attrs.fill = sea;
      for (const lines of [true, false]) {
        styles.compass.groups.compassRose.options.lines = lines;
        for (let index = 0; index < 50; index++) {
          const rose = getRandomRose();
          expect(schema.safeParse(rose).error?.issues ?? []).toEqual([]);
          expect(rose.lines).toBe(lines);
        }
      }
    }
  });
});
