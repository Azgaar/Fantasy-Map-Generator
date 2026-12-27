import { type CurveFactory, line } from "d3";
import polylabel from "polylabel";
import type { Vertices } from "@/model/graph/voronoi";
import type { Point } from "@/types/global";
import type { PackedGraph } from "../types/packed-graph";
import { FlatQueue } from "./flat-queue";
import { log } from "./logger";
import { rn } from "./number-utils";

/**
 * Generates SVG path data for filling a shape defined by a chain of vertices.
 * @param {object} vertices - The vertices object containing positions.
 * @param {number[]} vertexChain - An array of vertex IDs defining the shape.
 * @returns {string} SVG path data for the filled shape.
 */
const getFillPath = (vertices: Vertices, vertexChain: number[]): string => {
  const points = vertexChain.map(vertexId => vertices.p[vertexId]);
  const firstPoint = points.shift();
  return `M${firstPoint} L${points.join(" ")} Z`;
};

/**
 * Generates SVG path data for borders based on a chain of vertices and a discontinuation condition.
 * @param {object} vertices - The vertices object containing positions.
 * @param {number[]} vertexChain - An array of vertex IDs defining the border.
 * @param {(vertexId: number) => boolean} discontinue - A function that determines if the path should discontinue at a vertex.
 * @returns {string} SVG path data for the border.
 */
const getBorderPath = (
  vertices: Vertices,
  vertexChain: number[],
  discontinue: (vertexId: number) => boolean
): string => {
  let discontinued = true;
  let lastOperation = "";
  const path = vertexChain.map(vertexId => {
    if (discontinue(vertexId)) {
      discontinued = true;
      return "";
    }

    const operation = discontinued ? "M" : "L";
    discontinued = false;
    lastOperation = operation;

    const command = operation === "L" && operation === lastOperation ? "" : operation;
    return ` ${command}${vertices.p[vertexId]}`;
  });

  return path.join("").trim();
};

/**
 * Restores the path from exit to start using the 'from' mapping.
 * @param {number} exit - The ID of the exit cell.
 * @param {number} start - The ID of the starting cell.
 * @param {number[]} from - An array mapping each cell ID to the cell ID it came from.
 * @returns {number[]} An array of cell IDs representing the path from start to exit.
 */
const restorePath = (exit: number, start: number, from: number[]): number[] => {
  const pathCells: number[] = [];

  let current = exit;
  let prev = exit;

  while (current !== start) {
    pathCells.push(current);
    prev = from[current];
    current = prev;
  }

  pathCells.push(current);

  return pathCells.reverse();
};

/** both the grid and the packed graph are valid inputs, only the fields below are used */
type IsolineGraph = {
  cells: {
    i: Iterable<number> & ArrayLike<number>;
    c: number[][];
    v: number[][];
    f: ArrayLike<number>;
    h: ArrayLike<number>;
    b: ArrayLike<number | boolean>;
  };
  vertices: Vertices;
  features: { type: string; shoreline?: number[] }[];
};

/** Vertex rings around the areas of same-type cells: outlines and holes. Inner lakes make no hole */
const traceRings = (
  { cells, vertices, features }: IsolineGraph,
  cellIds: Iterable<number>,
  getType: (cellId: number) => string | number | null
): { type: string | number; ring: number[] }[] => {
  const rings: { type: string | number; ring: number[] }[] = [];
  const traced = new Uint8Array(vertices.c.length * 3); // per vertex and each of its three cells

  for (const cellId of cellIds) {
    const type = getType(cellId);
    if (!type) continue;

    const ofSameType = (cellId: number) => getType(cellId) === type;
    const ofDifferentType = (cellId: number) => getType(cellId) !== type;
    if (!cells.c[cellId].some(ofDifferentType)) continue;

    for (const startingVertex of cells.v[cellId]) {
      const vertexCells = vertices.c[startingVertex];
      if (traced[startingVertex * 3 + vertexCells.indexOf(cellId)]) continue;

      const outerCell = vertexCells.find(ofDifferentType);
      if (outerCell === undefined) continue;

      // cells beyond the map edge have no feature, grid features have no shoreline
      const feature = features[cells.f[outerCell]];
      if (feature?.type === "lake" && feature.shoreline?.every(ofSameType)) continue;

      const ring = connectVertices({ vertices, startingVertex, ofSameType, closeRing: true });
      for (const vertex of ring) {
        vertices.c[vertex].forEach((cellId, index) => {
          if (ofSameType(cellId)) traced[vertex * 3 + index] = 1;
        });
      }
      if (ring.length >= 3) rings.push({ type, ring });
    }
  }

  return rings;
};

