import Alea from "alea";
import { type CurveFactory, curveCatmullRom, line } from "d3";
import Delaunator from "delaunator";
import type { Label } from "@/model/annotations/labels-generator";
import { Pack } from "@/model/graph/pack-generator";
import type { Point } from "@/model/graph/voronoi";
import type { River } from "@/model/physical/river-generator";
import { Rivers } from "@/model/physical/river-generator";
import type { Burg } from "@/model/political/burgs-generator";
import { Tags } from "@/model/tags";
import { isLand } from "@/utils/height-utils";
import { getAdjective, replaceWholeWord } from "@/utils/language-utils";
import { log } from "@/utils/logger";
import { distanceSquared, rn } from "@/utils/number-utils";
import { curveLength, findPath } from "@/utils/path-utils";
import { ra, rw } from "@/utils/probability-utils";
import { round } from "@/utils/string-utils";
import { requireName, requireOneOf } from "@/utils/validation-utils";

const ROUTES_SHARP_ANGLE = 135;
const ROUTES_VERY_SHARP_ANGLE = 115;

const MIN_PASSABLE_SEA_TEMP = -4;
const RIVER_TYPE_MODIFIER = 1.5;
const ROUTE_TYPE_MODIFIERS: Record<string, number> = {
  "-1": 1, // coastline
  "-2": 1.8, // sea
  "-3": 4, // open sea
  "-4": 6, // ocean
  default: 8 // far ocean
};

export const UNNAMED_ROUTE = "Unnamed route segment";

// name generator data
const models: Record<string, Record<string, number>> = {
  roads: {
    burg_suffix: 3,
    prefix_suffix: 6,
    the_descriptor_prefix_suffix: 2,
    the_descriptor_burg_suffix: 1
  },
  trails: { burg_suffix: 8, prefix_suffix: 1, the_descriptor_burg_suffix: 1 },
  searoutes: {
    burg_suffix: 4,
    prefix_suffix: 2,
    the_descriptor_prefix_suffix: 1
  }
};

const prefixes: string[] = [
  "King",
  "Queen",
  "Military",
  "Old",
  "New",
  "Ancient",
  "Royal",
  "Imperial",
  "Great",
  "Grand",
  "High",
  "Silver",
  "Dragon",
  "Shadow",
  "Star",
  "Mystic",
  "Whisper",
  "Eagle",
  "Golden",
  "Crystal",
  "Enchanted",
  "Frost",
  "Moon",
  "Sun",
  "Thunder",
  "Phoenix",
  "Sapphire",
  "Celestial",
  "Wandering",
  "Echo",
  "Twilight",
  "Crimson",
  "Serpent",
  "Iron",
  "Forest",
  "Flower",
  "Whispering",
  "Eternal",
  "Frozen",
  "Rain",
  "Luminous",
  "Stardust",
  "Arcane",
  "Glimmering",
  "Jade",
  "Ember",
  "Azure",
  "Gilded",
  "Divine",
  "Shadowed",
  "Cursed",
  "Moonlit",
  "Sable",
  "Everlasting",
  "Amber",
  "Nightshade",
  "Wraith",
  "Scarlet",
  "Platinum",
  "Whirlwind",
  "Obsidian",
  "Ethereal",
  "Ghost",
  "Spike",
  "Dusk",
  "Raven",
  "Spectral",
  "Burning",
  "Verdant",
  "Copper",
  "Velvet",
  "Falcon",
  "Enigma",
  "Glowing",
  "Silvered",
  "Molten",
  "Radiant",
  "Astral",
  "Wild",
  "Flame",
  "Amethyst",
  "Aurora",
  "Shadowy",
  "Solar",
  "Lunar",
  "Whisperwind",
  "Fading",
  "Titan",
  "Dawn",
  "Crystalline",
  "Jeweled",
  "Sylvan",
  "Twisted",
  "Ebon",
  "Thorn",
  "Cerulean",
  "Halcyon",
  "Infernal",
  "Storm",
  "Eldritch",
  "Sapphire",
  "Crimson",
  "Tranquil",
  "Paved"
];

const descriptors = [
  "Great",
  "Shrouded",
  "Sacred",
  "Fabled",
  "Frosty",
  "Winding",
  "Echoing",
  "Serpentine",
  "Breezy",
  "Misty",
  "Rustic",
  "Silent",
  "Cobbled",
  "Cracked",
  "Shaky",
  "Obscure"
];

const suffixes: Record<string, Record<string, number>> = {
  roads: { road: 7, route: 3, way: 2, highway: 1 },
  trails: { trail: 4, path: 1, track: 1, pass: 1 },
  searoutes: { route: 5, lane: 2, passage: 1, "water way": 1 }
};

export type RoutePoint = [x: number, y: number, cellId: number];

export interface Route {
  i: number;
  name?: string;
  group: string;
  feature: number;
  points: RoutePoint[];
  cells?: number[];
  merged?: boolean;
  length?: number;
  lock?: boolean;
  label?: Label;
  note?: string;
  tags?: string[];
}

type RiverEdge = { riverId: number; fromIndex: number };

