import { Routes } from "@/model/economy/routes-generator";
import { Koppen } from "@/model/physical/climate/koppen";
import { Burgs } from "@/model/political/burgs-generator";
import { getKmInDistanceUnit, heightToMeters } from "@/model/units";
import type { Burg } from "@/types/burg";
import type { PreviewGenerator } from "@/types/burg-preview";
import type { Point } from "@/types/global";
import { SURVEY_ERROR, type WaterBody, WaterSurvey } from "./water-survey";

const LARGE_HARBOR = 5000; // people
const APPROACH = 12; // km of a road looked at
const RELIEF = 40; // metres, a smaller change of height is flat

/** A link carries all that shapes the town: its buildings, roads and water.
 * The contract: https://github.com/barrulus/settlemaker/blob/master/docs/url-api.md */
class SettlemakerGenerator implements PreviewGenerator {
  readonly name = "Settlemaker";
  readonly defaultStyle = "medieval";
  readonly styles = [
    "medieval",
    "natural",
    "classic",
    "parchment",
    "blueprint",
    "bw",
    "ink",
    "night",
    "ancient",
    "colour",
    "simple"
  ];
  readonly site = "settlemaker.com/fmg";
  readonly resetMessage = { type: "settlemaker:reset-camera" };

  /** From 0.5 KB inland to 25 KB on a broken coast. The part after # is not sent to any server */
  async getLink(burg: Burg, theme?: string): Promise<string> {
    const payload = { v: 1, geometryEncoding: "xy-tuples", burg: this.describe(burg), seed: this.getSeed(burg) };
    return `https://${this.site}${theme ? `?theme=${theme}` : ""}#i=${await this.compress(JSON.stringify(payload))}`;
  }

  getFrameLink(link: string): string {
    return link;
  }

  getAtlasLink(link: string): string | undefined {
    const url = new URL(link);
    if (url.origin + url.pathname !== `https://${this.site}`) return;
    url.searchParams.set("atlas", "1");
    return url.href;
  }

  /** Raw deflate as base64url */
  private async compress(text: string): Promise<string> {
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replaceAll("=", "");
  }

  private getSeed(burg: Burg): number {
    let hash = 0x811c9dc5; // FNV-1a
    for (const char of options.map.seed + String(burg.i).padStart(4, "0"))
      hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
    return hash >>> 0;
  }

  private describe(burg: Burg) {
    const population = Math.max(Burgs.getPeople(burg), 1);
    const gridCell = pack.cells.g[burg.cell];
    const hasClimate = Number.isFinite(grid.cells.temp?.[gridCell]) && Number.isFinite(grid.cells.prec?.[gridCell]);
    return {
      name: burg.name || "Unnamed",
      group: burg.group,
      population,
      koppen: hasClimate ? Koppen.getClass(burg.cell) : undefined,
      biome: options.map.biomes[pack.cells.biome[burg.cell]].name,
      port: Boolean(burg.port),
      citadel: Boolean(burg.citadel),
      walls: Boolean(burg.walls),
      plaza: Boolean(burg.plaza),
      temple: Boolean(burg.temple),
      shanty: Boolean(burg.shanty),
      capital: Boolean(burg.capital),
      roadBearings: this.getRoads(burg.cell),
      harbourSize: burg.port ? this.getHarborSize(burg.cell, population) : undefined,
      ...this.getWater(burg, population)
    };
  }

  /** Degrees clockwise from the north */
  private getBearing([x, y]: Point): number {
    return ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;
  }

  // Water
  private getWater(burg: Burg, population: number) {
    const { radius, bodies, polygons, rivers, river, shore } = new WaterSurvey(burg, this.getReach(population));
    const riverId = river && String(river.id);
    const shoreIds = shore && { shoreKind: this.getKind(shore), shoreFeatureId: this.getFeatureId(shore) };
    const harbourWaterKind = burg.port ? (shoreIds?.shoreKind ?? (river && "river")) : undefined;
    return {
      waterfront: river || shore ? { riverId, ...shoreIds } : undefined,
      harbourWaterKind,
      harbourRiverId: harbourWaterKind === "river" ? riverId : undefined,
      waterContext: {
        version: 1,
        status: "measured",
        coordinateSpace: "burg-local-metres",
        surveyRadiusM: radius,
        geometryErrorM: SURVEY_ERROR,
        bodies: bodies.map(body => ({
          kind: this.getKind(body),
          featureId: this.getFeatureId(body),
          distanceM: Math.hypot(...body.nearest),
          bearingDeg: this.getBearing(body.nearest),
          polygonIndices: body.pieces
        }))
      },
      coastlineGeometry: polygons,
      rivers: rivers.map(({ id, points, widths, width }) => ({
        id: String(id),
        centreline: points,
        widthsM: widths,
        widthM: width,
        widthSource: "fmg-local-width-model",
        courseSource: "fmg-catmull-rom-0.1",
        meander: false
      }))
    };
  }

