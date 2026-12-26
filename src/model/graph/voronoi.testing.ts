import Delaunator from "delaunator";
import { type Point, Voronoi } from "./voronoi";

/** An all-land graph of size × size hexagonal cells, numbered row by row */
export function buildHexGraph(size: number) {
  const toPoint = ([x, y]: number[]): Point => [x * 10 + (y % 2) * 5, y * 10];
  const isInside = ([x, y]: number[]) => x >= 0 && y >= 0 && x < size && y < size;

  const side = size + 2; // with the pseudo-points around the map
  const slots = Array.from({ length: side ** 2 }, (_, i) => [(i % side) - 1, Math.floor(i / side) - 1]);
  const inner = slots.filter(isInside).map(toPoint);
  const points = inner.concat(slots.filter(slot => !isInside(slot)).map(toPoint));
  const { cells, vertices } = new Voronoi(Delaunator.from(points), points, inner.length);

  return {
    cells: { ...cells, i: Uint32Array.from(inner.keys()), p: inner, f: inner.map(() => 1), h: inner.map(() => 50) },
    vertices,
    features: [{ type: "ocean" }, { type: "island" }]
  };
}
