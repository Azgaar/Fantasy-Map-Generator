import type { River } from "@/model/physical/river-generator";

type SurveyRiver = Pick<River, "i" | "cells"> &
  Partial<
    Pick<
      River,
      "source" | "parent" | "points" | "width" | "discharge" | "name" | "type" | "sourceWidth" | "widthFactor"
    >
  >;

/** Sample nearby land routes and rivers in coordinates relative to the burg. */
export function fmgCityNetwork(
  graph: {
    cells: {
      r: ArrayLike<number>;
      area: ArrayLike<number>;
      p: [number, number][];
      routes?: Record<number, Record<number, number>>;
    };
    rivers?: SurveyRiver[];
    routes?: { i: number; group: string; points: number[][]; removed?: boolean }[];
  },
  cell: number,
  x: number,
  y: number,
  kmPerUnit?: number,
  reachKm?: number,
  meander?: (river: SurveyRiver) => { points: [number, number][]; widths?: number[] } | undefined
) {
  type Point = [number, number];
  const radius = 1.25 * Math.sqrt(Math.max(1, graph.cells.area?.[cell] || 0));
  const round = (v: number) => Math.round(v * 10000) / 10000;
  const sample = (path: readonly number[][], reach = radius) => {
    if (path.length < 2) return;
    let nearest = Infinity,
      along = 0;
    const distances = [0];
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        length = Math.hypot(dx, dy);
      const start = distances[i - 1];
      distances.push(start + length);
      if (!length) continue;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (length * length)));
      const gap = Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y);
      if (gap < nearest) {
        nearest = gap;
        along = start + t * length;
      }
    }
    if (nearest > radius * 0.65) return;
    const start = Math.max(0, along - reach),
      end = Math.min(distances.at(-1)!, along + reach);
    if (end - start < radius * 0.12) return;
    // Keep the nearest point explicitly, even when it lies very close to a route endpoint at the bourg.
    const bends = distances
      .flatMap((offset, i) => {
        if (offset <= start || offset >= end || i === 0 || i === path.length - 1) return [];
        const [a, b, c] = path.slice(i - 1, i + 2);
        const ux = b[0] - a[0],
          uy = b[1] - a[1],
          vx = c[0] - b[0],
          vy = c[1] - b[1];
        const length = Math.hypot(ux, uy) * Math.hypot(vx, vy);
        const turn = length ? 1 - (ux * vx + uy * vy) / length : 0;
        return turn > 0.025 ? [{ offset, turn }] : [];
      })
      .sort((a, b) => b.turn - a.turn)
      .slice(0, 2)
      .map(b => b.offset);
    const offsets = [
      ...new Set([
        start,
        ...Array.from({ length: 5 }, (_, i) => Math.max(start, Math.min(end, along + ((i - 2) * reach) / 3))),
        ...bends,
        end
      ])
    ].sort((a, b) => a - b);
    let i = 1;
    const points = offsets
      .map(offset => {
        while (i + 1 < distances.length && distances[i] < offset) i++;
        const a = path[i - 1],
          b = path[i],
          t = (offset - distances[i - 1]) / (distances[i] - distances[i - 1] || 1);
        return [
          round((a[0] + (b[0] - a[0]) * t - x) / radius),
          round((a[1] + (b[1] - a[1]) * t - y) / radius)
        ] as Point;
      })
      .filter((point, i, all) => i === 0 || point[0] !== all[i - 1][0] || point[1] !== all[i - 1][1]);
    if (points.length >= 2) return { points, startsHere: start === 0 && along <= radius * 0.65 };
  };
  const riverId = graph.cells.r[cell];
  const river = riverId ? graph.rivers?.find(r => r.i === riverId) : undefined;
  // Classic FMG saves may have only the river's cells, and use a negative cell for a map-edge outlet.
  const riverPath = river
    ? sample(river.points?.length ? river.points : river.cells.map(c => graph.cells.p[c]).filter(Boolean))
    : undefined;
  const adjacent = new Set(Object.values(graph.cells.routes?.[cell] ?? {}));
  const land = (graph.routes ?? [])
    .flatMap(route => {
      if (!route || route.removed || (route.group !== "roads" && route.group !== "trails")) return [];
      const connected = adjacent.has(route.i) || route.points.some(p => p[2] === cell);
      if (!connected) return [];
      const local = sample(route.points, radius * 1.35);
      return local ? [{ points: local.points, route }] : [];
    })
    .sort((a, b) => a.route.i - b.route.i);
  const roads = land
    .filter(r => r.route.group === "roads")
    .slice(0, 8)
    .map(r => r.points);
  const trails = land
    .filter(r => r.route.group === "trails")
    .slice(0, 4)
    .map(r => r.points);
  const real =
    kmPerUnit !== undefined &&
    Number.isFinite(kmPerUnit) &&
    kmPerUnit > 0 &&
    reachKm !== undefined &&
    Number.isFinite(reachKm) &&
    reachKm > 0;
  const metres = (v: number) => Math.round(v * 1000) / 1000;
  const at = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const clip = (a: Point, b: Point, r: number): [number, number] | undefined => {
    const dx = b[0] - a[0],
      dy = b[1] - a[1];
    let t0 = 0,
      t1 = 1;
    for (const [p, q] of [
      [-dx, a[0] + r],
      [dx, r - a[0]],
      [-dy, a[1] + r],
      [dy, r - a[1]]
    ]) {
      if (!p) {
        if (q < 0) return;
        continue;
      }
      const t = q / p;
      if (p < 0) {
        if (t > t1) return;
        t0 = Math.max(t0, t);
      } else {
        if (t < t0) return;
        t1 = Math.min(t1, t);
      }
    }
    return [t0, t1];
  };
  const pieces = (path: Point[], reach: number) => {
    const out: { points: Point[]; first: boolean; last: boolean }[] = [];
    let current: Point[] | undefined,
      first = false;
    for (let i = 1; i < path.length; i++) {
      const t = clip(path[i - 1], path[i], reach);
      if (!t) {
        if (current) out.push({ points: current, first, last: false });
        current = undefined;
        continue;
      }
      if (!current) {
        current = [at(path[i - 1], path[i], t[0])];
        first = i === 1 && t[0] === 0;
      }
      current.push(at(path[i - 1], path[i], t[1]));
      if (t[1] < 1) {
        out.push({ points: current, first, last: false });
        current = undefined;
      }
    }
    if (current) out.push({ points: current, first, last: true });
    return out;
  };
  const within = (raw: number[][], scale: number, reach: number) =>
    pieces(
      raw.map(([px, py]) => [(px - x) * scale, (py - y) * scale] as Point),
      reach
    );
  const measured = (points: Point[]) =>
    points
      .map(([px, py]) => [metres(px), metres(py)] as Point)
      .filter(([px, py], i, all) => !i || px !== all[i - 1][0] || py !== all[i - 1][1]);
  const gap = (points: Point[]) => {
    let best = Infinity;
    for (let i = 1; i < points.length; i++) {
      const [x, y] = points[i - 1];
      const dx = points[i][0] - x,
        dy = points[i][1] - y,
        length = dx * dx + dy * dy;
      const t = length ? Math.max(0, Math.min(1, -(x * dx + y * dy) / length)) : 0;
      best = Math.min(best, (x + t * dx) ** 2 + (y + t * dy) ** 2);
    }
    return best;
  };
  // Land routes intersecting the sample, whether or not they touch the burg's cell.
  const landRoutes = real
    ? (() => {
        const candidates = (graph.routes ?? [])
          .flatMap(route => {
            if (!route || route.removed || (route.group !== "roads" && route.group !== "trails")) return [];
            return within(route.points, kmPerUnit, reachKm).map(({ points }) => ({
              id: route.i,
              trail: route.group === "trails",
              points,
              gap: gap(points)
            }));
          })
          .sort((a, b) => a.gap - b.gap || Number(a.trail) - Number(b.trail) || a.id - b.id);
        let remaining = 512;
        return candidates.slice(0, 40).flatMap(({ id, trail, points }) => {
          const line = measured(points);
          if (line.length < 2 || remaining < 2) return [];
          const count = Math.min(line.length, remaining, 128);
          const kept =
            count === line.length
              ? line
              : Array.from({ length: count }, (_, i) => line[Math.round((i * (line.length - 1)) / (count - 1))]);
          remaining -= kept.length;
          return [{ id, ...(trail && { trail }), points: kept }];
        });
      })()
    : undefined;
  // FMG's actual river fragments within the same sample.
  const rivers = real
    ? (() => {
        const home = graph.cells.r[cell];
        const resample = (points: Point[]) => {
          if (points.length <= 64) return points;
          const distances = [0];
          for (let i = 1; i < points.length; i++)
            distances.push(
              distances[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
            );
          const total = distances.at(-1)!;
          let j = 1;
          return Array.from({ length: 64 }, (_, k) => {
            const offset = (total * k) / 63;
            while (j + 1 < distances.length && distances[j] < offset) j++;
            return at(points[j - 1], points[j], (offset - distances[j - 1]) / (distances[j] - distances[j - 1] || 1));
          });
        };
        const candidates = (graph.rivers ?? []).flatMap(river => {
          if (!river?.i) return [];
          // The course FMG draws (its meandering), else the river's cell anchors.
          const drawn = meander?.(river);
          const anchors = drawn?.points.length
            ? drawn.points
            : river.points?.length
              ? river.points
              : river.cells.map(c => graph.cells.p[c]).filter(Boolean);
          const course = anchors.map(([px, py]) => [(px - x) * kmPerUnit, (py - y) * kmPerUnit] as Point);
          const parts = pieces(course, reachKm).filter(p => p.points.length >= 2);
          if (!parts.length) return [];
          const gaps = parts.map(p => gap(p.points));
          const nearest = parts[gaps.indexOf(Math.min(...gaps))];
          // A tributary keeps the piece that reaches its confluence.
          const tributary = !!river.parent && river.parent !== river.i;
          const piece = (tributary && parts.find(p => p.last)) || nearest;
          // FMG's drawn width where the river comes nearest the burg (its confluence for a tributary).
          let widthKm = river.width || 0;
          if (drawn?.widths?.length === anchors.length) {
            let best = Infinity;
            const target = tributary && piece.last ? course.length - 1 : -1;
            course.forEach(([px, py], i) => {
              const d = target >= 0 ? Math.abs(i - target) : Math.hypot(px, py);
              if (d < best) {
                best = d;
                widthKm = drawn.widths![i] * kmPerUnit;
              }
            });
          }
          return [{ river, piece, tributary, widthKm, gap: gap(piece.points) }];
        });
        const connected = new Set([home]);
        for (let size = 0; size !== connected.size; ) {
          size = connected.size;
          for (const { river, tributary, piece } of candidates) {
            if (!tributary || !piece.last) continue;
            const parent = river.parent!;
            if (connected.has(river.i)) connected.add(parent);
            if (connected.has(parent)) connected.add(river.i);
          }
        }
        const found = candidates
          .sort(
            (a, b) =>
              Number(b.river.i === home) - Number(a.river.i === home) ||
              Number(connected.has(b.river.i)) - Number(connected.has(a.river.i)) ||
              a.gap - b.gap
          )
          .slice(0, 6);
        const ids = new Set(found.map(f => f.river.i));
        return found.map(({ river, piece, tributary, widthKm }) => ({
          id: river.i,
          ...(river.name ? { name: String(river.name).slice(0, 80) } : {}),
          ...(river.type ? { type: String(river.type).slice(0, 40) } : {}),
          widthKm: round(Math.max(0, Math.min(20, widthKm))),
          ...(river.discharge !== undefined && Number.isFinite(river.discharge)
            ? { discharge: Math.round(river.discharge) }
            : {}),
          points: measured(resample(piece.points)),
          ...(piece.first ? { source: true } : {}),
          ...(river.i === home ? { town: true } : {}),
          ...(tributary && piece.last && ids.has(river.parent!) ? { joins: river.parent } : {})
        }));
      })()
    : undefined;
  return {
    ...(real ? { unitKm: round(radius * kmPerUnit!), reachKm: round(reachKm!) } : {}),
    ...(real ? { rivers, landRoutes } : {}),
    river:
      riverPath && river
        ? {
            points: riverPath.points,
            widthKm: round(Math.max(0, Math.min(20, river.width || 0))),
            headwater: (river.source ?? river.cells[0]) === cell || riverPath.startsHere || undefined
          }
        : undefined,
    roads: roads.length ? roads : undefined,
    trails: trails.length ? trails : undefined
  };
}