type RiverRun = {
  startIdx: number; // first route-cell index of the run
  endIdx: number; // last route-cell index of the run (shared with the next run at confluences)
  riverId: number;
  direction: 1 | -1; // +1 if the route runs downstream (source->mouth), -1 if upstream
  firstCanonicalIndexInRiver: number; // river.cells index of the run's source-most cell
};

class RoutesModule {
  private connections = new Set<number>(); // directed cell pairs, see pairKey
  private riverEdges: Map<number, Map<number, RiverEdge>> = new Map();
  private riversById: Map<number, River> = new Map();
  private riverGeometryCache: Map<number, { points: Point[]; anchorIndices: number[] }> = new Map();
  private impassable: Uint8Array = new Uint8Array(0);

  /** Rename a route */
  rename(routeId: number, name: string): void {
    const route = this.byId(routeId);
    if (!route) throw new Error(`Route ${routeId} does not exist`);
    const old = route.name;
    route.name = requireName(name);
    if (route.label?.text)
      route.label.text = replaceWholeWord(route.label.text, old ?? "", route.name) ?? route.label.text;
  }

  regenerate(): void {
    const lockedRoutes = pack.routes.filter(route => route.lock).map((route, index) => ({ ...route, i: index }));
    this.generate(lockedRoutes, Math.random());
    this.defineNames();
  }

  /** Name the routes that have no name: after the burgs they are named for have theirs */
  defineNames(): void {
    for (const route of pack.routes) route.name ??= this.generateName(route);
  }

  generate(lockedRoutes: Route[] = [], randomSeed?: number) {
    Math.random = Alea(randomSeed ?? options.map.seed);
    this.connections.clear();
    this.buildRiverEdges();
    this.impassable = this.getImpassableCells();
    lockedRoutes.forEach((route: Route) => {
      this.addConnections(route.points.map(p => p[2]));
    });

    pack.routes = this.createRoutesData(lockedRoutes);
    pack.cells.routes = this.buildLinks(pack.routes);
  }

  /** Mask of the cells of impassable zones: no route or land journey crosses them */
  getImpassableCells(): Uint8Array {
    const mask = new Uint8Array(pack.cells.h.length);
    for (const zone of pack.zones ?? []) {
      if (zone.impassable) for (const cell of zone.cells) mask[cell] = 1;
    }
    return mask;
  }

  private sortBurgsByFeature(burgs: Burg[]) {
    const burgsByFeature: Record<number, Burg[]> = {};
    const capitalsByFeature: Record<number, Burg[]> = {};
    const portsByFeature: Record<number, Burg[]> = {};

    const addBurg = (collection: Record<number, Burg[]>, feature: number, burg: Burg) => {
      if (!collection[feature]) collection[feature] = [];
      collection[feature].push(burg);
    };

    for (const burg of burgs) {
      if (burg.i && !burg.removed) {
        const { feature, capital, port } = burg;
        if (feature === undefined) continue;
        addBurg(burgsByFeature, feature, burg);
        if (capital) addBurg(capitalsByFeature, feature, burg);
        if (port) addBurg(portsByFeature, port, burg);
      }
    }

    return { burgsByFeature, capitalsByFeature, portsByFeature };
  }

  // Urquhart graph is obtained by removing the longest edge from each triangle in the Delaunay triangulation
  // this gives us an aproximation of a desired road network, i.e. connections between burgs
  // code from https://observablehq.com/@mbostock/urquhart-graph
  private calculateUrquhartEdges(points: Point[]) {
    if (points.length < 2) return []; // No connection for less than 2 points
    if (points.length === 2) return [[0, 1]]; // Direct connection for exactly two points

    const score = (p0: number, p1: number) => distanceSquared(points[p0], points[p1]);

    const { halfedges, triangles } = Delaunator.from(points);
    const n = triangles.length;

    const removed = new Uint8Array(n);
    const edges = [];

    for (let e = 0; e < n; e += 3) {
      const p0 = triangles[e],
        p1 = triangles[e + 1],
        p2 = triangles[e + 2];

      const p01 = score(p0, p1),
        p12 = score(p1, p2),
        p20 = score(p2, p0);

      removed[
        p20 > p01 && p20 > p12
          ? Math.max(e + 2, halfedges[e + 2])
          : p12 > p01 && p12 > p20
            ? Math.max(e + 1, halfedges[e + 1])
            : Math.max(e, halfedges[e])
      ] = 1;
    }

    for (let e = 0; e < n; ++e) {
      if (e > halfedges[e] && !removed[e]) {
        const t0 = triangles[e];
        const t1 = triangles[e % 3 === 2 ? e - 2 : e + 1];
        edges.push([t0, t1]);
      }
    }

    return edges;
  }

  getLandPathCost(current: number, next: number) {
    if (pack.cells.h[next] < 20) return Infinity; // ignore water cells
    if (this.impassable[next]) return Infinity;

    const habitability = options.map.biomes.list[pack.cells.biome[next]].habitability;
    if (!habitability) return Infinity; // inhabitable cells are not passable (e.g. glacier)

    const distanceCost = distanceSquared(pack.cells.p[current], pack.cells.p[next]);
    const habitabilityModifier = 1 + Math.max(100 - habitability, 0) / 1000; // [1, 1.1];
    const heightModifier = 1 + Math.max(pack.cells.h[next] - 25, 0) / 25; // [1, 4]
    const connectionModifier = this.connections.has(pairKey(current, next)) ? 0.5 : 1;
    const burgModifier = pack.cells.burg[next] ? 1 : 3;

    const pathCost = distanceCost * habitabilityModifier * heightModifier * connectionModifier * burgModifier;
    return pathCost;
  }

