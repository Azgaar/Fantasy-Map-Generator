import { expect, test } from "vitest";
import "@/model/options/options-model";
import { COMPASS_CENTERS, COMPASS_POINTS, COMPASS_RINGS, COMPASS_SHAPES } from "@/data/style-choices";
import { CompassRoses } from "@/model/compass-roses";
import { viewport } from "@/renderers/viewport/viewport";
import { CompassView } from "./draw-compass";

test("a compass rose of any set of parts is drawn", () => {
  const keys = <Key extends string>(choices: Record<Key, string>) => Object.keys(choices) as Key[];
  for (const points of COMPASS_POINTS)
    for (const shape of keys(COMPASS_SHAPES))
      for (const ring of keys(COMPASS_RINGS))
        for (const center of keys(COMPASS_CENTERS)) {
          const rose = { ...CompassRoses.presets.engraved, letters: "all" as const, points, shape, ring, center };
          expect(CompassView.getPicture(rose)).not.toMatch(/NaN|undefined|Infinity/);
        }
});

test("individual compass weights and 32-point roses are rendered", () => {
  const rose = {
    ...CompassRoses.presets.engraved,
    points: 32 as const,
    pointWeight: 2.5,
    lineWeight: 3,
    ringWeight: 1.8
  };
  const picture = CompassView.getPicture(rose);
  expect(picture).toContain('stroke-width="2.5"');
  expect(picture).not.toMatch(/NaN|undefined|Infinity/);
});

test("a frame cuts off the bottom of a map as wide as the window, so a corner is counted from what is left", () => {
  const map = { width: 1280, height: 720 };
  viewport.resize(1280, 720);
  expect(viewport.getFramedSize(map)).toEqual(map);
  viewport.inset = 22;
  const { width, height } = viewport.getFramedSize(map);
  expect(width).toBe(1280);
  expect(height).toBeCloseTo((720 - 2 * 22) / viewport.getCoverScale(map));
  viewport.inset = 0;
});
