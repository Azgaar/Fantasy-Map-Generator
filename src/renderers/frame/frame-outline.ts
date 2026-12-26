// The outline of a frame or a title box at any inset, and the strips between two insets a pattern is laid along
import type { FRAME_CORNERS } from "@/data/style-choices";
import type { Point } from "@/types/global";
import { rn } from "@/utils/number-utils";

export type CornerShape = keyof typeof FRAME_CORNERS;

/** A strip of the ring between two insets: `at` maps a place along it and across it (0 is the outer edge) to a point */
export interface Run {
  length: number;
  isCorner: boolean; // a piece of a corner, not a whole side
  at: (along: number, across: number) => Point;
}

/** What two runs leave between them where they meet at an angle: a unit square, [1, 0] at its outer corner */
interface Joint {
  at: (u: number, v: number) => Point;
  isSquare: boolean; // or a wedge no figure fits in
}

/** Whatever has a closed path at any inset can have a line of any type along it */
export type Outline = { path(inset: number): string };

type Arc = { center: Point; turn: 1 | -1 }; // 1: clockwise, bulging out
type Edge = { from: Point; to: Point; isCorner?: boolean; arc?: Arc };

export class FrameOutline implements Outline {
  constructor(
    readonly x: number,
    readonly y: number,
    readonly width: number,
    readonly height: number,
    readonly shape: CornerShape,
    readonly size: number // of the corner cut at inset 0
  ) {}

  /** The closed path at an inset */
  path(inset: number): string {
    const edges = this.edges(inset);
    const steps = edges.map(({ from, to, arc }) => {
      if (!arc) return `L${rn(to[0], 2)} ${rn(to[1], 2)}`;
      const radius = rn(this.distance(from, arc.center), 2);
      return `A${radius} ${radius} 0 0 ${arc.turn > 0 ? 1 : 0} ${rn(to[0], 2)} ${rn(to[1], 2)}`;
    });
    return `M${rn(edges[0].from[0], 2)} ${rn(edges[0].from[1], 2)}${steps.join("")}Z`;
  }

  /** The runs and the joints of the ring between two insets */
  ring(outer: number, inner: number): { runs: Run[]; joints: Joint[] } {
    const outerEdges = this.edges(outer);
    const innerEdges = this.edges(inner);
    const depth = inner - outer;
    const runs = outerEdges.map((edge, i) =>
      edge.arc ? this.arcRun(edge, innerEdges[i]) : this.lineRun(edge, innerEdges[i], depth)
    );

    const joints = runs.flatMap((run, i) => {
      const next = runs[(i + 1) % runs.length];
      const [a0, a1, b0, b1] = [run.at(run.length, 0), run.at(run.length, 1), next.at(0, 0), next.at(0, 1)];
      if (this.distance(a0, b0) < 0.5 && this.distance(a1, b1) < 0.5) return []; // the runs flow into each other
      const isConvex = this.distance(a0, b0) > this.distance(a1, b1);
      const [from, to] = isConvex ? [a0, b0] : [a1, b1];
      const [corner, opposite] = [outerEdges[i].to, innerEdges[i].to];
      const share = this.distance(from, to) / this.distance(corner, opposite);
      return [{ at: this.bilinear([from, corner, to, opposite]), isSquare: share > 0.85 && share < 1.2 }];
    });
    return { runs, joints };
  }

  /** How far from both sides the middle of a corner lies at an inset */
  cornerMiddle(inset: number): number {
    const { shape, size } = this;
    if (shape === "round") return size - (size - inset) / Math.SQRT2;
    if (shape === "chamfered") return (size + inset * Math.SQRT2) / 2;
    if (shape === "notched") return size + inset;
    if (shape === "scalloped") return (size + inset) / Math.SQRT2;
    return inset;
  }

  /** A point given from the top left corner, turned to another one: 0 top left, 1 top right, 2 bottom right, 3 bottom left */
  place(corner: number, [a, b]: Point): Point {
    const { x, y, width, height } = this;
    if (corner === 1) return [x + width - b, y + a];
    if (corner === 2) return [x + width - a, y + height - b];
    if (corner === 3) return [x + b, y + height - a];
    return [x + a, y + b];
  }