  getWaterPathCost(current: number, next: number) {
    const { h, r, p, t, g } = pack.cells;
    if (this.impassable[next]) return Infinity;
    const connectionModifier = this.connections.has(pairKey(current, next)) ? 0.5 : 1;

    if (h[next] >= 20) {
      // land cell: only navigable via a river, and only along the actual river course
      if (!Rivers.isNavigable(next)) return Infinity;
      if (!this.riverEdges.get(current)?.has(next)) return Infinity;
      return distanceSquared(p[current], p[next]) * RIVER_TYPE_MODIFIER * connectionModifier;
    }

    // leaving a land cell into water
    if (h[current] >= 20) {
      if (r[current]) {
        // river-land cell: must follow the river's recorded outlet
        if (!this.riverEdges.get(current)?.has(next)) return Infinity;
      } else {
        // coastal port cell: must leave through its haven, the water cell the burg was shifted
        // towards — otherwise the rendered route cuts across the land to reach the burg
        const haven = pack.cells.haven?.[current];
        if (haven && haven !== next) return Infinity;
      }
    }
    if (grid.cells.temp[g[next]] < MIN_PASSABLE_SEA_TEMP) return Infinity;

    const distanceCost = distanceSquared(p[current], p[next]);
    const typeModifier = ROUTE_TYPE_MODIFIERS[t[next]] || ROUTE_TYPE_MODIFIERS.default;
    return distanceCost * typeModifier * connectionModifier;
  }

  private createCostEvaluator({ isWater }: { isWater: boolean }) {
    return isWater ? this.getWaterPathCost.bind(this) : this.getLandPathCost.bind(this);
  }

  private getRouteSegments(pathCells: number[]) {
    const segments = [];
    let segment = [];

    for (let i = 0; i < pathCells.length; i++) {
      const cellId = pathCells[i];
      const nextCellId = pathCells[i + 1];
      const isConnected =
        this.connections.has(pairKey(cellId, nextCellId)) || this.connections.has(pairKey(nextCellId, cellId));

      if (isConnected) {
        if (segment.length) {
          // segment stepped into existing segment
          segment.push(pathCells[i]);
          segments.push(segment);
          segment = [];
        }
        continue;
      }

      segment.push(pathCells[i]);
    }

    if (segment.length > 1) segments.push(segment);

    return segments;
  }

  /** A water route may only reach its destination cell from a legitimate approach */
  private createWaterExitCheck(exit: number) {
    return (next: number, current?: number) => {
      if (next !== exit) return false;
      if (current === undefined) return true;
      // river port: approach along the river course
      if (this.riverEdges.get(current)?.has(next)) return true;
      // coastal port: approach only over water, through the haven the burg was shifted towards
      if (pack.cells.h[current] >= 20) return false;
      const haven = pack.cells.haven?.[exit];
      return !haven || current === haven;
    };
  }

  private findPathSegments({ isWater, start, exit }: { isWater: boolean; start: number; exit: number }) {
    const getCost = this.createCostEvaluator({ isWater });
    const isExit = isWater ? this.createWaterExitCheck(exit) : (next: number) => next === exit;
    const pathCells = findPath(start, isExit, getCost, pack);
    if (!pathCells) return [];
    const segments = this.getRouteSegments(pathCells);
    return segments;
  }

  /**
   * Cell chain of a sea route between two cells, or null if they are not connected by water.
   * Follows the same rules as generated searoutes: ports are left and entered through their
   * haven, navigable rivers are passable, colder seas are not, and existing routes are cheap.
   */
  findWaterPath(start: number, exit: number): number[] | null {
    this.impassable = this.getImpassableCells();
    return this.findWaterCells(start, exit);
  }

  private findWaterCells(start: number, exit: number): number[] | null {
    return findPath(start, this.createWaterExitCheck(exit), this.getWaterPathCost.bind(this), pack);
  }

  /** Sea route geometry for a cell chain: burg positions at ports, meandering along river runs */
  getWaterPoints(cells: number[]): RoutePoint[] {
    // only the chain's own cells are read, so this skips preparePointsArray's whole-map allocation
    return this.addMeandering(
      cells,
      cells.map(cellId => this.getCellAnchor(cellId))
    );
  }

  private generateMainRoads() {
    log.time("generateMainRoads");
    const { capitalsByFeature } = this.sortBurgsByFeature(pack.burgs);
    const mainRoads: Route[] = [];

    for (const [key, featureCapitals] of Object.entries(capitalsByFeature)) {
      const points = featureCapitals.map(burg => [burg.x, burg.y] as Point);
      const urquhartEdges = this.calculateUrquhartEdges(points);
      urquhartEdges.forEach(([fromId, toId]) => {
        const start = featureCapitals[fromId].cell;
        const exit = featureCapitals[toId].cell;

        const segments = this.findPathSegments({ isWater: false, start, exit });
        for (const segment of segments) {
          this.addConnections(segment);
          mainRoads.push({ feature: Number(key), cells: segment } as Route);
        }
      });
    }

    log.timeEnd("generateMainRoads");
    return mainRoads;
  }

