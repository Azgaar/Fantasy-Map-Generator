import { afterEach, expect, it, vi } from "vitest";
import { Pack } from "./pack-generator";

afterEach(() => vi.unstubAllGlobals());

it("keeps the first coastal midpoint when two edges round to the same point", () => {
  const points = [
    [3.98, 2],
    [2, 2],
    [4.02, 2.08]
  ];
  vi.stubGlobal("grid", {
    sampling: "square",
    spacing: 1,
    boundary: [
      [0, 0],
      [6, 0],
      [6, 6],
      [0, 6]
    ],
    points,
    cells: {
      i: [0, 1, 2],
      h: [14, 15, 16],
      t: [-1, -1, -1],
      b: [0, 0, 0],
      c: [
        [1, 2],
        [0, 2],
        [0, 1]
      ]
    }
  });
  vi.stubGlobal("pack", {});

  Pack.generate();

  expect(pack.cells.p).toEqual([points[0], [3, 2], points[1], points[2]]);
  expect(Array.from(pack.cells.g)).toEqual([0, 0, 1, 2]);
  expect(Array.from(pack.cells.h)).toEqual([14, 14, 15, 16]);
  for (const id of pack.cells.i) expect(Pack.getPolygon(id).length).toBeGreaterThanOrEqual(3);
});
