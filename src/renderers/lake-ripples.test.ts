import { describe, expect, test } from "vitest";
import { getLakeRipples, type LakeEmbellishment } from "./lake-ripples";

const style: LakeEmbellishment = {
  embellishment: "ripples",
  density: 1,
  length: 1,
  halo: 0.2,
  color: "#000000",
  width: 0.3,
  opacity: 0.65
};
const rectangle = (width: number, height: number): [number, number][] => [
  [0, 0],
  [width, 0],
  [width, height],
  [0, height]
];
const starts = (path: string) => [...path.matchAll(/M([\d.-]+),([\d.-]+)/g)].map(m => [+m[1], +m[2]]);

describe("lake ripples", () => {
  test("fits strokes between banks, including separate spans in a concave lake", () => {
    const points: [number, number][] = [
      [0, 0],
      [40, 0],
      [40, 40],
      [30, 40],
      [30, 10],
      [10, 10],
      [10, 40],
      [0, 40]
    ];
    const { path, gap } = getLakeRipples(points, 8, { ...style, embellishment: "lines", length: 4 }, "lake");
    for (const mark of path.matchAll(/M([\d.-]+),([\d.-]+)h([\d.-]+)/g)) {
      const [x, y, length] = mark.slice(1).map(Number);
      expect(x).toBeGreaterThanOrEqual(gap - 0.01);
      expect(x + length).toBeLessThanOrEqual(40 - gap + 0.01);
      if (y > 10) expect(x + length <= 10 - gap + 0.01 || x >= 30 + gap - 0.01).toBe(true);
    }
    expect(starts(path).length).toBeGreaterThan(0);
  });

  test("is deterministic and responds to density and shape edits", () => {
    const points = rectangle(80, 40);
    const first = getLakeRipples(points, 8, style, "lake").path;
    expect(getLakeRipples(points, 8, style, "lake").path).toBe(first);
    expect(getLakeRipples(points, 8, style, "other").path).not.toBe(first);
    expect(getLakeRipples(rectangle(80, 20), 8, style, "lake").path).not.toBe(first);
    expect(starts(getLakeRipples(points, 8, { ...style, density: 2 }, "lake").path).length).toBeGreaterThan(
      starts(first).length
    );
  });
});
