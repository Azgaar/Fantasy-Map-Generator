import { Routes } from "@/model/economy/routes-generator";
import { getKmInDistanceUnit, heightToMeters } from "@/model/units";

type Relief = "flat" | "ascent" | "descent" | "valley" | "ridge";

interface Approach {
  bearing_deg: number;
  route_id: string;
  group: "roads" | "trails";
  kind: string;
  through: boolean;
  followsRiver: boolean;
  relief: Relief;
}

function relief(heights: number[]): Relief {
  const first = heights[0],
    last = heights.at(-1)!;
  const tolerance = 40;
  if (Math.min(...heights) < Math.min(first, last) - tolerance) return "valley";
  if (Math.max(...heights) > Math.max(first, last) + tolerance) return "ridge";
  if (last - first > tolerance) return "ascent";
  if (first - last > tolerance) return "descent";
  return "flat";
}

function corridor(cell: number, cells: number[]) {
  const { p, h, r } = pack.cells;
  const [x, y] = p[cell];
  const km = options.map.units.distance.scale * (getKmInDistanceUnit() || 1);
  const radius = Math.max(12 / km, 2 * (grid.spacing || 0));
  const heights: number[] = [];
  const rivers = new Set<number>();
  let followsRiver = false;
  for (const id of cells) {
    if (Math.hypot(p[id][0] - x, p[id][1] - y) > radius) break;
    heights.push(heightToMeters(h[id]));
    if (r[id] && rivers.has(r[id])) followsRiver = true;
    rivers.add(r[id]);
  }
  return { relief: relief(heights), followsRiver };
}

const classes = new Set(["royal", "main", "market", "town", "local", "trail", "footpath"]);

export function readRoads(cell: number) {
  const connections = Object.entries(pack.cells.routes[cell] ?? {});
  const roadBearings: Approach[] = [];
  let seaRoute = false;
  for (const [key, id] of connections) {
    const route = Routes.byId(id);
    if (!route) continue;
    if (route.group === "searoutes" || route.group === "traderoutes") {
      seaRoute = true;
      continue;
    }
    const neighbour = Number(key);
    if (route.group === "airroutes" || pack.cells.h[neighbour] < 20) continue;
    const { points } = route;
    // A through-route has two arms. Find this edge even if a route revisits the burg.
    const at = points.findIndex(
      (p, i) => p[2] === cell && (points[i - 1]?.[2] === neighbour || points[i + 1]?.[2] === neighbour)
    );
    const arm = at < 0 ? [] : points[at - 1]?.[2] === neighbour ? points.slice(0, at + 1).reverse() : points.slice(at);
    const [x, y] = arm[0] ?? pack.cells.p[cell];
    const [nx, ny] = arm[1] ?? pack.cells.p[neighbour];
    const kind = "type" in route && typeof route.type === "string" && classes.has(route.type) ? route.type : undefined;
    const trail = route.group === "trails" || kind === "trail" || kind === "footpath";
    roadBearings.push({
      bearing_deg: ((Math.atan2(nx - x, y - ny) * 180) / Math.PI + 360) % 360,
      route_id: String(id),
      kind: kind ?? (trail ? "trail" : "main"),
      group: trail ? "trails" : "roads",
      through: connections.some(
        ([other, routeId]) => other !== key && routeId === id && pack.cells.h[Number(other)] >= 20
      ),
      ...corridor(cell, arm.length ? arm.map(p => p[2]) : [cell, neighbour])
    });
  }
  roadBearings.sort((a, b) => a.bearing_deg - b.bearing_deg);
  return { roadBearings, seaRoute };
}