  private addConnections(segment: number[]) {
    for (let i = 0; i < segment.length; i++) {
      const cellId = segment[i];
      const nextCellId = segment[i + 1];
      if (nextCellId !== undefined) {
        this.connections.add(pairKey(cellId, nextCellId));
        this.connections.add(pairKey(nextCellId, cellId));
      }
    }
  }

  private generateTrails() {
    log.time("generateTrails");
    const { burgsByFeature } = this.sortBurgsByFeature(pack.burgs);
    const trails: Route[] = [];

    for (const [key, featureBurgs] of Object.entries(burgsByFeature)) {
      const points = featureBurgs.map(burg => [burg.x, burg.y] as Point);
      const urquhartEdges = this.calculateUrquhartEdges(points);
      urquhartEdges.forEach(([fromId, toId]) => {
        const start = featureBurgs[fromId].cell;
        const exit = featureBurgs[toId].cell;

        const segments = this.findPathSegments({ isWater: false, start, exit });
        for (const segment of segments) {
          this.addConnections(segment);
          trails.push({ feature: Number(key), cells: segment } as Route);
        }
      });
    }

    log.timeEnd("generateTrails");
    return trails;
  }

  private generateSeaRoutes() {
    log.time("generateSeaRoutes");
    const { portsByFeature } = this.sortBurgsByFeature(pack.burgs);
    const seaRoutes: Route[] = [];

    for (const [featureId, featurePorts] of Object.entries(portsByFeature)) {
      const points = featurePorts.map(burg => [burg.x, burg.y] as Point);
      const urquhartEdges = this.calculateUrquhartEdges(points);

      urquhartEdges.forEach(([fromId, toId]) => {
        const start = featurePorts[fromId].cell;
        const exit = featurePorts[toId].cell;
        const segments = this.findPathSegments({ isWater: true, start, exit });
        for (const segment of segments) {
          this.addConnections(segment);
          seaRoutes.push({ feature: Number(featureId), cells: segment } as Route);
        }
      });
    }

    log.timeEnd("generateSeaRoutes");
    return seaRoutes;
  }

  private preparePointsArray(): Point[] {
    return pack.cells.p.map((_point, cellId) => this.getCellAnchor(cellId));
  }

  /** the anchors of a path's own cells, indexed by cell: one route needs no whole-map array */
  private getPathAnchors(cells: number[]): Point[] {
    const anchors: Point[] = [];
    for (const cell of cells) anchors[cell] = this.getCellAnchor(cell);
    return anchors;
  }

  /** The point a route passes through in a cell: the burg's position at a port, the cell centre otherwise */
  private getCellAnchor(cellId: number): Point {
    const { cells, burgs } = pack;
    const burgId = cells.burg[cellId];
    if (burgId) return [burgs[burgId].x, burgs[burgId].y];
    const [x, y] = cells.p[cellId];
    return [x, y];
  }

  // Group consecutive route cells that follow a single river in one direction into maximal runs.
  // A run ends at a confluence (riverId change) or when the route leaves the river course; the
  // confluence cell is shared as the last cell of one run and the first of the next.
  private findRiverRuns(cells: number[]): RiverRun[] {
    const runs: RiverRun[] = [];

    let k = 0;
    while (k < cells.length - 1) {
      const edge = this.riverEdges.get(cells[k])?.get(cells[k + 1]);
      const reverseEdge = edge ? this.riverEdges.get(cells[k + 1])?.get(cells[k]) : undefined;
      if (!edge || !reverseEdge) {
        k++;
        continue;
      }

      const direction: 1 | -1 = reverseEdge.fromIndex === edge.fromIndex + 1 ? 1 : -1;
      const { riverId } = edge;
      let endIdx = k + 1;
      let prevToIndex = reverseEdge.fromIndex;

      // Extend the run while each step stays on the same river, contiguous and same-direction.
      while (endIdx + 1 < cells.length) {
        const ahead = this.riverEdges.get(cells[endIdx])?.get(cells[endIdx + 1]);
        if (!ahead || ahead.riverId !== riverId || ahead.fromIndex !== prevToIndex) break;
        const aheadReverse = this.riverEdges.get(cells[endIdx + 1])?.get(cells[endIdx]);
        if (!aheadReverse || aheadReverse.fromIndex - ahead.fromIndex !== direction) break;
        prevToIndex = aheadReverse.fromIndex;
        endIdx++;
      }

      const firstCanonicalIndexInRiver = direction === 1 ? edge.fromIndex : prevToIndex;
      runs.push({ startIdx: k, endIdx, riverId, direction, firstCanonicalIndexInRiver });
      k = endIdx;
    }

    return runs;
  }

  private getRiverGeometry(river: River): { points: Point[]; anchorIndices: number[] } {
    const cached = this.riverGeometryCache.get(river.i);
    if (cached) return cached;

    const geometry = Rivers.getCourse(river.cells, river.points);

    this.riverGeometryCache.set(river.i, geometry);
    return geometry;
  }

