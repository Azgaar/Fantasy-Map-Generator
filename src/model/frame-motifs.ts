// The patterns a map frame repeats and the ornaments of its corners, as svg paths of straight lines and cubic
// curves. A cell is 1 high (0 is the outer edge) and `length` long; an ornament fills a 1 × 1 square

import type { FRAME_MOTIF_LABELS, FRAME_ORNAMENTS, FRAME_PLATES } from "@/data/style-choices";
import { rn } from "@/utils/number-utils";
import { mapPathPoints } from "@/utils/path-utils";
import { FrameKnots } from "./frame-knots";
import { FrameRunes } from "./frame-runes";

export interface Cell {
  length?: number; // its own, if not the motif's
  shape?: string; // filled and outlined
  accent?: string; // the same, in the second color
  fill?: string; // filled only
  line?: string; // outlined only
}

export interface Motif {
  length: number; // of a cell, before it is fitted to the side
  cells: Cell[]; // taken in turn; a side starts and ends with the first one
  corner: Cell; // on a 1 × 1 square where two sides meet, [1, 0] is its outer corner
  edges?: ("outer" | "inner")[]; // the band's edges it draws a line along
  isDirected?: boolean; // points along the band, so it is mirrored in the middle of each side
  isRigid?: boolean; // keeps its proportions: a longer cell gets room around the figure
}

/** An ornament of a corner; one `isInside` grows from the frame's inner corner into the map */
type Ornament = Cell & { isInside?: boolean };

type XY = [number, number];
type MotifId = keyof typeof FRAME_MOTIF_LABELS;
type OrnamentId = keyof typeof FRAME_ORNAMENTS;
type PlateId = Exclude<keyof typeof FRAME_PLATES, "none">;

const FULL_CELL = { fill: rect(0, 0, 1, 1) } satisfies Cell;
const BOXED_DIAMOND: Cell = {
  shape: `${rect(0.06, 0.06, 0.88, 0.88)}${hole(0.18, 0.18, 0.64, 0.64)}${poly([0.5, 0.24], [0.76, 0.5], [0.5, 0.76], [0.24, 0.5])}`
};

const SQUARE: Cell = { shape: rect(0.16, 0.16, 0.68, 0.68) };
const X_CROSS = `${poly([0.2, 0.26], [0.26, 0.2], [0.8, 0.74], [0.74, 0.8])}${poly([0.74, 0.2], [0.8, 0.26], [0.26, 0.8], [0.2, 0.74])}`;
const ARROWHEAD =
  "M.12 .5C.1 .3 .16 .14 .3 .12C.7 .2 1.1 .36 1.4 .5C1.1 .64 .7 .8 .3 .88C.16 .86 .1 .7 .12 .5ZM.34 .5C.34 .6 .36 .7 .42 .72C.66 .66 .84 .58 1 .5C.84 .42 .66 .34 .42 .28C.36 .3 .34 .4 .34 .5Z";
const KNOT_TILE = FrameKnots.get({ columns: 2, rows: 2 });
const LEAF =
  "M0 0C-.08 -.05 -.2 -.02 -.2 -.12C-.2 -.22 -.1 -.22 -.09 -.2C-.14 -.3 -.06 -.38 0 -.42C.06 -.38 .14 -.3 .09 -.2C.1 -.22 .2 -.22 .2 -.12C.2 -.02 .08 -.05 0 0Z";