  private getHarborSize(cell: number, population: number): "large" | "small" {
    const isOnSeaRoute = this.getRoutes(cell).some(({ route }) => route.group === "searoutes");
    return isOnSeaRoute && population >= LARGE_HARBOR ? "large" : "small";
  }

  private getKind({ lake }: WaterBody) {
    return lake ? "lake" : "ocean";
  }

  private getFeatureId({ lake }: WaterBody) {
    return lake ? String(lake) : undefined;
  }

  /** Metres that hold the town with the land it grows into on both banks */
  private getReach(population: number): number {
    if (population <= 1000) return 6000;
    return 2 * Math.max(4000, Math.ceil((Math.sqrt(population * 240) + 1500) / 1000) * 1000);
  }

  // Roads
  private getRoads(cell: number) {
    const { h } = pack.cells;
    const roads = this.getRoutes(cell).filter(({ next, route }) => route.group !== "searoutes" && h[next] >= 20);
    return roads
      .map(({ next, route }) => {
        const way = this.getWay(route.points, cell, next);
        const [[x, y], [nextX, nextY]] = way;
        const isTrail = route.group === "trails";
        return {
          bearing_deg: this.getBearing([nextX - x, nextY - y]),
          route_id: String(route.i),
          group: isTrail ? "trails" : "roads",
          kind: isTrail ? "trail" : "main",
          through: roads.some(other => other.next !== next && other.route === route),
          ...this.getApproach(way.map(([, , cell]) => cell))
        };
      })
      .sort((a, b) => a.bearing_deg - b.bearing_deg);
  }

  /** The routes of a cell with the neighbors they go to */
  private getRoutes(cell: number) {
    return Object.entries(pack.cells.routes[cell] ?? {}).flatMap(([next, id]) => {
      const route = Routes.byId(id);
      return route ? { next: Number(next), route } : [];
    });
  }

  /** The way a route goes from a cell by the neighbor given */
  private getWay(points: [number, number, number][], cell: number, next: number): [number, number, number][] {
    const start = points.findIndex(
      ([, , id], i) => id === cell && (points[i - 1]?.[2] === next || points[i + 1]?.[2] === next)
    );
    const { p } = pack.cells;
    if (start === -1) return [cell, next].map(id => [...p[id], id]);
    return points[start - 1]?.[2] === next ? points.slice(0, start + 1).reverse() : points.slice(start);
  }

  private getApproach(way: number[]) {
    const { p, r } = pack.cells;
    const km = options.map.units.distance.scale * (getKmInDistanceUnit() || 1);
    const reach = Math.max(APPROACH / km, 2 * grid.spacing);
    const [x, y] = p[way[0]];
    const end = way.findIndex(cell => Math.hypot(p[cell][0] - x, p[cell][1] - y) > reach);
    const cells = end === -1 ? way : way.slice(0, end);
    const rivers = cells.map(cell => r[cell]).filter(Boolean);
    return {
      relief: this.getRelief(cells),
      followsRiver: new Set(rivers).size < rivers.length
    };
  }

  /** By the grid heights, as river erosion is not saved */
  private getRelief(cells: number[]): "flat" | "ascent" | "descent" | "valley" | "ridge" {
    const heights = cells.map(cell => heightToMeters(grid.cells.h[pack.cells.g[cell]]));
    const [first, last] = [heights[0], heights.at(-1)!];
    if (Math.min(...heights) < Math.min(first, last) - RELIEF) return "valley";
    if (Math.max(...heights) > Math.max(first, last) + RELIEF) return "ridge";
    if (last - first > RELIEF) return "ascent";
    if (first - last > RELIEF) return "descent";
    return "flat";
  }
}

export const Settlemaker = new SettlemakerGenerator();
