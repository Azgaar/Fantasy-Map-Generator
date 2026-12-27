import { curveNatural, line } from "d3";
import { expect, test } from "vitest";
import type { Point } from "@/types/global";
import { snapAngles } from "./snap-angles";

test("a curve becomes runs at multiples of one angle that keep to it, uneven points and long tails included", () => {
  const course: Point[] = [
    [20, 0],
    [20.1, 0.1],
    [23, 2],
    [23.2, 2.4],
    [24, 6],
    [30, 9],
    [30.3, 9],
    [36, 5]
  ];
  const curve = line<Point>().curve(curveNatural)(course)!;
  const points = snapAngles(`M0,-3L${curve.slice(1)}L60,-11`, 0.7);

  expect(points[0]).toEqual([0, -3]);
  for (const [i, [x, y]] of points.slice(1).entries()) {
    const angle = (Math.atan2(y - points[i][1], x - points[i][0]) * 180) / Math.PI;
    expect(Math.abs(angle - Math.round(angle / 4) * 4)).toBeLessThan(0.05);
  }
  const getDistance = ([x, y]: Point) =>
    Math.min(
      ...points.slice(1).map(([x1, y1], i) => {
        const [x0, y0] = points[i];
        const t = Math.max(
          0,
          Math.min(1, ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / ((x1 - x0) ** 2 + (y1 - y0) ** 2))
        );
        return Math.hypot(x0 + (x1 - x0) * t - x, y0 + (y1 - y0) * t - y);
      })
    );
  for (const point of [...course, [60, -11] as Point]) expect(getDistance(point)).toBeLessThan(0.35);
});

test("a straight path is left as it is", () => {
  expect(snapAngles("M0,50L5000,50", 1)).toEqual([
    [0, 50],
    [5000, 50]
  ]);
});