/** All but the runes: they spell a text */
const MOTIFS: Record<Exclude<MotifId, "runes">, Motif> = {
  plain: { length: 1, cells: [{}], corner: {} },
  bars: { length: 3, cells: [{}, { fill: rect(0, 0, 3, 1) }], corner: FULL_CELL, edges: ["outer", "inner"] },
  coloredBars: {
    length: 1.6,
    cells: [{}, { fill: rect(0, 0, 1.6, 1) }, {}, { accent: rect(0, 0, 1.6, 1) }].map(cell => ({
      ...cell,
      line: "M0 0L0 1M1.6 0L1.6 1"
    })),
    corner: { accent: rect(0, 0, 1, 1) },
    edges: ["outer", "inner"]
  },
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
  dotsSquares: {
    length: 1.6,
    cells: [{ accent: ellipse(0.8, 0.5, 0.3) }, { length: 1.2, fill: rect(0.45, 0.35, 0.3, 0.3) }],
    corner: { accent: ellipse(0.5, 0.5, 0.3) },
    isRigid: true
  },
  targets: {
    length: 1.1,
    cells: [
      { shape: ring(0.55, 0.5, 0.4, 0.26), accent: ellipse(0.55, 0.5, 0.15) },
      { length: 0.7, shape: diamond(0.35, 0.5, 0.17, 0.36) },
      { length: 1, shape: `${diamond(0.5, 0.5, 0.36)}${diamond(0.5, 0.5, -0.17, 0.17)}` },
      { length: 0.7, shape: diamond(0.35, 0.5, 0.17, 0.36) }
    ],
    corner: { shape: ring(0.5, 0.5, 0.4, 0.26), accent: ellipse(0.5, 0.5, 0.15) },
    isRigid: true
  },
  arrowheads: {
    length: 1.25,
    cells: [
      { shape: `${ring(0.625, 0.5, 0.46, 0.3)}${ellipse(0.625, 0.5, 0.16)}` },
      { length: 1.45, shape: ARROWHEAD },
      { length: 0.6, shape: ellipse(0.3, 0.5, 0.13) },
      { length: 1.45, shape: mapPathPoints(ARROWHEAD, ([x, y]) => [rn(1.45 - x, 3), y]) }
    ],
    corner: { shape: `${ring(0.5, 0.5, 0.46, 0.3)}${ellipse(0.5, 0.5, 0.16)}` },
    isRigid: true
  },
  beads: {
    length: 2.3,
    cells: [
      { shape: `${ellipse(1.15, 0.5, 0.72, 0.46)}${rect(0.06, 0.08, 0.16, 0.84)}${rect(2.08, 0.08, 0.16, 0.84)}` }
    ],
    corner: { shape: ellipse(0.5, 0.5, 0.46) }
  },
  squares: { length: 2.2, cells: [{ shape: rect(0.14, 0.14, 1.92, 0.72) }], corner: SQUARE },
  squaresBars: {
    length: 0.8,
    cells: [
      { shape: `${rect(0.14, 0.16, 0.16, 0.68)}${rect(0.5, 0.16, 0.16, 0.68)}` },
      { length: 1.9, accent: rect(0.08, 0.16, 1.74, 0.68) }
    ],
    corner: SQUARE
  },
  squaresDiamonds: {
    length: 1,
    cells: [{ accent: diamond(0.5, 0.5, 0.32) }, { length: 2, shape: rect(0.1, 0.2, 1.8, 0.6) }],
    corner: { shape: frame(0.08, 0.08, 0.84, 0.84, 0.1), accent: diamond(0.5, 0.5, 0.22) }
  },
  framedDiamonds: {
    length: 1.2,
    cells: [
      { shape: frame(0.2, 0.12, 0.8, 0.76, 0.14), accent: rect(0.44, 0.36, 0.32, 0.28) },
      { length: 0.7, shape: diamond(0.35, 0.5, 0.16, 0.36) }
    ],
    corner: { shape: frame(0.12, 0.12, 0.76, 0.76, 0.14), accent: rect(0.36, 0.36, 0.28, 0.28) }
  },
  squaresPearls: {
    length: 2,
    cells: [
      { accent: `${ellipse(0.56, 0.5, 0.34)}${ellipse(1.44, 0.5, 0.34)}` },
      { length: 1.9, shape: rect(0.05, 0.18, 1.8, 0.64) }
    ],
    corner: { accent: ellipse(0.5, 0.5, 0.36) }
  },
  squaresOvals: {
    length: 2,
    cells: [{ accent: ellipse(1, 0.5, 0.84, 0.35) }, { length: 1.8, shape: rect(0.1, 0.17, 1.6, 0.66) }],
    corner: { accent: ellipse(0.5, 0.5, 0.36) }
  },
  squaresFlowers: {
    length: 1.3,
    cells: [
      { shape: petals(0.65, 0.5, 6, 0.42, 0.16), accent: ellipse(0.65, 0.5, 0.12) },
      { length: 1, shape: frame(0.2, 0.14, 0.6, 0.72, 0.14) }
    ],
    corner: { shape: petals(0.5, 0.5, 6, 0.42, 0.16), accent: ellipse(0.5, 0.5, 0.12) },
    isRigid: true
  },
  diamonds: {
    length: 1.6,
    cells: [{ shape: poly([0, 0.5], [0.8, 0], [1.6, 0.5], [0.8, 1]) }],
    corner: { shape: poly([0, 0.5], [0.5, 0], [1, 0.5], [0.5, 1]) }
  },
  spindles: {
    length: 1,
    cells: [
      { shape: frame(0.1, 0.14, 0.8, 0.72, 0.09), fill: X_CROSS },
      {
        length: 3,
        shape: `M.05 .5C.8 .42 1.1 .16 1.5 .12C1.9 .16 2.2 .42 2.95 .5C2.2 .58 1.9 .84 1.5 .88C1.1 .84 .8 .58 .05 .5Z${hole(1.38, 0.4, 0.24, 0.2)}`
      }
    ],
    corner: { shape: frame(0.14, 0.14, 0.72, 0.72, 0.09), fill: X_CROSS }
  },
  curls: {
    length: 0.6,
    cells: [
      { line: ellipse(0.3, 0.5, 0.09) },
      {
        length: 5,
        shape: "M1.7 .5C2 .42 2.3 .24 2.5 .08C2.7 .24 3 .42 3.3 .5C3 .58 2.7 .76 2.5 .92C2.3 .76 2 .58 1.7 .5Z",
        accent: diamond(2.5, 0.5, 0.28, 0.2),
        line: "M1.7 .5C1.3 .62 .3 .7 .3 .5C.3 .3 1.3 .38 1.7 .5M3.3 .5C3.7 .62 4.7 .7 4.7 .5C4.7 .3 3.7 .38 3.3 .5"
      }
    ],
    corner: { line: ellipse(0.5, 0.5, 0.09) },
    isRigid: true
  },
  triangles: {
    length: 1,
    cells: [{ shape: poly([0, 1], [0.5, 0], [1, 1]) }],
    corner: { shape: poly([0, 1], [0.1, 0.4], [1, 0], [0.6, 0.9]) }
  },
  trianglesCircles: {
    length: 1.8,
    cells: [
      {
        shape: `${ellipse(0.9, 0.66, 0.17)}${ellipse(0.36, 0.24, 0.13)}${ellipse(1.44, 0.24, 0.13)}`,
        accent: `${poly([0.04, 0.12], [0.18, 0.12], [0.04, 0.6])}${poly([1.76, 0.12], [1.62, 0.12], [1.76, 0.6])}${poly([0.36, 0.92], [0.62, 0.62], [0.68, 0.92])}${poly([1.44, 0.92], [1.18, 0.62], [1.12, 0.92])}`,
        line: "M0 .96L.9 .06L1.8 .96"
      }
    ],
    corner: BOXED_DIAMOND,
    edges: ["outer", "inner"]
  },
  chevrons: {
    length: 0.8,
    cells: [{ shape: poly([0, 0], [0.4, 0], [0.8, 0.5], [0.4, 1], [0, 1], [0.4, 0.5]) }],
    corner: { shape: poly([0, 0.5], [0.5, 0], [1, 0.5], [0.5, 1]) },
    isDirected: true
  },
  suns: {
    length: 1.2,
    cells: [{ shape: star(0.6, 0.5, 16, 0.42, 0.3) }],
    corner: { shape: star(0.5, 0.5, 16, 0.42, 0.3) },
    isRigid: true
  },
  moons: {
    length: 1.3,
    cells: [{ shape: star(0.65, 0.5, 8, 0.36, 0.14) }, { accent: moon(0.65, 0.5, 0.36, 0.3) }],
    corner: { shape: star(0.5, 0.5, 8, 0.4, 0.15) },
    isRigid: true
  },
  phases: {
    length: 1.2,
    cells: [1, 0.75, 0.5, 0.2, 0, -0.2, -0.5, -0.75].flatMap(phase => [
      { accent: phase ? moon(0.6, 0.5, 0.36, phase) : "", line: ellipse(0.6, 0.5, 0.36) },
      { shape: star(0.6, 0.5, phase % 0.5 ? 6 : 8, 0.28, 0.11) }
    ]),
    corner: { accent: ellipse(0.5, 0.5, 0.36) },
    isRigid: true
  },
  snowflakes: {
    length: 1.3,
    cells: [{ line: snowflake(0.65, 0.5, 0.42) }],
    corner: { line: snowflake(0.5, 0.5, 0.42) },
    isRigid: true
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
  lace: {
    length: 1,
    cells: [
      {
        shape: "M-.3 1C-.3 .45 .06 .05 .5 .05C.94 .05 1.3 .45 1.3 1Z",
        line: "M.1 1C.1 .72 .28 .5 .5 .5C.72 .5 .9 .72 .9 1M.42 1C.42 .8 .58 .8 .58 1"
      }
    ],
    corner: { shape: ellipse(0.55, 0.45, 0.45), line: ellipse(0.55, 0.45, 0.2) }
  },
  swags: {
    length: 3,
    cells: [
      {
        line: "M0 .06C.4 .5 .9 .56 1.5 .56C2.1 .56 2.6 .5 3 .06M0 .62C.4 .7 .9 .96 1.5 .96C2.1 .96 2.6 .7 3 .62M0 .06L0 .18M3 .06L3 .18"
      }
    ],
    corner: { line: "M0 .06C.4 .1 .9 .6 .94 1M0 .62C.2 .64 .36 .8 .38 1" }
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
    length: 8 / 7,
    cells: [{ fill: getMeander([0, 0], [3, 0], [3, 2], [2, 2], [2, 1], [1, 1], [1, 3], [4, 3], [4, 0]) }],
    corner: { shape: `${rect(0, 0, 1, 1 / 7)}${rect(6 / 7, 0, 1 / 7, 1)}${rect(2 / 7, 3 / 7, 2 / 7, 2 / 7)}` },
    isDirected: true
  },
  hatching: {
    length: 0.32,
    cells: [{ line: "M0 1L.32 0" }],
    corner: { line: "M0 .34L.34 0M0 .67L.67 0M0 1L1 0M.34 1L1 .34M.67 1L1 .67" },
    edges: ["outer", "inner"]
  },
  crosshatch: {
    length: 0.4,
    cells: [{ line: "M0 1L.4 0M0 0L.4 1" }],
    corner: { line: "M0 .5L.5 0M0 1L1 0M.5 1L1 .5M.5 0L1 .5M0 0L1 1M0 .5L.5 1" },
    edges: ["outer", "inner"]
  },
  patches: {
    length: 7.2,
    cells: [{ line: getPatches([0, 1.9, 2.5, 4.4, 5.3, 7.2], [0, 1.1, 3.4, 3.7, 6.1, 7.2]) }],
    corner: { line: "M0 .34L.34 0M0 .67L.67 0M0 1L1 0M.34 1L1 .34M.67 1L1 .67" },
    edges: ["outer", "inner"]
  },
  rope: {
    length: 0.75,
    cells: [{ fill: rect(0, 0, 0.75, 1), line: "M0 1C.45 1 .3 0 .75 0" }],
    corner: BOXED_DIAMOND,
    edges: ["outer", "inner"]
  },
  braid: {
    length: 1,
    cells: [crossing(braidStrand(1), braidStrand(-1)), crossing(braidStrand(-1), braidStrand(1))],
    corner: BOXED_DIAMOND
  },
  weave: { length: 1, cells: [FrameKnots.get({ columns: 1, rows: 2, isOpen: true })], corner: KNOT_TILE },
  knots: {
    length: 1,
    cells: [
      FrameKnots.get({ columns: 5, rows: 2, breaks: [[5, 2, "along"]] }),
      FrameKnots.get({ columns: 4, rows: 2 }),
      FrameKnots.get({
        columns: 5,
        rows: 2,
        breaks: [
          [3, 2, "across"],
          [7, 2, "across"]
        ]
      }),
      FrameKnots.get({ columns: 4, rows: 2 })
    ],
    corner: KNOT_TILE
  },
  knotPanels: {
    length: 1.1,
    cells: [{ shape: diamond(0.55, 0.5, 0.2, 0.4) }, getPanel(FrameKnots.get({ columns: 6, rows: 2, height: 0.7 }))],
    corner: { shape: diamond(0.5, 0.5, 0.2, 0.4) }
  },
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
  vine: {
    length: 2.4,
    cells: [
      {
        shape: `${turnLeaf(0.62, 0.44, 0.5)}${turnLeaf(1.8, 0.56, 0)}${turnLeaf(1.24, 0.42, 0.13, 0.62)}`,
        accent: `${ellipse(0.2, 0.2, 0.08)}${ellipse(1.02, 0.86, 0.07)}${ellipse(1.42, 0.86, 0.09)}${ellipse(2.2, 0.8, 0.08)}${ellipse(2.26, 0.2, 0.06)}`,
        line: "M0 .5C.25 .5 .3 .22 .62 .22C.95 .22 .95 .78 1.8 .78C2.1 .78 2.15 .5 2.4 .5M.62 .22L.62 .44M1.8 .78L1.8 .56M1.02 .5L1.24 .42M.36 .34L.2 .28M1.3 .7L1.42 .77M2.15 .62L2.2 .72"
      }
    ],
    corner: { shape: petals(0.5, 0.5, 4, 0.44, 0.14), accent: ellipse(0.5, 0.5, 0.12) },
    isDirected: true
  },
  fans: {
    length: 1.7,
    cells: [{ shape: getFan(0.85, 1, 0.94), accent: "M.63 1C.63 .72 1.07 .72 1.07 1Z" }],
    corner: { shape: "M0 1L0 0L1 0Z", accent: "M1 0L1 1L0 1Z" },
    edges: ["inner"]
  },
  // tesserae: # is the first color, o the second
  tiles: {
    length: 1,
    cells: [
      getTiles(
        "..ooo.......",
        ".o###o....##",
        "o##.##o..##o",
        "##.o.##o##o.",
        "o##.##o##o..",
        ".o###o.##...",
        "..ooo......."
      )
    ],
    corner: getTiles("#######", "#ooooo#", "#o.#.o#", "#o###o#", "#o.#.o#", "#ooooo#", "#######")
  },
  tilesTriangles: {
    length: 1,
    cells: [getStair()],
    corner: getTiles("#######", "#ooooo#", "#o.#.o#", "#o###o#", "#o.#.o#", "#ooooo#", "#######")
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
  starsCircles: {
    length: 1.3,
    cells: [
      { shape: star(0.65, 0.54, 5, 0.42, 0.17) },
      { shape: ring(0.65, 0.5, 0.4, 0.27), accent: ellipse(0.65, 0.5, 0.15) },
      { shape: `${diamond(0.65, 0.5, 0.4)}${diamond(0.65, 0.5, -0.22, 0.22)}`, accent: diamond(0.65, 0.5, 0.11) },
      { shape: ring(0.65, 0.5, 0.4, 0.27), accent: ellipse(0.65, 0.5, 0.15) }
    ],
    corner: { shape: star(0.48, 0.52, 5, 0.42, 0.17, 0.125) },
    isRigid: true
  },
  flowersStars: {
    length: 1.3,
    cells: [
      { shape: petals(0.65, 0.5, 6, 0.42, 0.16), accent: ellipse(0.65, 0.5, 0.12) },
      { length: 1.1, accent: star(0.55, 0.5, 8, 0.24, 0.09) }
    ],
    corner: { shape: petals(0.5, 0.5, 6, 0.42, 0.16), accent: ellipse(0.5, 0.5, 0.12) },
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

const ORNAMENTS: Record<OrnamentId, Ornament> = {
  plain: {},
  diamond: { shape: poly([0.5, 0.05], [0.95, 0.5], [0.5, 0.95], [0.05, 0.5]), line: ellipse(0.5, 0.5, 0.14) },
  star: { shape: star(0.5, 0.5, 4, 0.5, 0.13), line: star(0.5, 0.5, 4, 0.34, 0.16, 0.125) },
  sun: { shape: star(0.5, 0.5, 12, 0.5, 0.3), line: ellipse(0.5, 0.5, 0.2) },
  flower: { shape: petals(0.5, 0.5, 8, 0.48, 0.24), line: ellipse(0.5, 0.5, 0.13) },
  weave: KNOT_TILE,
  boss: { shape: ellipse(0.5, 0.5, 0.46), line: `${ellipse(0.5, 0.5, 0.32)}${ellipse(0.5, 0.5, 0.12)}` },
  flourish: { line: `${CURL}${mapPathPoints(CURL, ([x, y]) => [y, x])}`, isInside: true }
};

/** What an ornament stands on */
const PLATES: Record<PlateId, Cell> = {
  square: { shape: rect(0, 0, 1, 1), line: rect(0.08, 0.08, 0.84, 0.84) },
  disc: { shape: ellipse(0.5, 0.5, 0.5), line: ellipse(0.5, 0.5, 0.43) }
};

class FrameMotifsModule {
  /** The pattern of a band; the runes spell the given text */
  get(id: MotifId, text = ""): Motif {
    if (id === "runes") return { length: 0.85, cells: FrameRunes.spell(text), corner: BOXED_DIAMOND, isRigid: true };
    return MOTIFS[id];
  }

  getOrnament(id: OrnamentId): Ornament {
    return ORNAMENTS[id];
  }

  getPlate(id: PlateId): Cell {
    return PLATES[id];
  }
}

export const FrameMotifs = new FrameMotifsModule();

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

/** A rectangular ring */
function frame(x: number, y: number, width: number, height: number, side: number): string {
  return rect(x, y, width, height) + hole(x + side, y + side, width - side * 2, height - side * 2);
}

/** A negative radius winds it the other way, to cut it out of the shape around it */
function diamond(cx: number, cy: number, rx: number, ry = Math.abs(rx)): string {
  return poly([cx - rx, cy], [cx, cy - ry], [cx + rx, cy], [cx, cy + ry]);
}

function ring(cx: number, cy: number, outer: number, inner: number): string {
  return ellipse(cx, cy, outer) + mapPathPoints(ellipse(0, 0, inner), ([x, y]) => [rn(cx - x, 3), rn(cy + y, 3)]);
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

/** The lit part of a moon: 1 is full, 0.5 is a half; a negative one is lit on the other side */
function moon(cx: number, cy: number, radius: number, phase: number): string {
  const [side, bulge] = [Math.sign(phase), 1 - 2 * Math.abs(phase)]; // how far the shadow's edge is off the middle
  const at = (x: number, y: number) => `${rn(cx + side * x * radius, 3)} ${rn(cy + y * radius, 3)}`;
  const half = (x: number, from: 1 | -1) =>
    `C${at(x * 0.5523, from)} ${at(x, from * 0.5523)} ${at(x, 0)}C${at(x, -from * 0.5523)} ${at(x * 0.5523, -from)} ${at(0, -from)}`;
  return `M${at(0, -1)}${half(1, -1)}${half(bulge, 1)}Z`;
}

function snowflake(cx: number, cy: number, radius: number): string {
  return repeat(6, i => {
    const at = (share: number, turn = 0) => polar(cx, cy, radius * share, i / 6 + turn);
    return line([at(0), at(1)]) + line([at(0.92, 0.055), at(0.55), at(0.92, -0.055)]);
  });
}

/** Patches of parallel strokes between slanted borders, given by their places on both edges: down the band and along it in turn */
function getPatches(tops: number[], bottoms: number[]): string {
  const strokes = 7;
  const mid = (a: number, b: number, i: number) => a + ((b - a) * i) / strokes;
  return tops
    .slice(1)
    .map((top, patch) => {
      const [left, right, foot, heel]: XY[] = [
        [tops[patch], 0],
        [top, 0],
        [bottoms[patch], 1],
        [bottoms[patch + 1], 1]
      ];
      const border = line([right, heel]);
      if (patch % 2)
        return (
          border +
          repeat(strokes, i =>
            line([
              [mid(left[0], foot[0], i), i / strokes],
              [mid(right[0], heel[0], i), i / strokes]
            ])
          )
        );
      return (
        border +
        repeat(strokes, i =>
          line([
            [mid(left[0], right[0], i), 0],
            [mid(foot[0], heel[0], i), 1]
          ])
        )
      );
    })
    .join("");
}

/** A knot set apart from what is next to it */
function getPanel({ length = 1, fill = "", line = "" }: Cell): Cell {
  const [move, margin] = [(path: string) => mapPathPoints(path, ([x, y]) => [rn(x + 0.15, 3), y]), 0.15];
  return { length: length + margin * 2, fill: move(fill), line: move(line) };
}

/** An unbroken line through the crossings of a grid, as wide as its gaps; column 0 ends the cell before */
function getMeander(...points: XY[]): string {
  const width = 1 / 7;
  const place = ([column, row]: XY): XY => [column * 2 * width - width, row * 2 * width];
  return points
    .slice(1)
    .map((point, i) => {
      const [[x0, y0], [x1, y1]] = [place(points[i]), place(point)];
      const x = Math.max(Math.min(x0, x1), 0);
      return rect(x, Math.min(y0, y1), Math.max(x0, x1) + width - x, Math.abs(y1 - y0) + width);
    })
    .join("");
}

function repeat(count: number, get: (i: number) => string): string {
  return Array.from({ length: count }, (_, i) => get(i)).join("");
}

/** A picture laid out in small square stones: # is the first color, o the second, a dot is the ground */
function getTiles(...rows: string[]): Cell {
  const size = 1 / rows.length;
  const columns = rows[0].length;
  const stones = (color: string) =>
    rows
      .flatMap((row, y) => Array.from(row, (stone, x) => (stone === color ? rect(x * size, y * size, size, size) : "")))
      .join("");
  const joints = [
    repeat(rows.length + 1, y =>
      line([
        [0, y * size],
        [columns * size, y * size]
      ])
    ),
    repeat(columns + 1, x =>
      line([
        [x * size, 0],
        [x * size, 1]
      ])
    )
  ];
  return { length: columns * size, fill: stones("#"), accent: stones("o"), line: joints.join("") };
}

/** The crowstep: triangles in steps, set head to head */
function getStair(): Cell {
  return getTiles("#######.", ".#####..", "..###..o", "...#..oo", "..###..o", ".#####..", "#######.");
}

/** Rays opening from the band's inner edge */
function getFan(cx: number, cy: number, radius: number): string {
  const rays = 7;
  return repeat(rays, i => {
    const [from, to] = [(i + 0.12) / rays / 2 - 0.25, (i + 0.88) / rays / 2 - 0.25];
    const reach = radius * (i % 2 ? 0.86 : 1);
    return poly(
      polar(cx, cy, radius * 0.34, from),
      polar(cx, cy, reach, from),
      polar(cx, cy, reach, to),
      polar(cx, cy, radius * 0.34, to)
    );
  });
}

/** A vine leaf on its stem's end, turned by a share of a full turn */
function turnLeaf(x: number, y: number, turn: number, scale = 1): string {
  const [sin, cos] = [Math.sin(turn * Math.PI * 2) * scale, Math.cos(turn * Math.PI * 2) * scale];
  return mapPathPoints(LEAF, ([u, v]) => [rn(x + u * cos - v * sin, 3), rn(y + u * sin + v * cos, 3)]);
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

/** Two strands of a weave where one passes over the other: the lower is cut short on both sides of the upper */
function crossing(over: Strand, under: Strand): Cell {
  const [steps, half, gap] = [32, 0.13, 0.07];
  const places = Array.from({ length: steps + 1 }, (_, i) => i / steps);
  const upper = places.map(over);
  const isCovered = ([x, y]: XY) => upper.some(([a, b]) => Math.hypot(a - x, b - y) < half + gap);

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