  private emitRiverRun(run: RiverRun, cells: number[], result: RoutePoint[]): void {
    const runCells = cells.slice(run.startIdx, run.endIdx + 1);
    const river = this.riversById.get(run.riverId);
    if (!river) return;

    const { points, anchorIndices } = this.getRiverGeometry(river);

    const lo = run.firstCanonicalIndexInRiver;
    const hi = lo + runCells.length - 1;
    const startPoint = anchorIndices[lo];
    const endPoint = anchorIndices[hi];
    let slicePoints: Point[] = points.slice(startPoint, endPoint + 1).map(point => [point[0], point[1]]);
    let sliceAnchorIndices = anchorIndices.slice(lo, hi + 1).map(idx => idx - startPoint);

    // Reverse for upstream routes so the output runs in route order.
    if (run.direction === -1) {
      const total = slicePoints.length;
      slicePoints = slicePoints.slice().reverse();
      sliceAnchorIndices = sliceAnchorIndices
        .slice()
        .reverse()
        .map(idx => total - 1 - idx);
    }

    let nextAnchorPtr = 0;
    let currentCellId = runCells[0];
    const skipFirst = result.length > 0 && result[result.length - 1][2] === runCells[0];
    for (let pk = 0; pk < slicePoints.length; pk++) {
      if (nextAnchorPtr < sliceAnchorIndices.length && sliceAnchorIndices[nextAnchorPtr] === pk) {
        currentCellId = runCells[nextAnchorPtr];
        nextAnchorPtr++;
      }
      if (pk === 0 && skipFirst) continue;
      result.push([slicePoints[pk][0], slicePoints[pk][1], currentCellId]);
    }
  }

  addMeandering(cells: number[], anchors: Point[]): RoutePoint[] {
    const runs = this.findRiverRuns(cells);
    const result: RoutePoint[] = [];
    let runPtr = 0;
    let i = 0;

    while (i < cells.length) {
      if (runPtr < runs.length && runs[runPtr].startIdx === i) {
        const run = runs[runPtr++];
        this.emitRiverRun(run, cells, result);
        i = run.endIdx; // the run's last cell may start the next run (confluence)
      } else {
        const alreadyEmitted = result.length > 0 && result[result.length - 1][2] === cells[i];
        if (!alreadyEmitted) result.push([anchors[i][0], anchors[i][1], cells[i]]);
        i++;
      }
    }

    return result;
  }

  private getPoints(group: string, cells: number[], points: Point[]): RoutePoint[] {
    if (group === "searoutes") {
      const anchors = cells.map(cellId => points[cellId]);
      return this.addMeandering(cells, anchors);
    }

    // resolve sharp angles
    const data = cells.map((cellId): RoutePoint => [...points[cellId], cellId]);
    for (let i = 1; i < cells.length - 1; i++) {
      const cellId = cells[i];
      if (pack.cells.burg[cellId]) continue;

      const [prevX, prevY] = data[i - 1];
      const [currX, currY] = data[i];
      const [nextX, nextY] = data[i + 1];

      const dAx = prevX - currX;
      const dAy = prevY - currY;
      const dBx = nextX - currX;
      const dBy = nextY - currY;
      const angle = Math.abs((Math.atan2(dAx * dBy - dAy * dBx, dAx * dBx + dAy * dBy) * 180) / Math.PI);

      if (angle < ROUTES_SHARP_ANGLE) {
        const middleX = (prevX + nextX) / 2;
        const middleY = (prevY + nextY) / 2;
        let newX: number, newY: number;

        if (angle < ROUTES_VERY_SHARP_ANGLE) {
          newX = rn((currX + middleX * 2) / 3, 2);
          newY = rn((currY + middleY * 2) / 3, 2);
        } else {
          newX = rn((currX + middleX) / 2, 2);
          newY = rn((currY + middleY) / 2, 2);
        }

        if (Pack.findCell(newX, newY) === cellId) {
          data[i] = [newX, newY, cellId];
          points[cellId] = [data[i][0], data[i][1]]; // change cell coordinate for all routes
        }
      }
    }

    return data;
  }

  // merge routes so that the last cell of one route is the first cell of the next route
  private mergeRoutes(routes: Route[]): Route[] {
    const byStart = new Map<number, number[]>(); // route indices by first cell, ascending
    routes.forEach(({ cells }, index) => {
      const start = cells!.at(0)!;
      byStart.get(start)?.push(index) ?? byStart.set(start, [index]);
    });

    for (let routesMerged = 1; routesMerged; ) {
      routesMerged = 0;
      for (let i = 0; i < routes.length; i++) {
        const thisRoute = routes[i];
        if (thisRoute.merged) continue;

        // the next unmerged route after the last one joined that starts where this one ends
        for (let j = i; ; ) {
          const next = byStart.get(thisRoute.cells!.at(-1)!)?.find(k => k > j && !routes[k].merged);
          if (next === undefined) break;
          routesMerged++;
          thisRoute.cells = thisRoute.cells!.concat(routes[next].cells!.slice(1));
          routes[next].merged = true;
          j = next;
        }
      }
    }

    return routes;
  }

