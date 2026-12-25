import type { Bounds } from "./shoreline-geometry";
import { closestPoint, flattenCurve, parseShorePath, ShoreIndex } from "./shoreline-geometry";
import type { MeasuredWaterContext, WaterPoint as Point, WaterSurvey } from "./water-context-types";
import { packWaterCoordinates, WATER_COORDINATE_ERROR_M } from "./water-coordinate-pack";
import { packWaterPolygons } from "./water-polygon-pack";
export const WATER_SURVEY_RADIUS_M = 3000;
const FLATTENING_ERROR_M = 0.2;
const GEOMETRY_ERROR_M = 0.5;
const EPSILON = 1e-7;
const PROBE_M = 0.001;
const PROBE_RANGE_M = 4 * PROBE_M;

export interface SurveyBoundary {
  id: number;
  kind: "island" | "lake";
  path: string;
}

interface Edge {
  a: Point;
  b: Point;
  feature: number;
  error: number;
  controls: Point[];
}

interface WaterBody {
  id: number;
  kind: "ocean" | "lake";
}

const xAt = (edge: Edge, y: number) => edge.a.x + ((edge.b.x - edge.a.x) * (y - edge.a.y)) / (edge.b.y - edge.a.y);
const samePoint = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
const origin = { x: 0, y: 0 };
const length = (p: Point) => Math.hypot(p.x, p.y);
const bearing = (p: Point) => ((Math.atan2(p.x, -p.y) * 180) / Math.PI + 360) % 360;

function area(polygon: Point[]): number {
  return (
    Math.abs(
      polygon.reduce((sum, p, i) => {
        const q = polygon[(i + 1) % polygon.length];
        return sum + p.x * q.y - q.x * p.y;
      }, 0)
    ) / 2
  );
}

/** The index stores the same curved feature paths used by the display and map save. */
export class WaterSurveyIndex {
  private tree: ShoreIndex;
  private features = new Map<number, SurveyBoundary & { order: number }>();

  constructor(
    boundaries: SurveyBoundary[],
    private mapBounds: Bounds
  ) {
    const curves = boundaries.flatMap((boundary, order) => {
      this.features.set(boundary.id, { ...boundary, order });
      return parseShorePath(boundary.path, boundary.id);
    });
    this.tree = new ShoreIndex(curves);
  }

