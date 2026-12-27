// The markup of a frame's lines and patterns. A pattern comes as a path of its fills, one per color, and one of its lines,
// however many cells it repeats: no <pattern> or <use> an export would have to carry
import Alea from "alea";
import type { FRAME_TITLE_LINES } from "@/data/style-choices";
import type { Point } from "@/types/global";
import { minmax, rn } from "@/utils/number-utils";
import { mapPathPoints } from "@/utils/path-utils";
import { BOXED_DIAMOND, type Cell, FULL_CELL, type Motif } from "./frame-motifs";
import type { FrameOutline, Outline, Run } from "./frame-outline";

type LineStyle = { type: keyof typeof FRAME_TITLE_LINES; width: number };

/** Where a pattern goes: a strip of the ring; a flipped one has the outer edge of its cells on the inside */
type Strip = { inset: number; width: number; length: number; gap: number; isFlipped?: boolean };

const SHADES = 12; // of a shaded strip

/** The strokes of a line type, [start, width] in shares of its whole width */
const STROKES: Record<LineStyle["type"], [number, number][]> = {
  none: [],
  single: [[0, 1]],
  double: [
    [0, 0.25],
    [0.75, 0.25]
  ],
  triple: [
    [0, 0.2],
    [0.4, 0.2],
    [0.8, 0.2]
  ],
  thickThin: [
    [0, 0.6],
    [0.82, 0.18]
  ],
  thinThick: [
    [0, 0.18],
    [0.4, 0.6]
  ],
  thinThickThin: [
    [0, 0.14],
    [0.3, 0.4],
    [0.86, 0.14]
  ]
};

export function getLines(outline: Outline, inset: number, { type, width }: LineStyle): string {
  return STROKES[type]
    .map(([start, share]) => {
      const path = outline.path(inset + (start + share / 2) * width);
      return `<path d="${path}" fill="none" stroke-width="${rn(share * width, 2)}"/>`;
    })
    .join("");
}

/** A flat color; a path inside another one is cut out of it */
export function getGround(path: string, color: string, opacity: number): string {
  if (!opacity) return "";
  return `<path d="${path}" fill="${color}" fill-opacity="${opacity}" fill-rule="evenodd" stroke="none"/>`;
}

/** Collects cells put in their places */
export class CellPaths {
  fills = "";
  accents = "";
  lines = "";

  add({ shape = "", fill = "", accent = "", line = "" }: Cell, at: (u: number, v: number) => Point): void {
    const place = (path: string) =>
      mapPathPoints(path, ([u, v]) => {
        const [x, y] = at(u, v);
        return [rn(x, 2), rn(y, 2)];
      });
    this.fills += place(shape + fill);
    this.accents += place(accent);
    this.lines += place(shape + accent + line);
  }

  getMarkup(accent = "none"): string {
    const { fills, accents, lines } = this;
    return [
      fills && `<path d="${fills}" fill-rule="nonzero" stroke="none"/>`,
      accents && `<path d="${accents}" fill="${accent}" fill-rule="nonzero" stroke="none"/>`,
      lines && `<path d="${lines}" fill="none"/>`
    ].join("");
  }
}

export function getPattern(outline: FrameOutline, motif: Motif, strip: Strip): CellPaths {
  const { inset, width, length, gap, isFlipped } = strip;
  const paths = new CellPaths();
  const ring = outline.ring(inset, inset + width);
  const runs = gap ? ring.runs.filter(({ isCorner }) => !isCorner).map(run => shorten(run, gap)) : ring.runs;
  const joints = gap ? [] : ring.joints;
  const across = (v: number) => (isFlipped ? 1 - v : v);

  const isFlowing = !joints.length && !gap; // the runs go smoothly round the corners, so their patterns have to meet
  const lengths = motif.cells.map(cell => cell.length ?? motif.length);
  for (const run of runs) {
    const { count, stretch } = fitCells(run.length / (width * length), lengths, motif, isFlowing);
    const share = motif.isRigid ? 1 / (length * stretch) : 1; // of its room, taken by the figure

    let start = 0;
    for (let i = 0; i < count; i++) {
      const size = lengths[i % lengths.length];
      const room = size * width * length * stretch;
      const isTurned = motif.isDirected && isMirrored(i, count, run, isFlowing);
      const from = start;
      paths.add(motif.cells[i % lengths.length], (u, v) => {
        const along = 0.5 + (u / size - 0.5) * share;
        return run.at(from + (isTurned ? 1 - along : along) * room, across(v));
      });
      start += room;
    }
  }

  const corner = motif.corner ?? BOXED_DIAMOND;
  const wedge = corner.fill ? FULL_CELL : {};
  for (const joint of joints) {
    paths.add(joint.isSquare ? corner : wedge, (u, v) => (isFlipped ? joint.at(v, u) : joint.at(u, v)));
  }

  const edges = (motif.edges ?? []).map(edge => across(edge === "outer" ? 0 : 1));
  if (!gap) paths.lines += edges.map(v => outline.path(inset + v * width)).join("");
  else if (edges.length)
    for (const run of runs) paths.add({ line: FULL_CELL.fill }, (u, v) => run.at(u * run.length, v));
  return paths;
}

