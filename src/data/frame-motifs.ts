// The patterns a map frame repeats and the ornaments of its corners, as svg paths of straight lines and cubic
// curves. A cell is 1 high (0 is the outer edge) and `length` long; an ornament fills a 1 × 1 square
import { rn } from "@/utils/number-utils";
import { mapPathPoints } from "@/utils/path-utils";
import type { FRAME_MOTIF_LABELS, FRAME_ORNAMENTS, FRAME_PLATES } from "./style-choices";

export interface Cell {
  shape?: string; // filled and outlined
  fill?: string; // filled only
  line?: string; // outlined only
}

export interface Motif {
  length: number; // of a cell, before it is fitted to the side
  cells: Cell[]; // taken in turn; a side starts and ends with the first one
  corner?: Cell; // on a 1 × 1 square where two sides meet, [1, 0] is its outer corner; a framed diamond when missing
  edges?: ("outer" | "inner")[]; // the band's edges it draws a line along
  isDirected?: boolean; // points along the band, so it is mirrored in the middle of each side
  isRigid?: boolean; // keeps its proportions: a longer cell gets room around the figure
}

/** An ornament of a corner; one `isInside` grows from the frame's inner corner into the map */
export type Ornament = Cell & { isInside?: boolean };

type XY = [number, number];
type MotifId = Exclude<keyof typeof FRAME_MOTIF_LABELS, "none" | "runes">; // runes spell the title, see frame-runes.ts
type OrnamentId = Exclude<keyof typeof FRAME_ORNAMENTS, "none">;
type PlateId = Exclude<keyof typeof FRAME_PLATES, "none">;

export const FULL_CELL: Cell = { fill: rect(0, 0, 1, 1) };
export const BOXED_DIAMOND: Cell = {
  shape: `${rect(0.06, 0.06, 0.88, 0.88)}${hole(0.18, 0.18, 0.64, 0.64)}${poly([0.5, 0.24], [0.76, 0.5], [0.5, 0.76], [0.24, 0.5])}`
};

