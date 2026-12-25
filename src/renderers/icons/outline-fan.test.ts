import { describe, expect, it } from "vitest";
import { fanOut } from "./outline-fan";

describe("fanOut", () => {
  /** how many of the triangles cover a point */
  const cover = (triangles: Float32Array, x: number, y: number) => {
    let covers = 0;
    for (let i = 0; i < triangles.length; i += 6) {
      const side = (a: number, b: number) =>
        (triangles[i + b] - triangles[i + a]) * (y - triangles[i + a + 1]) >
        (triangles[i + b + 1] - triangles[i + a + 1]) * (x - triangles[i + a]);
      const sides = [side(0, 2), side(2, 4), side(4, 0)];
      if (sides.every(Boolean) || !sides.some(Boolean)) covers++;
    }
    return covers;
  };
  const isInside = (paths: string[], x: number, y: number) => cover(fanOut(paths), x, y) % 2 === 1;

  it("tells the land of a concave island from the bay in it and from a lake", () => {
    const island = "M0,0L100,0L100,100L60,100L60,40L40,40L40,100L0,100Z";
    const lake = "M10,10L30,10L30,30L10,30Z";
    const places: [number, number][] = [
      [80, 71],
      [50, 71],
      [20, 21],
      [21, 61],
      [150, 51]
    ];
    expect(places.map(([x, y]) => isInside([island, lake], x, y))).toEqual([true, false, false, true, false]);
  });

  it("follows curves, not the straight line between their ends", () => {
    expect(isInside(["M0,0L100,0C100,133,0,133,0,0Z"], 51, 90)).toBe(true);
    expect(isInside(["M0,0L100,0Q50,200 0,0Z"], 51, 90)).toBe(true);
    expect(isInside(["M0,0L100,0Q50,200 0,0Z"], 51, 110)).toBe(false);
  });
});
