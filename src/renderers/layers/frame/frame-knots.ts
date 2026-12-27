// Celtic knotwork: a plait on a grid, whose strands turn back at the band's edges and at the breaks set inside it
import { rn } from "@/utils/number-utils";
import type { Cell } from "./frame-motifs";

type XY = [number, number];
type Wall = "across" | "along"; // the strands turn back to the left and right of it, or above and below
type Break = [column: number, row: number, wall: Wall]; // in half steps of the grid; column + row is odd

const HALF = 0.33; // of a strand's width; two strands side by side are 1.41 apart
const GAP = 0.09; // between a strand and the one that passes under it
const BEND = 0.16; // how sharp a strand turns: 0 is a right angle

type Knot = {
  columns: number;
  rows: number;
  breaks?: Break[];
  isOpen?: boolean; // the strands go on into the next cell
  height?: number; // of the band, taken by the knot
};

/** A panel of knotwork `rows` strands high; it is as long as its grid is at an even step */
export function getKnot({ columns, rows, breaks = [], isOpen = false, height = 0.92 }: Knot): Cell {
  const step = height / (rows * 2);
  const top = (1 - height) / 2;
  const walls = new Map(breaks.map(([x, y, wall]) => [`${x} ${y}`, wall]));
  const [right, bottom] = [columns * 2, rows * 2];
  const wallAt = (x: number, y: number): Wall | undefined => {
    if (y === 0 || y === bottom) return "along";
    if (!isOpen && (x === 0 || x === right)) return "across";
    return walls.get(`${x} ${y}`);
  };

  const isInside = ([x, y]: XY) => y > -0.01 && y < bottom + 0.01 && x > -0.01 && x < right + 0.01;
  let [fill, line] = ["", ""];
  const add = (x: number, y: number, middle: XY[]) => {
    const course = middle.map(([a, b]): XY => [x + a, y + b]);
    if (!course.every(isInside)) return;
    const sides = [-HALF, HALF].map(offset =>
      getSide(course, offset).map(([a, b]): XY => [rn(a * step, 3), rn(top + b * step, 3)])
    );
    fill += `${toPath([...sides[0], ...[...sides[1]].reverse()])}Z`;
    line += sides.map(toPath).join("");
  };

  for (let x = 0; x <= right; x++) {
    for (let y = 1 - (x % 2); y <= bottom; y += 2) {
      const wall = wallAt(x, y);
      const pieces = wall ? TURNS[wall] : CROSSINGS[x % 2];
      for (const piece of pieces) add(x, y, piece);
    }
  }
  return { length: right * step, fill, line };
}

const CUT = (HALF + GAP) / Math.SQRT2;
const mirror = (points: XY[]): XY[] => points.map(([x, y]) => [x, -y]);
const HALVES = (inner: number): XY[][] => [
  [
    [-0.5, -0.5],
    [-inner, -inner]
  ],
  [
    [inner, inner],
    [0.5, 0.5]
  ]
];
const [OVER, UNDER] = [HALVES(0), HALVES(CUT)]; // in halves, as the end of a cell may part them
/** Which strand is on top takes turns, so each goes over one and under the next */
const CROSSINGS: XY[][][] = [
  [...OVER, ...UNDER.map(mirror)],
  [...OVER.map(mirror), ...UNDER]
];

const TURN_ABOVE: XY[] = Array.from({ length: 7 }, (_, i) => {
  const t = i / 6;
  const [a, b, c, d] = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
  const near = BEND - 0.5;
  return [-0.5 * a + near * b - near * c + 0.5 * d, -0.5 * (a + d) + near * (b + c)];
});
const TURNS: Record<Wall, XY[][]> = {
  along: [TURN_ABOVE, mirror(TURN_ABOVE)],
  across: [TURN_ABOVE, mirror(TURN_ABOVE)].map(points => points.map(([x, y]) => [y, x]))
};

/** One edge of a strand; its ends keep to the diagonals of the grid, so the pieces meet */
function getSide(course: XY[], offset: number): XY[] {
  return course.map(([x, y], i) => {
    const [from, to] = [course[Math.max(i - 1, 0)], course[Math.min(i + 1, course.length - 1)]];
    let [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    if (i === 0 || i === course.length - 1) [dx, dy] = [Math.sign(dx), Math.sign(dy)];
    const share = offset / Math.hypot(dx, dy);
    return [x - dy * share, y + dx * share];
  });
}

const toPath = (points: XY[]) => `M${points.map(point => point.join(" ")).join("L")}`;