export const FRAME_MOTIFS: Record<MotifId, Motif> = {
  plain: { length: 1, cells: [{}], corner: {} },
  bars: { length: 3, cells: [{}, { fill: rect(0, 0, 3, 1) }], corner: FULL_CELL, edges: ["outer", "inner"] },
  checks: {
    length: 3,
    cells: [{ fill: rect(0, 0, 3, 0.5) }, { fill: rect(0, 0.5, 3, 0.5) }],
    corner: { fill: `${rect(0.5, 0, 0.5, 0.5)}${rect(0, 0.5, 0.5, 0.5)}` },
    edges: ["outer", "inner"]
  },
  ticks: {
    length: 5,
    cells: [
      {
        line: `M0 0L0 1M5 0L5 1M2.5 0L2.5 .7${[0.5, 1, 1.5, 2, 3, 3.5, 4, 4.5].map(u => `M${u} 0L${u} .4`).join("")}`
      }
    ],
    corner: {},
    edges: ["outer"]
  },
  dots: {
    length: 1.3,
    cells: [{ shape: ellipse(0.65, 0.5, 0.36) }],
    corner: { shape: ellipse(0.5, 0.5, 0.36) },
    isRigid: true
  },
  circles: {
    length: 1,
    cells: [{ shape: ellipse(0.5, 0.5, 0.46), line: ellipse(0.5, 0.5, 0.2) }],
    corner: { shape: ellipse(0.5, 0.5, 0.46), line: ellipse(0.5, 0.5, 0.2) },
    isRigid: true
  },
  beads: {
    length: 2.3,
    cells: [
      { shape: `${ellipse(1.15, 0.5, 0.72, 0.46)}${rect(0.06, 0.08, 0.16, 0.84)}${rect(2.08, 0.08, 0.16, 0.84)}` }
    ],
    corner: { shape: ellipse(0.5, 0.5, 0.46) }
  },
  diamonds: {
    length: 1.6,
    cells: [{ shape: poly([0, 0.5], [0.8, 0], [1.6, 0.5], [0.8, 1]) }],
    corner: { shape: poly([0, 0.5], [0.5, 0], [1, 0.5], [0.5, 1]) }
  },
  triangles: {
    length: 1,
    cells: [{ shape: poly([0, 1], [0.5, 0], [1, 1]) }],
    corner: { shape: poly([0, 1], [0.1, 0.4], [1, 0], [0.6, 0.9]) }
  },
  chevrons: {
    length: 0.8,
    cells: [{ shape: poly([0, 0], [0.4, 0], [0.8, 0.5], [0.4, 1], [0, 1], [0.4, 0.5]) }],
    corner: { shape: poly([0, 0.5], [0.5, 0], [1, 0.5], [0.5, 1]) },
    isDirected: true
  },
  scallops: {
    length: 2,
    cells: [
      {
        shape: "M0 1C0 .448 .448 0 1 0C1.552 0 2 .448 2 1Z",
        line: "M.5 1C.5 .724 .724 .5 1 .5C1.276 .5 1.5 .724 1.5 1"
      }
    ],
    corner: { shape: "M0 1L0 0C.552 0 1 .448 1 1Z", line: "M0 .5C.276 .5 .5 .724 .5 1" }
  },
  waves: {
    length: 2,
    cells: [
      {
        fill: "M0 .1C.5 .1 .5 .9 1 .9C1.5 .9 1.5 .1 2 .1L2 1L0 1Z",
        line: "M0 .1C.5 .1 .5 .9 1 .9C1.5 .9 1.5 .1 2 .1"
      }
    ],
    corner: FULL_CELL
  },
  scroll: {
    length: 1.7,
    cells: [
      {
        fill: "M0 1C.5 1 .45 .06 1.05 .06C1.42 .06 1.62 .3 1.62 .52C1.62 .74 1.44 .84 1.3 .82C1.15 .8 1.08 .66 1.14 .54C1.2 .62 1.36 .64 1.38 .5C1.4 .36 1.24 .26 1.1 .3C.88 .36 .84 .62 .98 .8C1.1 .96 1.4 1 1.7 1Z"
      }
    ],
    corner: { fill: star(0.5, 0.5, 4, 0.44, 0.12), line: ellipse(0.5, 0.5, 0.3) },
    edges: ["inner"],
    isDirected: true
  },
  key: {
    length: 1.2,
    cells: [
      {
        fill: [
          rect(0, 0, 0.2, 1),
          rect(0, 0, 1, 0.2),
          rect(0.8, 0, 0.2, 0.6),
          rect(0.4, 0.4, 0.6, 0.2),
          rect(0.4, 0.4, 0.2, 0.35),
          rect(0, 0.85, 1.2, 0.15)
        ].join("")
      }
    ],
    isDirected: true
  },
  rope: {
    length: 0.75,
    cells: [{ fill: rect(0, 0, 0.75, 1), line: "M0 1C.45 1 .3 0 .75 0" }],
    edges: ["outer", "inner"]
  },
  braid: { length: 1, cells: [crossing(braidStrand(1), braidStrand(-1)), crossing(braidStrand(-1), braidStrand(1))] },
  laurel: {
    length: 0.9,
    cells: [
      {
        shape: "M0 .5C.1 .15 .5 0 .95 .04C.85 .4 .4 .55 0 .5ZM0 .5C.4 .45 .85 .6 .95 .96C.5 1 .1 .85 0 .5Z",
        line: "M0 .5L.9 .5"
      }
    ],
    corner: { shape: petals(0.5, 0.5, 4, 0.48, 0.12), line: ellipse(0.5, 0.5, 0.1) },
    isDirected: true
  },
  stars: {
    length: 1.3,
    cells: [{ shape: star(0.65, 0.54, 5, 0.5, 0.2) }],
    corner: { shape: star(0.5, 0.5, 8, 0.5, 0.22) },
    isRigid: true
  },
  flowers: {
    length: 1.5,
    cells: [{ shape: petals(0.75, 0.5, 6, 0.48, 0.2), line: ellipse(0.75, 0.5, 0.12) }],
    corner: { shape: petals(0.5, 0.5, 6, 0.48, 0.2), line: ellipse(0.5, 0.5, 0.12) },
    isRigid: true
  },
  crosses: {
    length: 1.4,
    cells: [{ shape: star(0.7, 0.5, 4, 0.5, 0.12) }],
    corner: { shape: star(0.5, 0.5, 4, 0.5, 0.12) },
    isRigid: true
  }
};

