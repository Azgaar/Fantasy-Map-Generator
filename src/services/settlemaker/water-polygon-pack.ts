import { FlatQueue } from "@/utils/flat-queue";
import type { WaterPoint as Point } from "./water-context-types";

const area = (ring: Point[]) =>
  ring.reduce((sum, p, i) => {
    const q = ring[(i + 1) % ring.length];
    return sum + p.x * q.y - q.x * p.y;
  }, 0);
function clean(ring: Point[], roundoff = false, shared?: Set<Point>): Point[] {
  const result = ring.filter((p, i) => {
    const q = ring[(i + 1) % ring.length];
    return p.x !== q.x || p.y !== q.y;
  });
  for (let i = 0; i < result.length && result.length > 3; i++) {
    const a = result[(i + result.length - 1) % result.length],
      b = result[i],
      c = result[(i + 1) % result.length];
    if (shared?.has(b)) continue;
    const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (!roundoff && cross !== 0) continue;
    const magnitude = Math.max(
      1,
      Math.abs(a.x),
      Math.abs(a.y),
      Math.abs(b.x),
      Math.abs(b.y),
      Math.abs(c.x),
      Math.abs(c.y)
    );
    const tolerance = roundoff ? Number.EPSILON * magnitude * Math.hypot(c.x - a.x, c.y - a.y) : 0;
    if (Math.abs(cross) > tolerance) continue;
    if ((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) < 0) continue;
    result.splice(i, 1);
    i = i === result.length ? -1 : Math.max(-1, i - 2);
  }
  return area(result) < 0 ? result.reverse() : result;
}

// Intern scanline endpoints so even partial overlaps share the same directed segments.
function indexPieces(polygons: Point[][]) {
  const levels = new Map<number, Map<number, Point>>();
  const rings = polygons.map(polygon =>
    clean(polygon).map(p => {
      let row = levels.get(p.y);
      if (!row) {
        row = new Map();
        levels.set(p.y, row);
      }
      if (!row.has(p.x)) row.set(p.x, p);
      return row.get(p.x)!;
    })
  );
  const rows = new Map<number, Point[]>(),
    position = new Map<Point, number>();
  for (const [y, points] of levels) {
    const row = [...points.values()].sort((a, b) => a.x - b.x);
    row.forEach((p, i) => {
      position.set(p, i);
    });
    rows.set(y, row);
  }
  const neighbours = rings.map(() => new Set<number>());
  const owners = new Map<Point, number>();
  const pieces = rings.map((ring, id) => {
    const points: Point[] = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length];
      if (a.y !== b.y) {
        points.push(a);
        continue;
      }
      const row = rows.get(a.y)!,
        step = Math.sign(b.x - a.x);
      for (let k = position.get(a)!; row[k] !== b; k += step) {
        points.push(row[k]);
        const left = row[step > 0 ? k : k - 1];
        const other = owners.get(left);
        if (other === undefined) owners.set(left, id);
        else {
          neighbours[id].add(other);
          neighbours[other].add(id);
        }
      }
    }
    return points;
  });
  return { pieces, neighbours };
}

// One shared arc is safe. Two arcs enclose a hole, and isolated contacts pinch the ring.
function attach(boundary: Map<Point, Point>, piece: Point[]) {
  let shared = 0,
    contacts = 0;
  for (let i = 0; i < piece.length; i++) {
    const a = piece[i],
      b = piece[(i + 1) % piece.length];
    if (boundary.has(a)) contacts++;
    if (boundary.get(b) === a) shared++;
  }
  if (!shared || contacts !== shared + 1) return false;
  const add: Point[] = [];
  for (let i = 0; i < piece.length; i++) {
    const a = piece[i],
      b = piece[(i + 1) % piece.length];
    if (boundary.get(b) === a) boundary.delete(b);
    else add.push(a, b);
  }
  for (let i = 0; i < add.length; i += 2) boundary.set(add[i], add[i + 1]);
  return true;
}

/** Lossless packing of non-overlapping scanline fill pieces from one water body. */
export function packWaterPolygons(polygons: Point[][]): Point[][] {
  const { pieces, neighbours } = indexPieces(polygons);
  const used = new Set<number>(),
    packed: Point[][] = [];
  for (let i = 0; i < pieces.length; i++) {
    if (used.has(i)) continue;
    const piece = pieces[i];
    const boundary = new Map(piece.map((a, j) => [a, piece[(j + 1) % piece.length]]));
    const queue = new FlatQueue();
    const visit = (id: number) => {
      used.add(id);
      for (const next of neighbours[id]) if (next > i && !used.has(next)) queue.push(next, next);
    };
    visit(i);
    while (queue.length) {
      const id = queue.pop();
      if (!used.has(id) && attach(boundary, pieces[id])) visit(id);
    }
    const ring: Point[] = [];
    let point = boundary.keys().next().value;
    while (point && boundary.has(point)) {
      ring.push(point);
      const next: Point = boundary.get(point)!;
      boundary.delete(point);
      point = next;
    }
    if (boundary.size || point !== ring[0]) throw new Error("Invalid water polygon boundary");
    packed.push(clean(ring));
  }
  const seen = new Set<Point>(),
    shared = new Set<Point>();
  for (const ring of packed)
    for (const point of ring) {
      if (seen.has(point)) shared.add(point);
      seen.add(point);
    }
  // Scanline interpolation can leave collinear knots a single floating-point step off their source edge.
  return packed.map(ring => clean(ring, true, shared));
}
