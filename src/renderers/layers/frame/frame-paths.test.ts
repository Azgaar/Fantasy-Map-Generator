import { describe, expect, test } from "vitest";
import { FRAME_CORNERS, FRAME_MOTIF_LABELS } from "@/data/style-choices";
import { FrameMotifs, type Motif } from "@/model/frame-motifs";
import type { Point } from "@/types/global";
import { type CornerShape, FrameOutline } from "./frame-outline";
import { getPattern } from "./frame-paths";

const [WIDTH, HEIGHT, INSET, BAND] = [900, 560, 12, 20];
const TEXT = "The big quick jinxes fled Yvorn Zwamping"; // all the runes
const IDS = Object.keys(FRAME_MOTIF_LABELS) as (keyof typeof FRAME_MOTIF_LABELS)[];
const MOTIFS = IDS.map((id): [string, Motif] => [id, FrameMotifs.get(id, TEXT)]);
const ONE_WAY = ["rope", "braid", "weave", "knots", "knotPanels", "runes", "moons", "phases", "hatching", "patches"];
const SHAPES = Object.keys(FRAME_CORNERS) as CornerShape[];

const draw = (motif: Motif, shape: CornerShape, { isFlipped = false, length = 1, gap = 0 } = {}) =>
  getPattern(new FrameOutline(0, 0, WIDTH, HEIGHT, shape, 60), motif, {
    inset: INSET,
    width: BAND,
    length,
    gap,
    isFlipped
  }).getMarkup("red");

// the edge lines of a band go round as arcs, whose radii are no points
const getShapes = (markup: string): Point[][] =>
  Array.from(markup.matchAll(/ d="([^"]*)"/g))
    .flatMap(([, path]) => path.split(/(?=M)/))
    .filter(path => !path.includes("A"))
    .map(path => Array.from(path.matchAll(/(-?[\d.]+) (-?[\d.]+)/g), ([, x, y]): Point => [+x, +y]));

describe("getPattern", () => {
  test.each(MOTIFS)("%s stays in its band round every corner shape", (_, motif) => {
    for (const shape of SHAPES) {
      for (const isFlipped of [false, true]) {
        const markup = draw(motif, shape, { isFlipped });
        expect(markup).not.toMatch(/NaN|undefined|Infinity/);
        for (const [x, y] of getShapes(markup).flat()) {
          const depth = Math.min(x, y, WIDTH - x, HEIGHT - y);
          expect(depth).toBeGreaterThan(INSET - 0.1);
          if (shape === "square") expect(depth).toBeLessThan(INSET + BAND + 0.1);
        }
      }
    }
  });

  test.each(MOTIFS.filter(([id]) => !ONE_WAY.includes(id)))("%s ends a side as it starts", (_, motif) => {
    for (const shape of SHAPES) {
      if (shape === "round" && motif.cells.length > 1) continue; // runs on round the corner
      const points = getShapes(draw(motif, shape)).flat();
      const toKeys = (list: Point[]) => new Set(list.map(([x, y]) => `${Math.round(x / 2)} ${Math.round(y / 2)}`));
      const keys = toKeys(points);
      const near = ([x, y]: Point) =>
        [-1, 0, 1].some(i => [-1, 0, 1].some(j => keys.has(`${Math.round(x / 2) + i} ${Math.round(y / 2) + j}`)));
      expect(points.map(([x, y]): Point => [WIDTH - x, y]).filter(point => !near(point))).toEqual([]);
    }
  });

  test("a gap keeps the pattern off the corners", () => {
    for (const [x, y] of getShapes(draw(FrameMotifs.get("bars"), "square", { gap: 40 })).flat()) {
      expect(Math.max(Math.min(x, WIDTH - x), Math.min(y, HEIGHT - y))).toBeGreaterThan(INSET + BAND + 39.9);
    }
  });

  test("a stretched pattern spaces its figures out and keeps them round", () => {
    const circles = getShapes(draw(FrameMotifs.get("dots"), "square", { length: 3 }));
    expect(circles.length).toBeGreaterThan(20);
    for (const points of circles) {
      const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
      expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(Math.max(...ys) - Math.min(...ys), 0);
    }
  });
});