const CURL =
  "M.02 .02C.1 .3 .3 .42 .46 .34C.6 .26 .58 .08 .44 .1C.34 .12 .36 .24 .44 .22M.02 .02C.3 .02 .5 .02 .66 .1C.82 .18 1 .14 .98 .02C.96 -.06 .84 -.02 .88 .06";

export const CORNER_ORNAMENTS: Record<OrnamentId, Ornament> = {
  plain: {},
  diamond: { shape: poly([0.5, 0.05], [0.95, 0.5], [0.5, 0.95], [0.05, 0.5]), line: ellipse(0.5, 0.5, 0.14) },
  star: { shape: star(0.5, 0.5, 4, 0.5, 0.13), line: star(0.5, 0.5, 4, 0.34, 0.16, 0.125) },
  sun: { shape: star(0.5, 0.5, 12, 0.5, 0.3), line: ellipse(0.5, 0.5, 0.2) },
  flower: { shape: petals(0.5, 0.5, 8, 0.48, 0.24), line: ellipse(0.5, 0.5, 0.13) },
  cross: {
    shape:
      "M.5 .5C.46 .3 .4 .14 .28 .04L.72 .04C.6 .14 .54 .3 .5 .5C.7 .46 .86 .4 .96 .28L.96 .72C.86 .6 .7 .54 .5 .5C.54 .7 .6 .86 .72 .96L.28 .96C.4 .86 .46 .7 .5 .5C.3 .54 .14 .6 .04 .72L.04 .28C.14 .4 .3 .46 .5 .5Z"
  },
  knot: joinCells([0, 2, 4, 6].map(eighth => crossing(knotStrand(eighth - 1), knotStrand(eighth), 0.055, 0.03))),
  boss: { shape: ellipse(0.5, 0.5, 0.46), line: `${ellipse(0.5, 0.5, 0.32)}${ellipse(0.5, 0.5, 0.12)}` },
  flourish: { line: `${CURL}${mapPathPoints(CURL, ([x, y]) => [y, x])}`, isInside: true }
};

/** What an ornament stands on */
export const CORNER_PLATES: Record<PlateId, Cell> = {
  square: { shape: rect(0, 0, 1, 1), line: rect(0.08, 0.08, 0.84, 0.84) },
  disc: { shape: ellipse(0.5, 0.5, 0.5), line: ellipse(0.5, 0.5, 0.43) }
};

function poly(...points: XY[]): string {
  return `${line(points)}Z`;
}

function line(points: XY[]): string {
  return `M${points.map(([x, y]) => `${rn(x, 3)} ${rn(y, 3)}`).join("L")}`;
}

function rect(x: number, y: number, width: number, height: number): string {
  return poly([x, y], [x + width, y], [x + width, y + height], [x, y + height]);
}

/** A rectangle wound the other way, so the nonzero rule cuts it out of the shape around it */
function hole(x: number, y: number, width: number, height: number): string {
  return poly([x, y], [x, y + height], [x + width, y + height], [x + width, y]);
}