  private createRoutesData(routes: Route[]) {
    const seaRoutes = this.generateSeaRoutes();
    const mainRoads = this.generateMainRoads();
    const trails = this.generateTrails();
    const pointsArray = this.preparePointsArray();

    for (const { feature, cells, merged } of this.mergeRoutes(mainRoads)) {
      if (merged) continue;
      const points = this.getPoints("roads", cells!, pointsArray);
      routes.push({ i: routes.length, group: "roads", feature, points, tags: [] });
    }

    for (const { feature, cells, merged } of this.mergeRoutes(trails)) {
      if (merged) continue;
      const points = this.getPoints("trails", cells!, pointsArray);
      routes.push({ i: routes.length, group: "trails", feature, points, tags: [] });
    }

    for (const { feature, cells, merged } of this.mergeRoutes(seaRoutes)) {
      if (merged) continue;
      const points = this.getPoints("searoutes", cells!, pointsArray);
      routes.push({ i: routes.length, group: "searoutes", feature, points, tags: [] });
    }

    return routes;
  }

  // direction-aware river graph derived from pack.rivers
  private buildRiverEdges() {
    this.riverEdges = new Map();
    this.riversById = new Map();
    this.riverGeometryCache = new Map();
    for (const river of pack.rivers) {
      this.riversById.set(river.i, river);
      if (!river.cells || river.cells.length < 2) continue;
      for (let i = 0; i < river.cells.length - 1; i++) {
        const a = river.cells[i];
        const b = river.cells[i + 1];
        if (a < 0 || b < 0) continue;
        if (!this.riverEdges.has(a)) this.riverEdges.set(a, new Map());
        if (!this.riverEdges.has(b)) this.riverEdges.set(b, new Map());
        this.riverEdges.get(a)!.set(b, { riverId: river.i, fromIndex: i });
        this.riverEdges.get(b)!.set(a, { riverId: river.i, fromIndex: i + 1 });
      }
    }
  }

  /** custom route groups (old maps, the route groups editor) can miss a style entry - without
   * one the style editor's edits are DOM-only and presets drop the group */
  ensureRouteGroupStyles(): void {
    const { groups } = styles.routes;
    const template = groups.roads || Object.values(groups)[0];
    if (!template) return;
    // presets are also applied on initial page load, before any map (and its routes) exists
    for (const group of new Set((pack.routes ?? []).map(route => route.group))) {
      if (!groups[group]) groups[group] = structuredClone(template);
    }
  }

  buildLinks(routes: Route[]): Record<number, Record<number, number>> {
    const links: Record<number, Record<number, number>> = {};

    for (const { points, i: routeId } of routes) {
      const cells = points.map(p => p[2]);

      for (let i = 0; i < cells.length - 1; i++) {
        const cellId = cells[i];
        const nextCellId = cells[i + 1];

        if (cellId !== nextCellId) {
          if (!links[cellId]) links[cellId] = {};
          links[cellId][nextCellId] = routeId;

          if (!links[nextCellId]) links[nextCellId] = {};
          links[nextCellId][cellId] = routeId;
        }
      }
    }

    return links;
  }

  // utility functions
  isConnected(cellId: number): boolean {
    const routes = pack.cells.routes;
    return routes[cellId] && Object.keys(routes[cellId]).length > 0;
  }

  getNextId() {
    return pack.routes.length ? Math.max(...pack.routes.map(r => r.i)) + 1 : 0;
  }

  /** Give each cell off the routes system a trail to it by land */
  connect(...cellIds: number[]): void {
    this.impassable = this.getImpassableCells();
    for (const cellId of cellIds) this.connectCell(cellId);
  }

  private connectCell(cellId: number): void {
    const getCost = this.createCostEvaluator({ isWater: false });
    const isExit = (c: number) => isLand(c, pack) && this.isConnected(c);
    const pathCells = findPath(cellId, isExit, getCost, pack);
    if (!pathCells) return;

    const points = this.getPoints("trails", pathCells, this.getPathAnchors(pathCells));
    const feature = pack.cells.f[cellId];
    const routeId = this.getNextId();
    const newRoute: Route = { i: routeId, group: "trails", feature, points, tags: [] };
    pack.routes.push(newRoute);

    const addConnection = (from: number, to: number, routeId: number) => {
      const routes = pack.cells.routes;

      if (!routes[from]) routes[from] = {};
      routes[from][to] = routeId;

      if (!routes[to]) routes[to] = {};
      routes[to][from] = routeId;
    };

    for (let i = 0; i < pathCells.length; i++) {
      const currentCell = pathCells[i];
      const nextCellId = pathCells[i + 1];
      if (nextCellId !== undefined) addConnection(currentCell, nextCellId, routeId);
    }
  }

  areConnected(from: number, to: number): boolean {
    const routeId = pack.cells.routes[from]?.[to];
    return routeId !== undefined;
  }

  getRoute(from: number, to: number) {
    const routeId = pack.cells.routes[from]?.[to];
    if (routeId === undefined) return null;

    const route = this.byId(routeId);
    if (!route) return null;

    return route;
  }

  hasRoad(cellId: number): boolean {
    const connections = pack.cells.routes[cellId];
    if (!connections) return false;

    return Object.values(connections).some(routeId => {
      const route = this.byId(routeId);
      if (!route) return false;
      return route.group === "roads";
    });
  }

