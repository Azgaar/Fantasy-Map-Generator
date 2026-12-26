import { curveCatmullRom, line, polygonArea } from "d3";
import { Pack } from "@/model/graph/pack-generator";
import type { Point } from "@/model/graph/voronoi";
import { Coastline, type FractalizedShape } from "@/model/physical/coastline-generator";
import type { Feature } from "@/model/physical/features-generator";
import { type River, Rivers } from "@/model/physical/river-generator";
import { getKmInDistanceUnit } from "@/model/units";
import type { Burg } from "@/types/burg";
import { lerp, minmax, rn } from "@/utils/number-utils";
import { cutCurve, parseCurves } from "@/utils/path-utils";

export const SURVEY_ERROR = 0.5; // metres the survey may be off the drawn outline

const CURVE_ERROR = 0.4; // metres a straight step may be off its curve
const DIGITS = 2; // of a metre
const MIN_RIVER_WIDTH = 1; // metres
const SHEAR = 1e-7; // leaves no shore exactly level, which the sweep cannot measure
const FARTHEST_PORT = 60_000; // metres from its water, on maps of a large scale
const BEYOND = 1e6; // metres, where shores that run along the edge of the map are moved to
const NEAR = 1e-6;

type Curve = Point[]; // control points

const outlines = new WeakMap<FractalizedShape, Curve[]>(); // of the coasts as last drawn, on the map

export interface WaterBody {
  lake: number; // feature id, 0 for the sea
  nearest: Point; // of the shore in the square
  pieces: number[]; // indices of the polygons
}

export interface RiverCourse {
  id: number;
  points: Point[];
  widths: number[];
  width: number; // where it is the nearest
}

interface Edge {
  a: Point;
  b: Point;
  order: number; // of its feature: the one drawn last lies on top
}

/** Water between two shores at a level, no shore for a side of the square */
interface Span {
  lake: number;
  shores: (Edge | undefined)[];
}

/** Spans of the same water that follow each other, a piece in the making */
interface Strip {
  body: WaterBody;
  shores: Span["shores"];
  sides: Point[][];
  ends: number[];
}

/** The sea, lakes and rivers round a burg as the map draws them, in metres from the burg, y down */
export class WaterSurvey {
  readonly radius: number; // of the square surveyed: at least the reach, on from the water the burg stands on
  readonly polygons: Point[][] = []; // the sea and lakes in simple pieces that share their sides
  readonly bodies: WaterBody[] = [];
  readonly rivers: RiverCourse[] = [];
  /** What the burg stands on: the river of its cell, and the shore of its port or the water that floods it */
  readonly river?: RiverCourse;
  readonly shore?: WaterBody;

  private readonly scale = options.map.units.distance.scale * (getKmInDistanceUnit() || 1) * 1000;

  constructor(
    private readonly burg: Burg,
    reach: number
  ) {
    const { cells, features } = pack;
    const haven = burg.port && cells.haven[burg.cell] ? features[cells.f[cells.haven[burg.cell]]] : undefined;
    const land = features[cells.f[burg.cell]];
    const shore = haven && (haven.type === "ocean" || land.subtype === "lake_island" ? land : haven);
    const shoreDistance = shore ? this.getDistance(this.getOutline(shore)) : 0;
    const own = (cells.r[burg.cell] ? pack.rivers : [])
      .filter(river => river.cells?.includes(burg.cell))
      .map(river => ({ id: river.i, distance: this.getDistance(this.getCourse(river).curves) }))
      .filter(({ distance }) => distance <= (burg.port && !haven ? FARTHEST_PORT : reach)); // it can be far off in the cell
    const distance = Math.max(shoreDistance <= FARTHEST_PORT ? shoreDistance : 0, ...own.map(river => river.distance));
    this.radius = Math.ceil((reach + distance) / 1000) * 1000;

    const near = Pack.findAll(burg.x, burg.y, (this.radius * Math.SQRT2) / this.scale + grid.spacing * 2);
    this.surveyRivers(new Set(near));
    this.river = this.rivers
      .filter(({ id }) => own.some(river => river.id === id))
      .sort((a, b) => b.width - a.width)[0]; // of a confluence, the main one
    const flood = this.surveyShores([...new Set(near.map(cell => cells.f[cell]))].sort((a, b) => a - b));
    this.shore = haven ? this.bodies.find(({ lake }) => lake === (haven.type === "lake" ? haven.i : 0)) : flood;
  }

  private toLocal([x, y]: Point): Point {
    const dx = (x - this.burg.x) * this.scale;
    return [dx, (y - this.burg.y) * this.scale + dx * SHEAR];
  }

  /** The drawn outline of a feature. What runs along the edge of the map goes on beyond it */
  private getOutline(feature: Feature): Curve[] {
    const { width, height } = options.map.graph;
    const stretch = (local: number, at: number, size: number) =>
      at <= 0 ? local - BEYOND : at >= size ? local + BEYOND : local;
    const shape = Coastline.getFeatureShape(feature); // the same one until the coast changes
    const drawn = outlines.get(shape) ?? parseCurves(Coastline.getFeaturePath(feature));
    outlines.set(shape, drawn);
    const outline = drawn.map(curve =>
      curve.map(point => {
        const [x, y] = this.toLocal(point);
        return [stretch(x, point[0], width), stretch(y, point[1], height)] as Point;
      })
    );
    if (outline.length) outline.push([outline.at(-1)!.at(-1)!, outline[0][0]]);
    return outline;
  }