/**
 * Returns isolines (borders) for different types of cells in the graph.
 * @param {object} graph - The graph object containing cells and vertices.
 * @param {(cellId: number) => string | number} getType - A function that returns the type of a cell given its ID.
 * @param {object} [options] - Options to specify which isoline formats to generate.
 * @param {boolean} [options.polygons=false] - Whether to generate polygons for each type.
 * @param {boolean} [options.fill=false] - Whether to generate fill paths for each type.
 * @param {boolean} [options.halo=false] - Whether to generate halo paths for each type.
 * @param {boolean} [options.waterGap=false] - Whether to generate water gap paths for each type.
 * @returns {object} An object containing isolines for each type based on the specified options.
 */
export const getIsolines = (
  graph: IsolineGraph,
  getType: (cellId: number) => string | number | null,
  options: {
    polygons?: boolean;
    fill?: boolean;
    halo?: boolean;
    waterGap?: boolean;
  } = {
    polygons: false,
    fill: false,
    halo: false,
    waterGap: false
  }
): Isolines => {
  const { cells, vertices } = graph;
  const isolines: Isolines = {};
  for (const { type, ring } of traceRings(graph, cells.i, getType)) {
    addIsolineTo(type, vertices, ring, isolines, options);
  }

  return isolines;

  function addIsolineTo(
    type: string | number,
    vertices: Vertices,
    vertexChain: number[],
    isolines: Isolines,
    options: {
      polygons?: boolean;
      fill?: boolean;
      halo?: boolean;
      waterGap?: boolean;
    }
  ): void {
    if (!isolines[type]) isolines[type] = {};

    if (options.polygons) {
      if (!isolines[type].polygons) isolines[type].polygons = [];
      isolines[type].polygons.push(vertexChain.map(vertexId => vertices.p[vertexId]));
    }

    if (options.fill) {
      if (!isolines[type].fill) isolines[type].fill = "";
      isolines[type].fill = isolines[type].fill + getFillPath(vertices, vertexChain);
    }

    if (options.waterGap) {
      if (!isolines[type].waterGap) isolines[type].waterGap = "";
      const isLandVertex = (vertexId: number): boolean => vertices.c[vertexId].every((i: number) => cells.h[i] >= 20);
      isolines[type].waterGap = isolines[type].waterGap + getBorderPath(vertices, vertexChain, isLandVertex);
    }

    if (options.halo) {
      if (!isolines[type].halo) isolines[type].halo = "";
      const isBorderVertex = (vertexId: number): boolean => vertices.c[vertexId].some((i: number) => cells.b[i]);
      isolines[type].halo = isolines[type].halo + getBorderPath(vertices, vertexChain, isBorderVertex);
    }
  }
};

type Isolines = Record<string, { polygons?: Point[][]; fill?: string; halo?: string; waterGap?: string }>;

/**
 * Generates SVG path data for the border of a shape defined by a chain of vertices.
 * @param {number[]} cellsArray - An array of cell IDs defining the shape.
 * @param {object} packedGraph - The packed graph object containing cells and vertices.
 * @returns {string} SVG path data for the border of the shape.
 */
