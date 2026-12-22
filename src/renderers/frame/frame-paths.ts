// The markup of a frame's lines and patterns. A pattern comes as one path of its fills and one of its lines,
// however many cells it repeats: no <pattern> or <use> an export would have to carry
import { BOXED_DIAMOND, type Cell, FULL_CELL, type Motif } from "@/data/frame-motifs";
import type { FRAME_LINES } from "@/data/style-choices";
import type { Point } from "@/types/global";
import { rn } from "@/utils/number-utils";
import { mapPathPoints } from "@/utils/path-utils";
import type { FrameOutline, Run } from "./frame-outline";

type LineStyle = { type: keyof typeof FRAME_LINES; width: number };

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

export function getLines(outline: FrameOutline, inset: number, { type, width }: LineStyle): string {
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
  private fills = "";
  private lines = "";

  add({ shape = "", fill = "", line = "" }: Cell, at: (u: number, v: number) => Point): void {
    const place = (path: string) =>
      mapPathPoints(path, ([u, v]) => {
        const [x, y] = at(u, v);
        return [rn(x, 2), rn(y, 2)];
      });
    this.fills += place(shape + fill);
    this.lines += place(shape + line);
  }

  addLine(path: string): void {
    this.lines += path;
  }

  toString(): string {
    const fills = this.fills && `<path d="${this.fills}" fill-rule="nonzero" stroke="none"/>`;
    const lines = this.lines && `<path d="${this.lines}" fill="none"/>`;
    return fills + lines;
  }
}

/** Where a pattern goes: a strip of the ring; a flipped one has the outer edge of its cells on the inside */
type Strip = { inset: number; width: number; length: number; isFlipped: boolean };

export function getPattern(outline: FrameOutline, motif: Motif, { inset, width, length, isFlipped }: Strip): string {
  const paths = new CellPaths();
  const { runs, joints } = outline.ring(inset, inset + width);
  const across = (v: number) => (isFlipped ? 1 - v : v);

  const isFlowing = !joints.length; // the runs go smoothly round the corners, so their patterns have to meet
  for (const run of runs) {
    const cellLength = motif.length * width * length;
    const count = fitCount(run.length / cellLength, motif, isFlowing);
    const step = run.length / count;
    const share = motif.isRigid ? (motif.length * width) / step : 1; // of the step, taken by the figure

    for (let i = 0; i < count; i++) {
      const isTurned = motif.isDirected && isMirrored(i, count, run, isFlowing);
      paths.add(motif.cells[i % motif.cells.length], (u, v) => {
        const along = 0.5 + (u / motif.length - 0.5) * share;
        return run.at((i + (isTurned ? 1 - along : along)) * step, across(v));
      });
    }
  }

  const corner = motif.corner ?? BOXED_DIAMOND;
  const wedge = corner.fill ? FULL_CELL : {};
  for (const joint of joints) {
    paths.add(joint.isSquare ? corner : wedge, (u, v) => (isFlipped ? joint.at(v, u) : joint.at(u, v)));
  }

  for (const edge of motif.edges ?? []) paths.addLine(outline.path(inset + across(edge === "outer" ? 0 : 1) * width));
  return String(paths);
}

/** The whole number of cells nearest to the wanted one that starts and ends a run as the motif needs */
function fitCount(wanted: number, { cells, isDirected, isRigid }: Motif, isFlowing: boolean): number {
  const slack = isRigid ? 0.2 : 0.5; // a figure is spaced out rather than squeezed
  if (wanted < 1 - slack) return 0;
  const every = isDirected ? 2 : cells.length; // the halves of a directed run mirror each other
  const last = isDirected || (isFlowing && !isRigid) ? 0 : 1; // the first cell once more, to end as it starts
  return Math.max(Math.floor((wanted - last) / every + slack), last ? 0 : 1) * every + last;
}

/** A directed pattern runs from the middle of each side to its ends; through a smooth corner it goes on to the middle */
function isMirrored(i: number, count: number, { isCorner }: Run, isFlowing: boolean): boolean {
  const isFirstHalf = i < count / 2;
  return isCorner && isFlowing ? !isFirstHalf : isFirstHalf;
}