  survey(input: {
    burg: Point;
    metresPerMapUnit: number;
    radiusM?: number;
    oceanAt: (world: Point) => number;
    omittedRiverIds?: number[];
  }): Extract<WaterSurvey, { coastlineGeometry: Point[][] }> {
    const { burg, metresPerMapUnit: scale, oceanAt } = input;
    const radius = input.radiusM ?? WATER_SURVEY_RADIUS_M;
    if (!Number.isFinite(scale) || scale <= 0 || !Number.isFinite(radius) || radius < WATER_SURVEY_RADIUS_M) {
      throw new Error("Measured water needs a positive distance conversion and a survey of at least 3000 m");
    }
    const worldRadius = radius / scale;
    if (
      burg.x - worldRadius < this.mapBounds.minX ||
      burg.x + worldRadius > this.mapBounds.maxX ||
      burg.y - worldRadius < this.mapBounds.minY ||
      burg.y + worldRadius > this.mapBounds.maxY
    ) {
      throw new Error("Measured water survey extends beyond this map's known geography");
    }
    const toLocal = (p: Point): Point => ({ x: (p.x - burg.x) * scale, y: (p.y - burg.y) * scale });
    const toWorld = (p: Point): Point => ({ x: p.x / scale + burg.x, y: p.y / scale + burg.y });
    const edgesFor = (r: number): Edge[] => {
      const flattened: Edge[] = [];
      const curves = this.tree.query({
        minX: this.mapBounds.minX,
        maxX: burg.x + r / scale,
        minY: burg.y - r / scale,
        maxY: burg.y + r / scale
      });
      for (const curve of curves) {
        let previous = toLocal(curve.points[0]);
        // Entirely west of the survey only the signed crossing count matters.
        const points = curve.maxX < burg.x - r / scale ? [curve.points[0], curve.points.at(-1)!] : curve.points;
        flattenCurve(points.map(toLocal), FLATTENING_ERROR_M, (point, parameter, controls) => {
          const a = previous;
          previous = point;
          if (
            !parameter ||
            (a.x === point.x && a.y === point.y) ||
            Math.min(a.y, point.y) > r ||
            Math.max(a.y, point.y) < -r
          )
            return;
          const edge = { a, b: point, feature: curve.feature, error: 0, controls };
          for (const control of controls) {
            if (control === a || control === point) continue;
            const nearest = closestPoint(control, a, point);
            edge.error = Math.max(edge.error, Math.hypot(control.x - nearest.x, control.y - nearest.y));
          }
          const clip = (p: Point) => {
            if (Math.abs(p.y) <= r) return p;
            const y = Math.sign(p.y) * r;
            return { x: xAt(edge, y), y };
          };
          flattened.push({ ...edge, a: clip(a), b: clip(point) });
        });
      }
      return flattened;
    };
    let edges = edgesFor(radius * Math.SQRT2 + 1);
    const winding = new Map<number, number>();
    const crossEdge = (edge: Edge) => {
      winding.set(edge.feature, (winding.get(edge.feature) ?? 0) + Math.sign(edge.b.y - edge.a.y));
    };
    const waterAt = (p: Point): WaterBody | undefined => {
      let top: (SurveyBoundary & { order: number }) | undefined;
      for (const [id, count] of winding) {
        const feature = this.features.get(id)!;
        if (count && (!top || feature.order > top.order)) top = feature;
      }
      if (top?.kind === "island") return undefined;
      if (top) return { id: top.id, kind: "lake" };
      return { id: oceanAt(toWorld(p)), kind: "ocean" };
    };

    const bodyAt = (p: Point, all: Edge[]): WaterBody | undefined => {
      winding.clear();
      for (const edge of all) {
        if ((edge.a.y <= p.y && edge.b.y > p.y) || (edge.b.y <= p.y && edge.a.y > p.y)) {
          if (xAt(edge, p.y) <= p.x) crossEdge(edge);
        }
      }
      return waterAt(p);
    };
    const cuts = new Set<number>([-radius, radius]);
    const localEdges = edges.filter(
      ({ a, b }) =>
        Math.max(a.x, b.x) >= -radius &&
        Math.min(a.x, b.x) <= radius &&
        Math.max(a.y, b.y) >= -radius &&
        Math.min(a.y, b.y) <= radius
    );
    for (const edge of localEdges) {
      for (const p of [edge.a, edge.b]) if (p.y > -radius && p.y < radius) cuts.add(p.y);
      if (edge.a.x !== edge.b.x)
        for (const x of [-radius, radius]) {
          const t = (x - edge.a.x) / (edge.b.x - edge.a.x);
          const y = edge.a.y + t * (edge.b.y - edge.a.y);
          if (t > 0 && t < 1 && y > -radius && y < radius) cuts.add(y);
        }
    }
    const edgeCuts = new Map<Edge, number[]>();
    const edgeBounds = localEdges.map(({ a, b }) => ({
      minX: Math.min(a.x, b.x),
      maxX: Math.max(a.x, b.x),
      minY: Math.min(a.y, b.y),
      maxY: Math.max(a.y, b.y)
    }));
    // Crossings split both the fill slabs and the exposed shore used for measurements.
    const ordered = localEdges
      .map((edge, i) => ({ i, start: edgeBounds[i].minY - edge.error }))
      .sort((a, b) => a.start - b.start);
    for (let uIndex = 0; uIndex < ordered.length; uIndex++)
      for (let vIndex = uIndex + 1; vIndex < ordered.length; vIndex++) {
        const first = ordered[uIndex].i,
          second = ordered[vIndex].i;
        if (ordered[vIndex].start > edgeBounds[first].maxY + localEdges[first].error) break;
        const i = Math.min(first, second),
          j = Math.max(first, second);
        const a = localEdges[i],
          b = localEdges[j];
        const uncertainty = a.error + b.error;
        const boundsA = edgeBounds[i],
          boundsB = edgeBounds[j];
        if (
          boundsA.minX > boundsB.maxX + uncertainty ||
          boundsB.minX > boundsA.maxX + uncertainty ||
          boundsA.minY > boundsB.maxY + uncertainty ||
          boundsB.minY > boundsA.maxY + uncertainty
        )
          continue;
        const ax = a.b.x - a.a.x,
          ay = a.b.y - a.a.y;
        const bx = b.b.x - b.a.x,
          by = b.b.y - b.a.y;
        const cross = ax * by - ay * bx;
        const dx = b.a.x - a.a.x,
          dy = b.a.y - a.a.y;
        const t = (dx * by - dy * bx) / cross,
          u = (dx * ay - dy * ax) / cross;
        if (uncertainty) {
          const shared =
            samePoint(a.a, b.a) || samePoint(a.a, b.b)
              ? a.a
              : samePoint(a.b, b.a) || samePoint(a.b, b.b)
                ? a.b
                : undefined;
          const crossing = t > 0 && t < 1 && u > 0 && u < 1;
          const otherA = shared === a.a ? a.b : a.a;
          const otherB = shared && samePoint(shared, b.a) ? b.b : b.a;
          const acute =
            shared && (otherA.x - shared.x) * (otherB.x - shared.x) + (otherA.y - shared.y) * (otherB.y - shared.y) > 0;
          if (shared && !crossing && !acute) continue;
          const distance = (p: Point, edge: Edge) => {
            const q = closestPoint(p, edge.a, edge.b);
            return Math.hypot(p.x - q.x, p.y - q.y);
          };
          const near = Math.min(distance(a.a, b), distance(a.b, b), distance(b.a, a), distance(b.b, a));
          const vectors = (edge: Edge) =>
            edge.controls
              .map(p => ({ x: p.x - shared!.x, y: p.y - shared!.y }))
              .filter(p => Math.hypot(p.x, p.y) > EPSILON);
          const hullsSeparate = () => {
            const va = vectors(a),
              vb = vectors(b);
            return va.some(p =>
              vb.some(q => {
                const nx = p.x / Math.hypot(p.x, p.y) + q.x / Math.hypot(q.x, q.y);
                const ny = p.y / Math.hypot(p.x, p.y) + q.y / Math.hypot(q.x, q.y);
                const side = (v: Point) => nx * v.y - ny * v.x;
                return (
                  (va.every(v => side(v) > EPSILON) && vb.every(v => side(v) < -EPSILON)) ||
                  (va.every(v => side(v) < -EPSILON) && vb.every(v => side(v) > EPSILON))
                );
              })
            );
          };
          // A separating line through the tip certifies that the Bezier hulls cannot cross there.
          const foldsBack = acute && !hullsSeparate();
          const oneSidedCurve = (curve: Edge, straight: Edge) => {
            if (straight.error) return false;
            const dx = straight.b.x - straight.a.x,
              dy = straight.b.y - straight.a.y;
            const side = (p: Point) => (dx * (p.y - straight.a.y) - dy * (p.x - straight.a.x)) / Math.hypot(dx, dy);
            if (Math.max(Math.abs(side(curve.a)), Math.abs(side(curve.b))) <= EPSILON) return false;
            const distances = curve.controls.map(side);
            return Math.min(...distances) >= -EPSILON || Math.max(...distances) <= EPSILON;
          };
          const certifiedContact = !crossing && (oneSidedCurve(a, b) || oneSidedCurve(b, a));
          const lengthA = Math.hypot(ax, ay),
            lengthB = Math.hypot(bx, by);
          const intersectionError = (uncertainty * lengthA * lengthB) / Math.abs(cross);
          const stableCrossing =
            crossing &&
            intersectionError <= GEOMETRY_ERROR_M - WATER_COORDINATE_ERROR_M &&
            Math.min(t * lengthA, (1 - t) * lengthA, u * lengthB, (1 - u) * lengthB) > intersectionError;
          if (
            (crossing && !stableCrossing) ||
            foldsBack ||
            (!shared && !stableCrossing && !certifiedContact && near <= uncertainty)
          )
            throw new Error(
              "Measured water cannot preserve this narrow or crossing shoreline within its precision budget"
            );
        }
        if (Math.abs(cross) < EPSILON) continue;
        const y = a.a.y + t * ay;
        if (t > 0 && t < 1 && u > 0 && u < 1 && y > -radius && y < radius) {
          cuts.add(y);
          edgeCuts.set(a, [...(edgeCuts.get(a) ?? [0, 1]), t]);
          edgeCuts.set(b, [...(edgeCuts.get(b) ?? [0, 1]), u]);
        }
      }
    if (edgeCuts.size)
      edges = edges.flatMap(edge => {
        const splits = edgeCuts.get(edge);
        if (!splits) return [edge];
        const points = [...new Set(splits)]
          .sort((a, b) => a - b)
          .map(t => ({
            x: edge.a.x + (edge.b.x - edge.a.x) * t,
            y: edge.a.y + (edge.b.y - edge.a.y) * t
          }));
        return points.slice(1).map((b, i) => ({ ...edge, a: points[i], b }));
      });
    const levels = [...cuts].sort((a, b) => a - b);
    const polygons: Point[][] = [];
    const bodies = new Map<string, WaterBody & { polygonIndices: number[]; closest?: Point; normal?: Point }>();
    const keyOf = (body: WaterBody) => `${body.kind}:${body.id}`;
    const byY = edges.toSorted((a, b) => Math.min(a.a.y, a.b.y) - Math.min(b.a.y, b.b.y));
    const edgeX = (edge: Edge | undefined, atY: number, fallback: number) =>
      Math.max(-radius, Math.min(radius, edge ? xAt(edge, atY) : fallback));
    const active = new Set<Edge>();
    let cursor = 0;
    for (let i = 1; i < levels.length; i++) {
      const bottom = levels[i - 1],
        top = levels[i],
        y = (bottom + top) / 2;
      if (top - bottom < EPSILON) continue;
      while (cursor < byY.length && Math.min(byY[cursor].a.y, byY[cursor].b.y) <= y) active.add(byY[cursor++]);
      winding.clear();
      const crossings: { edge: Edge; x: number }[] = [];
      for (const edge of active) {
        if (Math.max(edge.a.y, edge.b.y) <= y) {
          active.delete(edge);
          continue;
        }
        const x = xAt(edge, y);
        if (x <= -radius) crossEdge(edge);
        else if (x < radius) crossings.push({ edge, x });
      }
      crossings.sort((a, b) => a.x - b.x);
      for (let j = 0; j <= crossings.length; j++) {
        const left = crossings[j - 1],
          right = crossings[j];
        if (left) crossEdge(left.edge);
        const from = left?.x ?? -radius,
          to = right?.x ?? radius;
        if (to - from < EPSILON) continue;
        const body = waterAt({ x: (from + to) / 2, y });
        if (!body) continue;
        const polygon = [
          { x: edgeX(left?.edge, bottom, -radius), y: bottom },
          { x: edgeX(right?.edge, bottom, radius), y: bottom },
          { x: edgeX(right?.edge, top, radius), y: top },
          { x: edgeX(left?.edge, top, -radius), y: top }
        ].filter((p, k, all) => k === 0 || Math.hypot(p.x - all[k - 1].x, p.y - all[k - 1].y) > EPSILON);
        if (polygon.length < 3 || area(polygon) < EPSILON) continue;
        const key = keyOf(body);
        if (!bodies.has(key)) bodies.set(key, { ...body, polygonIndices: [] });
        bodies.get(key)!.polygonIndices.push(polygons.length);
        polygons.push(polygon);
      }
    }

    const measure = (all: Edge[], limit: number) => {
      if (!bodies.size) return;
      const candidates = all
        .map(edge => {
          const nearest = closestPoint(origin, edge.a, edge.b);
          return { edge, nearest, distance: length(nearest) };
        })
        .filter(c => c.distance <= limit)
        .sort((a, b) => a.distance - b.distance);
      // Only edges in the same horizontal strip can affect a probe or its winding count.
      const strips: Edge[][] = Array.from({ length: Math.min(512, all.length || 1) }, () => []);
      const strip = (y: number) =>
        Math.max(0, Math.min(strips.length - 1, Math.floor(((y / limit + 1) * strips.length) / 2)));
      for (const edge of all) {
        const end = strip(Math.max(edge.a.y, edge.b.y) + PROBE_RANGE_M);
        for (let i = strip(Math.min(edge.a.y, edge.b.y) - PROBE_RANGE_M); i <= end; i++) strips[i].push(edge);
      }
      const targets = [...bodies.values()];
      for (const { edge, nearest, distance } of candidates) {
        if (targets.every(body => body.closest && length(body.closest) <= distance)) break;
        const a = toWorld(edge.a),
          b = toWorld(edge.b);
        if (
          (a.x === b.x && (a.x === this.mapBounds.minX || a.x === this.mapBounds.maxX)) ||
          (a.y === b.y && (a.y === this.mapBounds.minY || a.y === this.mapBounds.maxY))
        )
          continue;
        const dx = edge.b.x - edge.a.x,
          dy = edge.b.y - edge.a.y,
          size = Math.hypot(dx, dy);
        if (!size) continue;
        const mid = { x: (edge.a.x + edge.b.x) / 2, y: (edge.a.y + edge.b.y) / 2 };
        const n = { x: -dy / size, y: dx / size };
        const nearby = strips[strip(mid.y)];
        const probe = nearby.reduce((offset, other) => {
          if (
            Math.min(other.a.x, other.b.x) > mid.x + PROBE_RANGE_M ||
            Math.max(other.a.x, other.b.x) < mid.x - PROBE_RANGE_M
          )
            return offset;
          const q = closestPoint(mid, other.a, other.b);
          const distance = Math.hypot(q.x - mid.x, q.y - mid.y);
          return distance > EPSILON ? Math.min(offset, distance / 4) : offset;
        }, PROBE_M);
        const left = bodyAt({ x: mid.x + n.x * probe, y: mid.y + n.y * probe }, nearby);
        const right = bodyAt({ x: mid.x - n.x * probe, y: mid.y - n.y * probe }, nearby);
        if (!!left === !!right) continue;
        const body = bodies.get(keyOf((left ?? right)!));
        if (!body || (body.closest && length(body.closest) <= distance)) continue;
        body.closest = nearest;
        body.normal = left ? n : { x: -n.x, y: -n.y };
      }
    };
    measure(edges, radius * Math.SQRT2);
    const fullRadius =
      Math.hypot(this.mapBounds.maxX - this.mapBounds.minX, this.mapBounds.maxY - this.mapBounds.minY) * scale;
    for (let search = radius * 2; [...bodies.values()].some(b => !b.closest); search *= 2) {
      measure(edgesFor(search), search);
      if (search >= fullRadius) break;
    }
    const packedPolygons: Point[][] = [];
    for (const body of bodies.values()) {
      const pieces = packWaterPolygons(body.polygonIndices.map(index => polygons[index]));
      body.polygonIndices = pieces.map(piece => {
        const index = packedPolygons.length;
        packedPolygons.push(piece);
        return index;
      });
    }
    const waterContext: MeasuredWaterContext = {
      version: 1,
      status: "measured",
      coordinateSpace: "burg-local-metres",
      surveyRadiusM: radius,
      geometryErrorM: GEOMETRY_ERROR_M,
      bodies: [...bodies.values()]
        .sort((a, b) => a.id - b.id)
        .map(body => {
          if (!body.closest) throw new Error("Cannot establish a real shoreline distance for the measured water body");
          return {
            featureId: String(body.id),
            kind: body.kind,
            distanceM: length(body.closest),
            bearingDeg: bearing(length(body.closest) < EPSILON ? body.normal! : body.closest),
            polygonIndices: body.polygonIndices
          };
        })
    };
    if (input.omittedRiverIds?.length)
      waterContext.omittedRivers = [...new Set(input.omittedRiverIds)]
        .sort((a, b) => a - b)
        .map(id => ({ riverId: String(id), reason: "local-width-unavailable" }));
    return { waterContext, coastlineGeometry: packWaterCoordinates(packedPolygons) };
  }
}