export const getVertexPath = (cellsArray: number[], packedGraph: PackedGraph = {} as PackedGraph): string => {
  const cellsSet = new Set(cellsArray);
  const rings = traceRings(packedGraph, cellsArray, cellId => (cellsSet.has(cellId) ? 1 : 0));
  return rings.map(({ ring }) => getFillPath(packedGraph.vertices, ring)).join("");
};

/**
 * Finds the poles of inaccessibility for each type of cell in the graph.
 * @param {object} graph - The graph object containing cells and vertices.
 * @param {(cellId: number) => any} getType - A function that returns the type of a cell given its ID.
 * @returns {object} An object mapping each type to its pole of inaccessibility coordinates [x, y].
 */
export const getPolesOfInaccessibility = (
  graph: PackedGraph,
  getType: (cellId: number) => string | number
): Record<string, [number, number]> => {
  const isolines = getIsolines(graph, getType, { polygons: true });

  const poles = Object.entries(isolines).map(([id, isoline]) => {
    const multiPolygon = isoline.polygons?.sort((a, b) => b.length - a.length) || [];
    const [x, y] = polylabel(multiPolygon, 20);
    return [id, [rn(x), rn(y)]];
  });

  return Object.fromEntries(poles);
};

/**
 * Connects vertices to form a closed path based on cell type.
 * @param {object} options - Options for connecting vertices.
 * @param {object} options.vertices - The vertices object containing connections.
 * @param {number} options.startingVertex - The ID of the starting vertex.
 * @param {(cellId: number) => boolean} options.ofSameType - A function that checks if a cell is of the same type.
 * @param {boolean} [options.closeRing=false] - Whether to close the path into a ring.
 * @returns {number[]} An array of vertex IDs forming the connected path.
 */
export const connectVertices = ({
  vertices,
  startingVertex,
  ofSameType,
  closeRing
}: {
  vertices: Vertices;
  startingVertex: number;
  ofSameType: (cellId: number) => boolean;
  closeRing?: boolean;
}): number[] => {
  const MAX_ITERATIONS = vertices.c.length;
  const chain: number[] = []; // vertices chain to form a path

  let next = startingVertex;
  for (let i = 0; i === 0 || next !== startingVertex; i++) {
    const previous = chain.at(-1);
    const current = next;
    chain.push(current);

    const neibCells = vertices.c[current];
    const [c1, c2, c3] = neibCells.map(ofSameType);
    const [v1, v2, v3] = vertices.v[current];

    if (v1 !== previous && c1 !== c2) next = v1;
    else if (v2 !== previous && c2 !== c3) next = v2;
    else if (v3 !== previous && c1 !== c3) next = v3;

    // a hull half-edge has no opposite triangle, so `vertices.v` holds -1 for it
    if (next < 0 || next >= vertices.c.length) {
      log.error("ConnectVertices: next vertex is out of bounds");
      break;
    }

    if (next === current) {
      log.error("ConnectVertices: next vertex is not found", { startingVertex, current });
      break;
    }

    if (i === MAX_ITERATIONS) {
      log.error("ConnectVertices: max iterations reached", MAX_ITERATIONS);
      break;
    }
  }

  if (closeRing) chain.push(startingVertex);
  return chain;
};

/**
 * Finds the shortest path between two cells using a cost-based pathfinding algorithm.
 * @param {number} start - The ID of the starting cell.
 * @param {(id: number, current?: number) => boolean} isExit - Returns true if `id` is the exit cell. The second argument is the cell we are stepping from; it is undefined for the initial start-cell check, letting callers veto invalid approaches (e.g. forbid arriving at a sea port via a land neighbor).
 * @param {(current: number, next: number) => number} getCost - A function that returns the path cost from current cell to the next cell. Must return `Infinity` for impassable connections.
 * @param {object} packedGraph - The packed graph object containing cells and their connections.
 * @returns {number[] | null} An array of cell IDs of the path from start to exit, or null if no path is found or start and exit are the same.
 */