  isCrossroad(cellId: number): boolean {
    const connections = pack.cells.routes[cellId];
    if (!connections) return false;
    if (Object.keys(connections).length > 3) return true;
    const roadConnections = Object.values(connections).filter(routeId => {
      const route = this.byId(routeId);
      return route?.group === "roads";
    });
    return roadConnections.length > 2;
  }

  /** Build a route between two burgs along the cheapest path: roads and trails by land, searoutes by water. Returns its id */
  add(fromBurgId: number, toBurgId: number, group: string): number {
    const groups = Object.keys(styles.routes.groups);
    requireOneOf(group, groups, "The group");
    const [from, to] = [fromBurgId, toBurgId].map(id => {
      const burg = pack.burgs[id];
      if (!id || !burg || burg.removed) throw new Error(`Burg ${id} does not exist`);
      return burg;
    });
    if (from === to) throw new Error("A route connects two different burgs");

    const isWater = group === "searoutes";
    this.impassable = this.getImpassableCells();
    const cells = isWater
      ? this.findWaterCells(from.cell, to.cell)
      : findPath(from.cell, (next: number) => next === to.cell, this.getLandPathCost.bind(this), pack);
    if (!cells) throw new Error(`There is no ${isWater ? "water" : "land"} path from burg ${from.i} to burg ${to.i}`);

    const points = isWater ? this.getWaterPoints(cells) : this.getPoints(group, cells, this.getPathAnchors(cells));
    const i = this.getNextId();
    const route: Route = { i, group, feature: pack.cells.f[from.cell], points, tags: [] };
    route.name = this.generateName(route);
    pack.routes.push(route);
    const links = pack.cells.routes;
    for (let index = 0; index < cells.length - 1; index++) {
      const [a, b] = [cells[index], cells[index + 1]];
      links[a] = { ...links[a], [b]: i };
      links[b] = { ...links[b], [a]: i };
    }
    return i;
  }

  /** Move a route to another route group, such as roads, trails or searoutes */
  setGroup(routeId: number, group: string): void {
    this.living(routeId).group = requireOneOf(group, Object.keys(styles.routes.groups), "The group");
  }

  /** Lock a route so regeneration keeps it, or unlock it */
  setLocked(routeId: number, locked: boolean): void {
    const route = this.living(routeId);
    if (locked) route.lock = true;
    else delete route.lock;
  }

  /** Draw a route in a group through map points [x, y], each in the cell under it. Returns its id */
  create(points: number[][], group: string): number {
    requireOneOf(group, Object.keys(styles.routes.groups), "The group");
    if (!Array.isArray(points) || points.length < 2) throw new Error("A route needs at least 2 points");
    const routePoints = points.map((point): RoutePoint => {
      if (!Array.isArray(point)) throw new Error("A route point is [x, y]");
      const [x, y] = point;
      return [rn(x, 2), rn(y, 2), Pack.requireCell(x, y)];
    });
    const i = this.getNextId();
    pack.routes.push({ i, group, feature: pack.cells.f[routePoints[0][2]], points: routePoints, tags: [] });
    this.link(routePoints, i);
    return i;
  }

  /** Split a route at one of its inner points: the route ends there and a new one of the same group goes on. Returns the new id */
  split(routeId: number, pointIndex: number): number {
    const route = this.living(routeId);
    if (!Number.isInteger(pointIndex) || pointIndex < 1 || pointIndex > route.points.length - 2)
      throw new Error(`Point ${pointIndex} is not an inner point of route ${routeId}; points are counted from 0`);
    const tail = route.points.slice(pointIndex);
    route.points = route.points.slice(0, pointIndex + 1);
    const i = this.getNextId();
    pack.routes.push({
      i,
      group: route.group,
      feature: route.feature,
      name: route.name,
      points: tail,
      tags: [...(route.tags ?? [])]
    } as Route);
    this.link(tail, i);
    return i;
  }

  /** Join a route of the same group that starts or ends where this one starts or ends; the other route is removed */
  join(routeId: number, otherId: number): void {
    const route = this.living(routeId);
    const other = this.living(otherId);
    if (route === other) throw new Error("A route cannot join itself");
    if (route.group !== other.group) throw new Error(`Routes ${routeId} and ${otherId} are in different groups`);
    const points = mergeRoutePoints(route.points, other.points);
    if (!points) throw new Error(`Routes ${routeId} and ${otherId} share no endpoint`);
    route.points = points;
    Tags.add(route, other.tags ?? []);
    this.link(points, route.i);
    this.remove(otherId);
  }

  /** Connect consecutive points' cells in the cell links */
  private link(points: RoutePoint[], routeId: number): void {
    const links = pack.cells.routes;
    for (let index = 0; index < points.length - 1; index++) {
      const [a, b] = [points[index][2], points[index + 1][2]];
      if (a === b) continue;
      links[a] = { ...links[a], [b]: routeId };
      links[b] = { ...links[b], [a]: routeId };
    }
  }

  /** routes sit at their id's index until one is removed */
  byId(routeId: number): Route | undefined {
    const route = pack.routes[routeId];
    return route?.i === routeId ? route : pack.routes.find(({ i }) => i === routeId);
  }