  // clockwise from the left end of the top side
  private edges(inset: number): Edge[] {
    const corners = [1, 2, 3, 0].map(corner => this.corner(corner, inset));
    let from = this.corner(0, inset).at(-1)!.to;
    return corners.flatMap(steps => {
      const side: Edge = { from, to: steps[0].from };
      from = steps.at(-1)!.to;
      return steps.length === 1 && steps[0].from === steps[0].to ? [side] : [side, ...steps];
    });
  }

  // the corner's own edges, drawn for the top left one and turned into place
  private corner(corner: number, inset: number): Edge[] {
    const { size, shape } = this;
    const edge = (from: Point, to: Point, arc?: Arc): Edge => ({
      from: this.place(corner, from),
      to: this.place(corner, to),
      isCorner: true,
      arc: arc && { ...arc, center: this.place(corner, arc.center) }
    });

    if (shape === "chamfered") {
      const cut = size + inset * (Math.SQRT2 - 1);
      return [edge([inset, cut], [cut, inset])];
    }
    if (shape === "notched") {
      const cut = size + inset;
      return [edge([inset, cut], [cut, cut]), edge([cut, cut], [cut, inset])];
    }
    if (shape === "scalloped") {
      const cut = Math.sqrt((size + inset) ** 2 - inset ** 2);
      return [edge([inset, cut], [cut, inset], { center: [0, 0], turn: -1 })];
    }
    if (shape === "round" && size > inset) {
      return [edge([inset, size], [size, inset], { center: [size, size], turn: 1 })];
    }
    const point = this.place(corner, [inset, inset]);
    return [{ from: point, to: point }];
  }

  private lineRun(outer: Edge, inner: Edge, depth: number): Run {
    const full = this.distance(outer.from, outer.to) || 1;
    const [dx, dy] = [(outer.to[0] - outer.from[0]) / full, (outer.to[1] - outer.from[1]) / full];
    const along = ([x, y]: Point) => (x - outer.from[0]) * dx + (y - outer.from[1]) * dy;
    const start = Math.max(0, along(inner.from)); // where both edges have the run between them
    const length = Math.max(Math.min(full, along(inner.to)) - start, 0);
    return {
      length,
      isCorner: Boolean(outer.isCorner),
      at: (u, v) => [
        outer.from[0] + dx * (start + u) - dy * v * depth,
        outer.from[1] + dy * (start + u) + dx * v * depth
      ]
    };
  }

  private arcRun(outer: Edge, inner: Edge): Run {
    const { center, turn } = outer.arc!;
    const angle = ([x, y]: Point) => Math.atan2(y - center[1], x - center[0]);
    const origin = angle(outer.from);
    const passed = (point: Point) => {
      const swept = turn * (angle(point) - origin);
      return Math.atan2(Math.sin(swept), Math.cos(swept));
    };
    const [from, to] = [this.distance(outer.from, center), this.distance(inner.from, center)];
    const start = Math.max(0, passed(inner.from));
    const sweep = Math.max(Math.min(passed(outer.to), passed(inner.to)) - start, 0);
    const middle = (from + to) / 2;
    return {
      length: sweep * middle,
      isCorner: true,
      at: (u, v) => {
        const a = origin + turn * (start + u / middle);
        const radius = from + (to - from) * v;
        return [center[0] + Math.cos(a) * radius, center[1] + Math.sin(a) * radius];
      }
    };
  }

  private distance(a: Point, b: Point): number {
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  }

  private bilinear([a, b, c, d]: Point[]): Joint["at"] {
    return (u, v) => {
      const mix = (i: 0 | 1) => a[i] * (1 - u) * (1 - v) + b[i] * u * (1 - v) + c[i] * u * v + d[i] * (1 - u) * v;
      return [mix(0), mix(1)];
    };
  }
}

/** The outline of a polygon given clockwise */
export function getPolygon(points: Point[]): Outline {
  const normals = points.map(([x, y], i): Point => {
    const [nextX, nextY] = points[(i + 1) % points.length];
    const length = Math.hypot(nextX - x, nextY - y);
    return [(y - nextY) / length, (nextX - x) / length];
  });
  const place = (inset: number) =>
    points.map(([x, y], i) => {
      const [[ax, ay], [bx, by]] = [normals.at(i - 1)!, normals[i]];
      const reach = inset / (1 + ax * bx + ay * by);
      return `${rn(x + (ax + bx) * reach, 2)} ${rn(y + (ay + by) * reach, 2)}`;
    });
  return { path: inset => `M${place(inset).join("L")}Z` };
}