export const findPath = (
  start: number,
  isExit: (id: number, current?: number) => boolean,
  getCost: (current: number, next: number) => number,
  packedGraph: PackedGraph = {} as PackedGraph
): number[] | null => {
  if (isExit(start)) return null;

  const from: number[] = [];
  const cost: number[] = [];
  const queue = new FlatQueue();
  queue.push(start, 0);

  while (queue.length) {
    const currentCost = queue.peekValue();
    const current = queue.pop();
    if (currentCost > cost[current]) continue; // stale entry: a cheaper one was expanded already

    for (const next of packedGraph.cells.c[current]) {
      if (isExit(next, current)) {
        from[next] = current;
        return restorePath(next, start, from);
      }

      const nextCost = getCost(current, next);
      if (nextCost === Infinity) continue; // impassable cell
      const totalCost = currentCost + nextCost;

      if (totalCost >= cost[next]) continue; // has cheaper path
      from[next] = current;
      cost[next] = totalCost;
      queue.push(next, totalCost);
    }
  }

  return null;
};

export const parsePathPoints = (path: string): Point[] => {
  const points: Point[] = [];
  let x = 0;
  let y = 0;

  const addPoint = (nextX: number, nextY: number, relative: boolean) => {
    x = relative ? x + nextX : nextX;
    y = relative ? y + nextY : nextY;
    points.push([x, y]);
  };

  for (const match of path.matchAll(/([AaCcHhLlMmQqSsTtVvZz])([^AaCcHhLlMmQqSsTtVvZz]*)/g)) {
    const command = match[1];
    const type = command.toUpperCase();
    const relative = command !== type;
    const values = match[2].match(/[-+]?(?:\d*\.?\d+)(?:e[-+]?\d+)?/gi)?.map(Number) || [];

    if (type === "H") {
      for (const nextX of values) addPoint(nextX, relative ? 0 : y, relative);
      continue;
    }

    if (type === "V") {
      for (const nextY of values) addPoint(relative ? 0 : x, nextY, relative);
      continue;
    }

    const stride = { A: 7, C: 6, Q: 4, S: 4, M: 2, L: 2, T: 2 }[type];
    if (!stride) continue;

    for (let index = 0; index + stride <= values.length; index += stride) {
      addPoint(values[index + stride - 2], values[index + stride - 1], relative);
    }
  }

  return points;
};

/** The curves of a path of absolute M, L, Q and C commands, each by its control points from the start to the end */
export const parseCurves = (path: string): Point[][] => {
  const curves: Point[][] = [];
  let start: Point = [0, 0];
  for (const [, command, args] of path.matchAll(/([MLQC])([^MLQCZ]*)/g)) {
    const values = args.match(/-?[\d.]+(?:e-?\d+)?/g)?.map(Number) ?? [];
    const size = { M: 2, L: 2, Q: 4, C: 6 }[command]!;
    for (let i = 0; i + size <= values.length; i += size) {
      const curve = [start];
      for (let j = i; j < i + size; j += 2) curve.push([values[j], values[j + 1]]);
      if (command !== "M" || i) curves.push(curve);
      start = curve.at(-1)!;
    }
  }
  return curves;
};

/** The ends of the straight steps a line, a quadratic or a cubic curve is cut into, its start left out */
export const cutCurve = (curve: Point[], steps: number): Point[] => {
  const points: Point[] = [];
  const [[x0, y0], [x1, y1], [x2, y2] = [0, 0], [x3, y3] = [0, 0]] = curve;
  for (let step = 1; step < steps; step++) {
    const t = step / steps;
    const u = 1 - t;
    const weights = [
      [u, t, 0, 0],
      [u * u, 2 * u * t, t * t, 0],
      [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
    ];
    const [a, b, c, d] = weights[curve.length - 2];
    points.push([a * x0 + b * x1 + c * x2 + d * x3, a * y0 + b * y1 + c * y2 + d * y3]);
  }
  points.push(curve.at(-1)!);
  return points;
};

/** Move every point of a path of absolute M, L and C commands whose points are written "x y" */
export const mapPathPoints = (path: string, move: (point: Point) => Point): string =>
  path.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => move([+x, +y]).join(" "));

