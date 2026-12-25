// Map outlines as triangles for a stencil buffer
import type { Point } from "@/types/global";
import { minmax } from "@/utils/number-utils";
import { cutCurve, parseCurves } from "@/utils/path-utils";

const MAX_CURVE_STEPS = 16;

/** The outlines a path draws, its curves cut into straight steps */
function flattenPath(path: string): Point[][] {
  return path.split(/(?=M)/).map(part => {
    const curves = parseCurves(part);
    return curves.length ? [curves[0][0], ...curves.flatMap(curve => cutCurve(curve, countSteps(curve)))] : [];
  });
}

function countSteps(curve: Point[]): number {
  if (curve.length === 2) return 1;
  const [[x0, y0], [x1, y1]] = [curve[0], curve.at(-1)!];
  return minmax(Math.ceil(Math.sqrt(Math.hypot(x1 - x0, y1 - y0)) * 2), 2, MAX_CURVE_STEPS);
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