  private getDistance(curves: Curve[]): number {
    let distance = Infinity;
    for (const curve of curves) {
      if (!this.isNear(curve, distance)) continue;
      const points = this.cut(curve);
      for (const [i, point] of points.entries())
        distance = Math.min(distance, Math.hypot(...this.nearestPoint(points[i - 1] ?? curve[0], point)));
    }
    return distance;
  }

  private isNear(curve: Curve, reach: number): boolean {
    const beyond = (axis: 0 | 1) => curve.every(p => p[axis] > reach) || curve.every(p => p[axis] < -reach);
    return !beyond(0) && !beyond(1);
  }

  /** Steps by the bound on how far a chord of a Bézier curve gets from it */
  private cut(curve: Curve): Point[] {
    if (curve.length === 2) return [curve[1]];
    let bend = 0;
    for (let i = 2; i < curve.length; i++) {
      const [[x0, y0], [x1, y1], [x2, y2]] = curve.slice(i - 2);
      bend = Math.max(bend, Math.hypot(x0 - 2 * x1 + x2, y0 - 2 * y1 + y2));
    }
    return cutCurve(curve, Math.ceil(Math.sqrt(((curve.length === 3 ? 0.25 : 0.75) * bend) / CURVE_ERROR)));
  }

  // Rivers

  /** The middle line of a river, a curve between each two of its points, and the width at the points */
  private getCourse({ cells, points, widthFactor, sourceWidth: startingWidth }: River) {
    const course = Rivers.addMeandering(cells, points?.length === cells.length ? points : null);
    const drawn = line().curve(curveCatmullRom.alpha(0.1))(course.map(([x, y]) => this.toLocal([x, y])));
    let flux = 0;
    const widths = course.map(([, , pointFlux], pointIndex) => {
      flux = Math.max(flux, pointFlux);
      const offset = Rivers.getOffset({ flux, pointIndex, widthFactor, startingWidth });
      return Math.max(Rivers.getWidth(offset, 5) * 1000, MIN_RIVER_WIDTH);
    });
    return { curves: parseCurves(drawn ?? ""), widths };
  }

  private surveyRivers(near: Set<number>): void {
    for (const river of pack.rivers) {
      if (!river.cells?.some(cell => near.has(cell))) continue;
      const { curves, widths } = this.getCourse(river);
      let course: RiverCourse | undefined; // a river can come back
      for (const [i, curve] of curves.entries()) {
        if (!this.isNear(curve, this.radius + widths[i + 1])) {
          course = undefined;
          continue;
        }
        if (!course) {
          course = { id: river.i, points: [this.round(curve[0])], widths: [rn(widths[i], DIGITS)], width: 0 };
          this.rivers.push(course);
        }
        const points = this.cut(curve);
        for (const [step, point] of points.entries()) {
          course.points.push(this.round(point));
          course.widths.push(rn(lerp(widths[i], widths[i + 1], (step + 1) / points.length), DIGITS));
        }
      }
    }
    for (const course of this.rivers) {
      const distances = course.points.map(([x, y]) => Math.hypot(x, y));
      course.width = course.widths[distances.indexOf(Math.min(...distances))];
    }
  }

  // Shores

  /** Sweeps the square from the top, level by level: between two levels no shore starts, ends or leaves it.
   * Returns the water the burg stands in */
  private surveyShores(features: number[]): WaterBody | undefined {
    const { radius } = this;
    const edges = features.flatMap((feature, order) => this.getEdges(pack.features[feature], order));
    const levels = this.getLevels(edges);
    edges.sort((a, b) => Math.min(a.a[1], a.b[1]) - Math.min(b.a[1], b.b[1]));

    const getX = (shore: Edge | undefined, y: number, side: number) =>
      shore ? this.crossLevel(shore, y) : [-radius, radius][side];
    let flood: WaterBody | undefined;
    let strips: Strip[] = [];
    let active: Edge[] = [];
    let next = 0;
    for (let i = 1; i < levels.length; i++) {
      const [top, bottom] = [levels[i - 1], levels[i]];
      const middle = (top + bottom) / 2;
      for (; next < edges.length && Math.min(edges[next].a[1], edges[next].b[1]) < middle; next++)
        active.push(edges[next]);
      active = active.filter(({ a, b }) => Math.max(a[1], b[1]) > middle);

      const open = strips;
      strips = this.getSpans(features, active, middle).map(({ lake, shores }) => {
        const body = this.getBody(lake);
        const [starts, ends] = [top, bottom].map(y => shores.map((shore, side) => getX(shore, y, side)));
        if (top <= 0 && bottom > 0 && starts[0] <= 0 && starts[1] > 0) flood = body;
        const strip = open.find(
          strip => strip.body === body && strip.ends.every((x, side) => Math.abs(x - starts[side]) < NEAR)
        ) ?? { body, shores: [], sides: [[], []], ends };
        for (const [side, shore] of shores.entries()) {
          if (!strip.sides[side].length || strip.shores[side] !== shore) strip.sides[side].push([starts[side], top]);
          if (!shore) continue;
          const nearest = this.nearestPoint([starts[side], top], [ends[side], bottom]);
          if (Math.hypot(...nearest) < Math.hypot(...body.nearest)) body.nearest = nearest;
        }
        return Object.assign(strip, { shores, ends });
      });
      for (const strip of open) if (!strips.includes(strip)) this.close(strip, top);
    }
    for (const strip of strips) this.close(strip, radius);
    return flood;
  }