type MeanderOptions = {
  anchors?: Point[];
  meandering?: number;
  startStep?: number;
  cellCount?: number;
  isWaterCell?: boolean[];
  bounds?: { width: number; height: number };
  endDirection?: Point; // flow of the course the path joins at its last anchor
};

const WATER_MEANDER_SCALE = 0.25;
const RELAX_ITERATIONS = 4;
const MAX_JOIN_ANGLE = Math.PI / 5;
const MAX_JOIN_TURN = Math.PI / 5;

export const meander = (cells: number[], cellPositions: Point[], options: MeanderOptions = {}) => {
  const meandering = options.meandering ?? 0.5;
  const customAnchors = options.anchors;
  const bounds = options.bounds;
  const startStep = options.startStep ?? 10;
  const cellCount = options.cellCount ?? cells.length;
  const isWaterCell = options.isWaterCell;

  const anchorPoints: Point[] = cells.map((cell, i) => {
    if (customAnchors?.[i]) return customAnchors[i];
    if (cell === -1) {
      const prevCell = cells[i - 1];
      const prev: Point = prevCell !== undefined && prevCell >= 0 ? cellPositions[prevCell] : [0, 0];
      if (!bounds) return prev;
      const point = projectToNearestEdge(prev, bounds.width, bounds.height);
      return point;
    }
    return cellPositions[cell];
  });

  const points: Point[] = [];
  const anchorIndices: number[] = [];
  const lastStep = cells.length - 1;
  let step = startStep;

  for (let i = 0; i <= lastStep; i++, step++) {
    if (!anchorPoints[i]) continue;
    const [x1, y1] = anchorPoints[i];
    anchorIndices.push(points.length);
    points.push([x1, y1]);

    if (i === lastStep) break;

    const nextCell = cells[i + 1];
    if (nextCell === -1) continue; // boundary anchor will be emitted on next iter without interpolation

    if (!anchorPoints[i + 1]) continue;
    const [x2, y2] = anchorPoints[i + 1];
    const dist2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
    if (dist2 <= 25 && cellCount >= 6) continue;

    let meanderVal = meandering + 1 / step + Math.max(meandering - step / 100, 0);
    if (isWaterCell && (isWaterCell[i] || isWaterCell[i + 1])) meanderVal *= WATER_MEANDER_SCALE;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const sinMeander = Math.sin(angle) * meanderVal;
    const cosMeander = Math.cos(angle) * meanderVal;

    if (step < 20 && (dist2 > 64 || (dist2 > 36 && cellCount < 5))) {
      const p1x = (x1 * 2 + x2) / 3 + -sinMeander;
      const p1y = (y1 * 2 + y2) / 3 + cosMeander;
      const p2x = (x1 + x2 * 2) / 3 + sinMeander / 2;
      const p2y = (y1 + y2 * 2) / 3 - cosMeander / 2;
      points.push([p1x, p1y], [p2x, p2y]);
    } else if (dist2 > 25 || cellCount < 6) {
      const p1x = (x1 + x2) / 2 + -sinMeander;
      const p1y = (y1 + y2) / 2 + cosMeander;
      points.push([p1x, p1y]);
    }
  }

  relaxAcuteAngles(points, anchorIndices);
  if (options.endDirection) alignJoin(points, anchorIndices, options.endDirection);
  return { points, anchorIndices };
};

