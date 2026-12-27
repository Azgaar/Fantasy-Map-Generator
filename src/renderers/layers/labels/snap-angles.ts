import type { Point } from "@/types/global";
import { minmax, rn } from "@/utils/number-utils";

const ANGLE_STEP = (4 * Math.PI) / 180; // not seen on a letter; a wider step gains little
const SAMPLES = 8; // on each piece of a path

/**
 * The turns of a path redrawn as straight runs, all at multiples of one angle. The browser caches letters per angle and
 * scale: on a smooth curve every letter has an angle of its own, and is drawn anew in each frame of a zoom
 */
export function snapAngles(d: string, letterWidth: number): Point[] {
  if (!d.includes("C")) return getEnds(d); // straight: its letters share an angle already

  const [start, ...points] = samplePath(d);
  const turns: Point[] = [start];
  let [x, y] = start;
  let [fromX, fromY] = start; // on the curve, where the run starts
  let angle = 0;

  const run = ([toX, toY]: Point) => {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const length = (toX - x) * cos + (toY - y) * sin;
    x += length * cos;
    y += length * sin;
  };

  for (const point of points) {
    const [dx, dy] = [point[0] - fromX, point[1] - fromY];
    if (Math.hypot(dx, dy) < letterWidth) continue;

    // of the two set angles the curve is between, the one that ends closer to it
    const exact = Math.atan2(dy, dx) / ANGLE_STEP;
    const drift = (dx * (point[1] - y) - dy * (point[0] - x)) / (dx * dx + dy * dy) / ANGLE_STEP;
    angle = minmax(Math.round(exact + drift), Math.floor(exact), Math.ceil(exact)) * ANGLE_STEP;

    run(point);
    turns.push([x, y]);
    [fromX, fromY] = point;
  }

  if (turns.length === 1) return [start, points.at(-1)!];
  run(points.at(-1)!);
  turns[turns.length - 1] = [x, y];
  return turns.map(([x, y]) => [rn(x, 4), rn(y, 4)]); // rounded coarser, runs of one angle differ
}

/** The end points of the commands of a path */
function getEnds(d: string): Point[] {
  return Array.from(d.matchAll(/[ML]([^MLZ]*)/g), ([, args]) => args.split(",").map(Number) as Point);
}

/** Points along a path of absolute M, L and C commands */
function samplePath(d: string): Point[] {
  const points: Point[] = [];
  for (const [, args] of d.matchAll(/[MLC]([^MLC]*)/g)) {
    const n = args.split(",").map(Number);
    const [x3, y3] = n.slice(-2);
    const [x0, y0] = points.at(-1) ?? [x3, y3];
    const [x1, y1, x2, y2] = n.length === 6 ? n : [x0, y0, x3, y3];
    for (let i = points.length ? 1 : SAMPLES; i <= SAMPLES; i++) {
      const t = i / SAMPLES;
      const u = 1 - t;
      const [a, b, c, e] = [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3];
      points.push([a * x0 + b * x1 + c * x2 + e * x3, a * y0 + b * y1 + c * y2 + e * y3]);
    }
  }
  return points;
}