function ellipse(cx: number, cy: number, rx: number, ry = rx): string {
  const [kx, ky] = [rx * 0.5523, ry * 0.5523]; // the control points of a quarter
  const curve = (...points: XY[]) => `C${points.map(([x, y]) => `${rn(cx + x, 3)} ${rn(cy + y, 3)}`).join(" ")}`;
  return [
    `M${rn(cx - rx, 3)} ${rn(cy, 3)}`,
    curve([-rx, -ky], [-kx, -ry], [0, -ry]),
    curve([kx, -ry], [rx, -ky], [rx, 0]),
    curve([rx, ky], [kx, ry], [0, ry]),
    curve([-kx, ry], [-rx, ky], [-rx, 0]),
    "Z"
  ].join("");
}

function polar(cx: number, cy: number, radius: number, turn: number): XY {
  const angle = turn * Math.PI * 2;
  return [cx + Math.sin(angle) * radius, cy - Math.cos(angle) * radius];
}

function star(cx: number, cy: number, arms: number, radius: number, waist: number, turn = 0): string {
  return poly(
    ...Array.from({ length: arms * 2 }, (_, i) => polar(cx, cy, i % 2 ? waist : radius, turn + i / arms / 2))
  );
}

/** A closed outline swelling into petals */
function petals(cx: number, cy: number, count: number, radius: number, waist: number): string {
  const steps = count * 12;
  return poly(
    ...Array.from({ length: steps }, (_, i) => {
      const swell = Math.abs(Math.cos((i / steps) * count * Math.PI)) ** 0.6;
      return polar(cx, cy, waist + (radius - waist) * swell, i / steps);
    })
  );
}

/** The middle line of a strand; it takes a place along it, from 0 to 1 */
type Strand = (t: number) => XY;

function braidStrand(side: 1 | -1): Strand {
  return t => [t, 0.5 + side * 0.33 * Math.cos(Math.PI * t)];
}

/** An eighth of a line looped at four corners: from a loop's tip to the middle of a side, or back */
function knotStrand(eighth: number): Strand {
  return t => {
    const a = ((eighth + t) * Math.PI) / 4;
    const [x, y] = [Math.cos(a) + 0.7 * Math.cos(3 * a), Math.sin(a) - 0.7 * Math.sin(3 * a)];
    return [0.5 + (x - y) * 0.26, 0.5 + (x + y) * 0.26];
  };
}

/** Two strands of a weave where one passes over the other: the lower is cut short on both sides of the upper */
function crossing(over: Strand, under: Strand, half = 0.13, gap = 0.07): Cell {
  const steps = 32;
  const places = Array.from({ length: steps + 1 }, (_, i) => i / steps);
  const reach = half + gap;
  const isNear = ([x, y]: XY, [a, b]: XY, limit: number) => Math.hypot(a - x, b - y) < limit;
  const upper = places.map(over).filter(point => !isNear(point, under(0), reach * 2)); // in a knot the upper joins it there
  const isCovered = (point: XY) => upper.some(other => isNear(point, other, reach));

  const edge = (strand: Strand, side: number): XY[] =>
    places.map(t => {
      const [[x, y], [x0, y0], [x1, y1]] = [strand(t), strand(t - 1e-3), strand(t + 1e-3)];
      const share = (half * side) / Math.hypot(x1 - x0, y1 - y0);
      return [x - (y1 - y0) * share, y + (x1 - x0) * share];
    });
  const untilCovered = (points: XY[]) => points.slice(0, points.findIndex(isCovered));

  const sides = (strand: Strand) => [edge(strand, -1), edge(strand, 1)];
  const lower = sides(under);
  const pieces = [
    sides(over),
    lower.map(untilCovered),
    lower.map(points => untilCovered([...points].reverse())) // from the other end
  ];
  return {
    fill: pieces.map(([a, b]) => poly(...a, ...[...b].reverse())).join(""),
    line: pieces.flat().map(line).join("")
  };
}

function joinCells(cells: Cell[]): Cell {
  return { fill: cells.map(cell => cell.fill).join(""), line: cells.map(cell => cell.line).join("") };
}
