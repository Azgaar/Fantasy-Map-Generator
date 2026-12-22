// Map outlines as triangles for a stencil buffer
import type { Point } from "@/types/global";
import { minmax } from "@/utils/number-utils";

const MAX_CURVE_STEPS = 16;

/** The outlines a path of M, L, Q, C and Z commands draws, its curves cut into straight steps */
function flattenPath(path: string): Point[][] {
  const outlines: Point[][] = [];
  let outline: Point[] = [];
  for (const [, command, args] of path.matchAll(/([MLQC])([^MLQCZ]*)/g)) {
    const values = args.match(/-?[\d.]+(?:e-?\d+)?/g)?.map(Number) ?? [];
    if (command === "M") {
      outline = [];
      outlines.push(outline);
    }
    const size = { M: 2, L: 2, Q: 4, C: 6 }[command]!;
    for (let i = 0; i + size <= values.length; i += size) {
      const [x3, y3] = values.slice(i + size - 2, i + size);
      if (size > 2) {
        const [x0, y0] = outline.at(-1)!;
        const [x1, y1, x2, y2] = values.slice(i, i + 4); // of a quadratic curve, the second pair is its end
        const steps = minmax(Math.ceil(Math.sqrt(Math.hypot(x3 - x0, y3 - y0)) * 2), 2, MAX_CURVE_STEPS);
        for (let step = 1; step < steps; step++) {
          const t = step / steps;
          const u = 1 - t;
          const weights =
            size === 4 ? [u * u, 2 * u * t, t * t, 0] : [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
          const [a, b, c, d] = weights;
          outline.push([a * x0 + b * x1 + c * x2 + d * x3, a * y0 + b * y1 + c * y2 + d * y3]);
        }
      }
      outline.push([x3, y3]);
    }
  }
  return outlines;
}

/**
 * Triangles, as x and y of each corner, that fan out of the first point of every outline. A point is inside the shape,
 * by the even-odd rule, when an odd number of them cover it: a stencil buffer counts that without a triangulation
 */
export function fanOut(paths: string[]): Float32Array<ArrayBuffer> {
  const outlines = paths.flatMap(flattenPath);
  const triangles = new Float32Array(outlines.reduce((sum, { length }) => sum + Math.max(length - 2, 0) * 6, 0));
  let n = 0;
  for (const outline of outlines) {
    for (let i = 2; i < outline.length; i++) {
      for (const [x, y] of [outline[0], outline[i - 1], outline[i]]) {
        triangles[n++] = x;
        triangles[n++] = y;
      }
    }
  }
  return triangles;
}