// Gently bend the end toward the flow it joins, leaving the course before the last meander point
function alignJoin(points: Point[], anchorIndices: number[], [dx, dy]: Point): void {
  const last = points.length - 1;
  if (anchorIndices.at(-1) !== last) return;

  const [x, y] = points[last];
  const [px, py] = points[last - 1];
  const approach = Math.atan2(y - py, x - px);
  const offFlow = approach - Math.atan2(dy, dx);
  const deviation = Math.atan2(Math.sin(offFlow), Math.cos(offFlow));
  if (Math.abs(deviation) <= MAX_JOIN_ANGLE) return;

  const turn = Math.sign(deviation) * Math.min(Math.abs(deviation) - MAX_JOIN_ANGLE, MAX_JOIN_TURN);
  const length = Math.hypot(x - px, y - py);
  const back = (angle: number, distance: number): Point => [
    x - Math.cos(angle) * distance,
    y - Math.sin(angle) * distance
  ];
  if (anchorIndices.at(-2) !== last - 1) points[last - 1] = back(approach - turn / 2, length); // spread the turn
  points.splice(last, 0, back(approach - turn, length / 2));
  anchorIndices[anchorIndices.length - 1]++;
}

function cornerCos(a: Point, b: Point, c: Point): number {
  const ax = a[0] - b[0];
  const ay = a[1] - b[1];
  const cx = c[0] - b[0];
  const cy = c[1] - b[1];
  const la = Math.hypot(ax, ay);
  const lc = Math.hypot(cx, cy);
  if (la === 0 || lc === 0) return -1;
  return (ax * cx + ay * cy) / (la * lc);
}

function reflectAcrossLine(m: Point, P: Point, Q: Point): Point {
  const dx = Q[0] - P[0];
  const dy = Q[1] - P[1];
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return [m[0], m[1]];
  const t = ((m[0] - P[0]) * dx + (m[1] - P[1]) * dy) / len2;
  const footX = P[0] + t * dx;
  const footY = P[1] + t * dy;
  return [2 * footX - m[0], 2 * footY - m[1]];
}

function relaxAcuteAngles(points: Point[], anchorIndices: number[]): void {
  const n = points.length;
  if (n < 3) return;

  const isAnchor = new Uint8Array(n);
  for (const idx of anchorIndices) isAnchor[idx] = 1;

  // The two anchors bounding each meander point define its segment baseline (the axis to flip about).
  const prevAnchor = new Int32Array(n).fill(-1);
  const nextAnchor = new Int32Array(n).fill(-1);
  for (let i = 0, last = -1; i < n; i++) {
    prevAnchor[i] = last;
    if (isAnchor[i]) last = i;
  }
  for (let i = n - 1, last = -1; i >= 0; i--) {
    nextAnchor[i] = last;
    if (isAnchor[i]) last = i;
  }

  // Penalty for an acute corner at vertex i
  const acuteCost = (pos: (k: number) => Point, i: number): number => {
    if (i <= 0 || i >= n - 1) return 0; // endpoints have no corner
    const cos = cornerCos(pos(i - 1), pos(i), pos(i + 1));
    return Math.max(cos, 0);
  };

  for (let iter = 0; iter < RELAX_ITERATIONS; iter++) {
    const snapshot = points.map(p => [p[0], p[1]] as Point);
    const at = (k: number) => snapshot[k];
    let flippedAny = false;

    for (let i = 1; i < n - 1; i++) {
      if (isAnchor[i]) continue; // never move a real control point
      const p = prevAnchor[i];
      const q = nextAnchor[i];
      if (p < 0 || q < 0) continue;

      const flipped = reflectAcrossLine(snapshot[i], snapshot[p], snapshot[q]);
      const withFlip = (k: number) => (k === i ? flipped : snapshot[k]);

      // Score the three corners this point participates in (at i-1, i, i+1) before and after the flip.
      const before = acuteCost(at, i - 1) + acuteCost(at, i) + acuteCost(at, i + 1);
      const after = acuteCost(withFlip, i - 1) + acuteCost(withFlip, i) + acuteCost(withFlip, i + 1);

      if (after < before - 1e-6) {
        points[i][0] = flipped[0];
        points[i][1] = flipped[1];
        flippedAny = true;
      }
    }

    if (!flippedAny) break; // converged — no beneficial flip left
  }
}