  /** The water met along a level from the left to the right side of the square */
  private getSpans(features: number[], edges: Edge[], y: number): Span[] {
    const { radius } = this;
    const spans: Span[] = [];
    const windings = features.map(() => 0);
    let lake = this.getLake(features, windings);
    let left: Edge | undefined;
    const crossings = edges.map(edge => ({ edge, x: this.crossLevel(edge, y) })).filter(({ x }) => x < radius);
    for (const { edge, x } of crossings.sort((a, b) => a.x - b.x)) {
      windings[edge.order] += Math.sign(edge.b[1] - edge.a[1]);
      const beyond = this.getLake(features, windings);
      if (beyond === lake) continue;
      if (x > -radius) {
        if (lake !== undefined) spans.push({ lake, shores: [left, edge] });
        left = edge;
      }
      lake = beyond;
    }
    if (lake !== undefined) spans.push({ lake, shores: [left, undefined] });
    return spans;
  }

  private getEdges(feature: Feature, order: number): Edge[] {
    if (feature.type === "ocean") return []; // what no other feature covers
    const { radius } = this;
    const edges: Edge[] = [];
    for (const curve of this.getOutline(feature)) {
      const left = curve.every(([x]) => x < -radius); // counts only for what is right of it
      if (!left && !this.isNear(curve, radius)) continue;
      let a = curve[0];
      for (const b of left ? [curve.at(-1)!] : this.cut(curve)) {
        if (a[1] !== b[1] && Math.max(a[1], b[1]) > -radius && Math.min(a[1], b[1]) < radius)
          edges.push({ a, b, order });
        a = b;
      }
    }
    return edges;
  }

  private getLevels(edges: Edge[]): number[] {
    const { radius } = this;
    const levels = new Set([-radius, radius]);
    for (const { a, b } of edges) {
      if (Math.max(a[0], b[0]) < -radius || Math.min(a[0], b[0]) > radius) continue;
      const crossings = [-radius, radius]
        .map(side => (side - a[0]) / (b[0] - a[0]))
        .filter(t => t > 0 && t < 1)
        .map(t => lerp(a[1], b[1], t));
      for (const y of [a[1], b[1], ...crossings]) if (Math.abs(y) < radius) levels.add(y);
    }
    return [...levels].sort((a, b) => a - b);
  }

  /** The lake of a place by the features round it, 0 at sea, none on land */
  private getLake(features: number[], windings: number[]): number | undefined {
    const top = windings.findLastIndex(Boolean);
    if (top === -1) return 0;
    const { i, type } = pack.features[features[top]];
    return type === "lake" ? i : undefined;
  }

  private getBody(lake: number): WaterBody {
    const known = this.bodies.find(body => body.lake === lake);
    if (known) return known;
    const body: WaterBody = { lake, nearest: [0, 2 * this.radius], pieces: [] };
    this.bodies.push(body);
    return body;
  }

  private close({ body, sides: [left, right], ends }: Strip, y: number): void {
    // Test the area in integer centimetres so a strip rounded to a line has exactly zero area.
    const scale = 10 ** DIGITS;
    const points = [...left, [ends[0], y] as Point, [ends[1], y] as Point, ...right.reverse()].map(
      ([x, y]): Point => [Math.round(x * scale), Math.round(y * scale)]
    );
    const polygon = points.filter(([x, y], i) => x !== points.at(i - 1)![0] || y !== points.at(i - 1)![1]);
    if (!polygonArea(polygon)) return;
    body.pieces.push(this.polygons.length);
    this.polygons.push(polygon.map(([x, y]): Point => [x / scale, y / scale]));
  }

  // Geometry

  private round([x, y]: Point): Point {
    return [rn(x, DIGITS), rn(y, DIGITS)];
  }

  /** The point of a segment that is the nearest to the burg */
  private nearestPoint([ax, ay]: Point, [bx, by]: Point): Point {
    const [dx, dy] = [bx - ax, by - ay];
    const t = minmax(-(ax * dx + ay * dy) / (dx * dx + dy * dy || 1), 0, 1);
    return [ax + dx * t, ay + dy * t];
  }

  /** Where an edge is at a level */
  private crossLevel({ a, b }: Edge, y: number): number {
    return lerp(a[0], b[0], (y - a[1]) / (b[1] - a[1]));
  }
}