  private living(routeId: number): Route {
    const route = this.byId(routeId);
    if (!route) throw new Error(`Route ${routeId} does not exist`);
    return route;
  }

  /** Rebuild the cell links from the routes' points */
  relink(): void {
    pack.cells.routes = this.buildLinks(pack.routes);
  }

  /** Remove routes and their cell connections */
  remove(...routeIds: number[]) {
    const removed = new Set(routeIds.map(routeId => this.living(routeId).i));
    pack.routes = pack.routes.filter(r => !removed.has(r.i));
    this.relink(); // a cell pair links one route, so other routes through the same cells must be relinked
    for (const key of this.connections) {
      if (!pack.cells.routes[Math.floor(key / PAIR_BASE)]?.[key % PAIR_BASE]) this.connections.delete(key);
    }
  }

  getConnectivityRate(cellId: number): number {
    const connections = pack.cells.routes[cellId];
    if (!connections) return 0;

    const connectivityRateMap: Record<string, number> = {
      roads: 0.2,
      trails: 0.1,
      searoutes: 0.2,
      default: 0.1
    };

    const connectivity = Object.values(connections).reduce((acc, routeId) => {
      const route = this.byId(routeId);
      if (!route) return acc;
      const rate = connectivityRateMap[route.group] || connectivityRateMap.default;
      return acc + rate;
    }, 0.8);

    return connectivity;
  }

  generateName({ group, points }: { group: string; points: RoutePoint[] }): string | undefined {
    if (points.length < 4) return undefined;

    function getBurgName() {
      const priority = [points.at(-1), points.at(0), ...points.slice(1, -1).reverse()];
      for (const [_x, _y, cellId] of priority as RoutePoint[]) {
        const burgId = pack.cells.burg[cellId];
        if (burgId) return getAdjective(pack.burgs[burgId].name!);
      }
      return null;
    }

    const model = rw(models[group] || models.roads);
    const suffix = rw(suffixes[group] || suffixes.roads);

    const burgName = getBurgName();
    if (burgName) {
      if (model === "burg_suffix") return `${burgName} ${suffix}`;
      if (model === "the_descriptor_burg_suffix") return `The ${ra(descriptors)} ${burgName} ${suffix}`;
    }
    if (model === "the_descriptor_prefix_suffix") return `The ${ra(descriptors)} ${ra(prefixes)} ${suffix}`;
    return `${ra(prefixes)} ${suffix}`; // no burg on the route, fall back to the burg-free model
  }

  private ROUTE_CURVES: Record<string, CurveFactory> = {
    roads: curveCatmullRom.alpha(0.1),
    trails: curveCatmullRom.alpha(0.1),
    searoutes: curveCatmullRom.alpha(0.5),
    default: curveCatmullRom.alpha(0.1)
  };

  getPath({ group, points }: { group: string; points: RoutePoint[] }): string {
    const lineGen = line();
    const curve = this.ROUTE_CURVES[group] || this.ROUTE_CURVES.default;
    lineGen.curve(curve);
    const path = round(lineGen(points.map(p => [p[0], p[1]]))!, 1);
    return path;
  }

  getLength(routeId: number): number {
    const route = this.byId(routeId);
    if (!route) return 0;

    const curve = this.ROUTE_CURVES[route.group] || this.ROUTE_CURVES.default;
    return curveLength(
      route.points.map(([x, y]) => [x, y]),
      curve
    );
  }

  /** the cached cell pairs as "from-to", for the integrity check */
  listConnections(): string[] {
    return [...this.connections].map(key => `${Math.floor(key / PAIR_BASE)}-${key % PAIR_BASE}`);
  }

  // run on map load to restore connections based on routes data
  sync() {
    this.connections.clear();
    this.buildRiverEdges();
    for (const route of pack.routes) {
      for (let i = 0; i < route.points.length - 1; i++) {
        const cellId = route.points[i][2];
        const nextCellId = route.points[i + 1][2];
        this.connections.add(pairKey(cellId, nextCellId));
        this.connections.add(pairKey(nextCellId, cellId));
      }
    }
  }
}

/** The points of two routes that share an endpoint, as one route; null when they share none */
export function mergeRoutePoints(routePoints: RoutePoint[], joinedPoints: RoutePoint[]): RoutePoint[] | null {
  if (!routePoints.length || !joinedPoints.length) return null;

  const routeStart = routePoints.at(0)?.[2];
  const routeEnd = routePoints.at(-1)?.[2];
  const joinedStart = joinedPoints.at(0)?.[2];
  const joinedEnd = joinedPoints.at(-1)?.[2];

  if (routeEnd === joinedStart) return [...routePoints, ...joinedPoints.slice(1)];
  if (routeStart === joinedEnd) return [...joinedPoints, ...routePoints.slice(1)];
  if (routeStart === joinedStart) return [...[...routePoints].reverse(), ...joinedPoints.slice(1)];
  if (routeEnd === joinedEnd) return [...routePoints, ...[...joinedPoints].reverse().slice(1)];
  return null;
}

export const Routes = new RoutesModule();

const PAIR_BASE = 2 ** 21; // above any cell id

/** one number for a directed cell pair; an undefined cell gives NaN, which matches nothing */
function pairKey(from: number, to: number): number {
  return from * PAIR_BASE + to;
}