const shorten = ({ length, isCorner, at }: Run, gap: number): Run => ({
  length: Math.max(length - gap * 2, 0),
  isCorner,
  at: (along, across) => at(along + gap, across)
});

/** The number of cells nearest to the wanted length that starts and ends a run as the motif needs, and their stretch */
function fitCells(wanted: number, lengths: number[], { isDirected, isRigid }: Motif, isFlowing: boolean) {
  const slack = isRigid ? 0.2 : 0.5; // a figure is spaced out rather than squeezed
  if (wanted / lengths[0] < 1 - slack) return { count: 0, stretch: 1 };
  const turns = isDirected ? 2 : 1; // the halves of a directed run mirror each other
  const round = lengths.reduce((sum, length) => sum + length, 0) * turns;
  const last = isDirected || (isFlowing && !isRigid) ? 0 : 1; // the first cell once more, to end as it starts
  const rounds = Math.max(Math.floor((wanted - lengths[0] * last) / round + slack), last ? 0 : 1);
  return { count: rounds * lengths.length * turns + last, stretch: wanted / (rounds * round + lengths[0] * last) };
}

/** A directed pattern runs from the middle of each side to its ends; through a smooth corner it goes on to the middle */
function isMirrored(i: number, count: number, { isCorner }: Run, isFlowing: boolean): boolean {
  const isFirstHalf = i < count / 2;
  return isCorner && isFlowing ? !isFirstHalf : isFirstHalf;
}

/** Light along the middle of a strip and shadow at its edges, as on a round bar; kept to a shape if there is one */
export function getShading(outline: FrameOutline, { inset, width }: Strip, power: number, shape: string, id: string) {
  if (!power) return "";
  const rings = Array.from({ length: SHADES }, (_, i) => {
    const light = Math.cos(((i + 0.5) / SHADES - 0.42) * Math.PI * 1.7);
    const path = outline.path(inset + (i / SHADES) * width) + outline.path(inset + ((i + 1) / SHADES) * width);
    return getGround(path, light > 0 ? "#ffffff" : "#000000", rn(Math.abs(light) * power * 0.8, 3));
  }).join("");
  if (!shape) return rings;
  return `<clipPath id="${id}"><path d="${shape}" clip-rule="nonzero"/></clipPath><g clip-path="url(#${id})">${rings}</g>`;
}

/** The torn edge of a sheet of paper within a strip: its outline, the same for the same size, and the cracks from it */
export function getTornEdge(outline: FrameOutline, inset: number, width: number): { edge: string; cracks: string } {
  const random = Alea("torn paper");
  const { runs } = outline.ring(inset, inset + width);
  const cracks: string[] = [];
  let drift = 0.3;
  const points = runs.flatMap(run => {
    const steps = Math.max(Math.round(run.length / 4), 2);
    return Array.from({ length: steps }, (_, i) => {
      const along = ((i + random() * 0.8) / steps) * run.length;
      drift = minmax(drift + (random() - 0.5) * 0.24, 0.05, 0.6);
      const isRip = random() < 0.02;
      const depth = isRip ? 0.8 + random() * 0.2 : drift + (random() - 0.5) * 0.16;
      if (isRip || random() < 0.02) {
        const lean = (random() - 0.5) * width;
        const crack = [0, 0.4, 1].map(share => run.at(along + lean * share * random(), depth + share * 0.6));
        cracks.push(toLine(crack));
      }
      return run.at(along, depth);
    });
  });
  return { edge: `${toLine(points)}Z`, cracks: cracks.join("") };
}

const toLine = (points: Point[]) => `M${points.map(([x, y]) => `${rn(x, 2)} ${rn(y, 2)}`).join("L")}`;