export type Box = [x0: number, y0: number, x1: number, y1: number];

/** Bounding box of points; a loop, as a territory can have too many cells to spread into Math.min */
export function getBounds(points: Point[]): Box {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  return [x0, y0, x1, y1];
}

// Snap a point to the closest edge of the [0,width]×[0,height] rectangle
export function projectToNearestEdge(point: Point, width: number, height: number): Point {
  const [x, y] = point;
  const minDist = Math.min(y, height - y, x, width - x);
  if (minDist === y) return [x, 0];
  if (minDist === height - y) return [x, height];
  if (minDist === x) return [0, y];
  return [width, y];
}

/** An open wave dash: `halves` half-periods spanning `length` from (x, y), the first bump bending by `amplitude` */
export function wavyDash(x: number, y: number, length: number, halves: number, amplitude: number): string {
  const step = length / halves;
  const f = (v: number) => v.toFixed(2);
  return `M${f(x)},${f(y)}q${f(step / 2)},${f(amplitude)} ${f(step)},0${`t${f(step)},0`.repeat(halves - 1)}`;
}

/** Every `apart` along a line, from half a step in: the point, the unit way the line runs there and the step's number */
export function walkLine(points: Point[], apart: number, visit: (at: Point, way: Point, step: number) => void): void {
  if (!(apart > 0)) return;
  let [next, walked, step] = [apart / 2, 0, 0];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!length) continue;
    const way: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    for (; next <= walked + length; next += apart) {
      const t = (next - walked) / length;
      visit([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], way, step++);
    }
    walked += length;
  }
}

const BEZIER_STEPS = 16;

/** Length of the curve `line().curve(curve)` draws through the points, measured without an SVG element */
export function curveLength(points: [number, number][], curve: CurveFactory): number {
  const vertices = flattenCurve(points, curve);
  let length = 0;
  for (let i = 1; i < vertices.length; i++) {
    length += Math.hypot(vertices[i][0] - vertices[i - 1][0], vertices[i][1] - vertices[i - 1][1]);
  }
  return length;
}

/** The curve `line().curve(curve)` draws through the points as straight pieces, `steps` per curved segment */
export function flattenCurve(
  points: [number, number][],
  curve: CurveFactory,
  steps = BEZIER_STEPS
): [number, number][] {
  const vertices: [number, number][] = [];
  let x = 0;
  let y = 0;
  let [startX, startY] = [0, 0];
  const lineTo = (nx: number, ny: number) => {
    vertices.push([nx, ny]);
    x = nx;
    y = ny;
  };
  const context: Pick<CanvasPath, "moveTo" | "lineTo" | "bezierCurveTo" | "closePath"> = {
    moveTo(nx, ny) {
      vertices.push([nx, ny]);
      [x, y, startX, startY] = [nx, ny, nx, ny];
    },
    lineTo,
    bezierCurveTo(x1, y1, x2, y2, ex, ey) {
      const [x0, y0] = [x, y];
      for (let step = 1; step <= steps; step++) {
        const t = step / steps;
        const u = 1 - t;
        const [a, b, c, d] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
        lineTo(a * x0 + b * x1 + c * x2 + d * ex, a * y0 + b * y1 + c * y2 + d * ey);
      }
    },
    closePath() {
      lineTo(startX, startY);
    }
  };
  line()
    .curve(curve)
    .context(context as CanvasRenderingContext2D)(points);
  return vertices;
}

export function getBoundingBox(points: Iterable<ArrayLike<number>>): {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
} {
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const { 0: x, 1: y } of points) {
    if (x < box.x0) box.x0 = x;
    if (y < box.y0) box.y0 = y;
    if (x > box.x1) box.x1 = x;
    if (y > box.y1) box.y1 = y;
  }
  return box;
}
