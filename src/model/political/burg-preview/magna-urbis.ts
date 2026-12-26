import { polygonContains } from "d3";
import { Routes } from "@/model/economy/routes-generator";
import type { Point } from "@/model/graph/voronoi";
import { Burgs } from "@/model/political/burgs-generator";
import { getKmInDistanceUnit, heightToMeters } from "@/model/units";
import type { Burg } from "@/types/burg";
import type { PreviewGenerator } from "@/types/burg-preview";
import { rn } from "@/utils/number-utils";
import { type RiverCourse, WaterSurvey } from "./water-survey";

const REACH = 6000; // metres of water looked at round the burg
const SHORE_UNIT = 4500; // metres that stand for 1 in the shore told, more for a burg farther off
const SHORE_STEPS = 45; // in a unit, to look for the shore
const SHORE_POINTS = 9; // told to each side of the nearest one
const SHORE_DEPTH = 1.7; // units a shore can bend, as a point must stay within 2 of the nearest one
const NEAR_SHORE = 500; // metres, where the nearest shore can be a mere cove
const BANK = 0.05; // how close the river passes, as on maps of a large scale it can be kilometres off

/** A link carries the buildings, climate and culture of the burg, and the ways its shore, river and roads take.
 * The contract: https://github.com/dunkean/magna-urbis/blob/main/docs/AZGAAR_EMBED.md */
class MagnaUrbisGenerator implements PreviewGenerator {
  readonly name = "Magna Urbis";
  readonly site = "magna-urbis.org";
  readonly canvas = true;
  readonly noAtlas = true;

  /** About 1 KB. The part after # is not sent to any server */
  getLink(burg: Burg): string {
    return `https://${this.site}/embed.html#${new URLSearchParams({ burg: JSON.stringify(this.describe(burg)) })}`;
  }

  getFrameLink(link: string): string {
    return link.replace("#", "?preview=1#");
  }

  private describe(burg: Burg) {
    const { cells, cultures } = pack;
    const { cell } = burg;
    const gridCell = cells.g[cell];
    const { base, type } = cultures[burg.culture ?? 0];
    const survey = new WaterSurvey(burg, REACH);
    return {
      format: "fmg-burg-v1",
      i: burg.i,
      name: burg.name,
      mfcgSeed: String(burg.MFCG || options.map.seed + String(burg.i).padStart(4, "0")),
      population: Burgs.getPeople(burg),
      group: burg.group,
      capital: Boolean(burg.capital),
      port: Boolean(burg.port),
      citadel: Boolean(burg.citadel),
      walls: Boolean(burg.walls),
      plaza: Boolean(burg.plaza),
      temple: Boolean(burg.temple),
      shanty: Boolean(burg.shanty),
      elevation: rn(heightToMeters(cells.h[cell])),
      temperature: grid.cells.temp[gridCell],
      precipitation: grid.cells.prec[gridCell] * 100, // mm a year
      culture: { base, type },
      river: Boolean(survey.river),
      coast: this.getCoast(burg, survey),
      network: { river: survey.river && this.getRiver(survey.river, cell), ...this.getRoads(cell) }
    };
  }

  /** The side the sea or lake lies on, and the shore as far as it is in reach. A river port inland has none */
  private getCoast({ cell, port }: Burg, { bodies, polygons }: WaterSurvey) {
    const { p, f, haven } = pack.cells;
    if (!haven[cell]) return null;
    const { i, type } = pack.features[f[haven[cell]]];
    const isLake = type === "lake";
    const body = bodies.find(({ lake }) => lake === (isLake ? i : 0));
    if (!body && !port) return null;

    const pieces = body?.pieces.map(piece => polygons[piece]) ?? [];
    const isWater = (point: Point) => pieces.some(piece => polygonContains(piece, point));
    const distance = !body || isWater([0, 0]) ? 0 : Math.hypot(...body.nearest);
    const toHaven: Point = [p[haven[cell]][0] - p[cell][0], p[haven[cell]][1] - p[cell][1]];
    const [x, y] = distance > NEAR_SHORE ? body!.nearest : (this.getSide(isWater) ?? toHaven);
    const toWater: Point = [x / Math.hypot(x, y), y / Math.hypot(x, y)];
    const unit = Math.max(SHORE_UNIT, distance);
    return {
      water: isLake ? "lake" : "ocean",
      sea: rn((Math.atan2(-y, x) / Math.PI + 2) % 2, 3) % 2, // 0 = east, 0.5 = north, 1 = west, 1.5 = south
      shore: body && {
        distance: rn(distance / unit, 3),
        points: this.getShore(isWater, toWater, distance, unit),
        km: rn(distance / 1000, 3),
        unitKm: rn(unit / 1000, 3)
      }
    };
  }

  /** The river by the burg, from the source on, by steps of a third of the cell */
  private getRiver({ points, width }: RiverCourse, cell: number) {
    const unit = this.getSpan(cell) * options.map.units.distance.scale * (getKmInDistanceUnit() || 1) * 1000;
    const local = points.map(([x, y]): Point => [x / unit, y / unit]);
    const distances = local.map(point => Math.hypot(...point));
    const at = distances.indexOf(Math.min(...distances));
    const shift = distances[at] > BANK ? 1 - BANK / distances[at] : 0;
    const [dx, dy] = [local[at][0] * shift, local[at][1] * shift];
    const course = local.map(([x, y]): Point => [x - dx, y - dy]);
    const up = this.walk(course.slice(0, at + 1).reverse()).reverse();
    return { points: [...up, ...this.walk(course.slice(at)).slice(1)], widthKm: rn(width / 1000, 4) };
  }

  private getRoads(cell: number) {
    const { p, h, routes } = pack.cells;
    const span = this.getSpan(cell);
    const roads: Point[][] = [];
    const trails: Point[][] = [];
    for (const [id, routeId] of Object.entries(routes[cell] ?? {})) {
      const next = Number(id);
      const route = Routes.byId(routeId);
      if (!route || route.group === "searoutes" || h[next] < 20) continue;
      const at = route.points.findIndex(
        ([, , id], i) => id === cell && [route.points[i - 1]?.[2], route.points[i + 1]?.[2]].includes(next)
      );
      const isBack = route.points[at - 1]?.[2] === next;
      const way = isBack ? route.points.slice(0, at + 1).reverse() : route.points.slice(at);
      const points = at === -1 ? [p[cell], p[next]] : way;
      const [[x0, y0]] = points;
      const road = this.walk(points.map(([x, y]): Point => [(x - x0) / span, (y - y0) / span]));
      (route.group === "trails" ? trails : roads).push(road);
    }
    return { roads: roads.slice(0, 8), trails: trails.slice(0, 4) };
  }

  // Geometry

  /** What stands for 1 in the river and roads told: about the width of the cell, on the map */
  private getSpan(cell: number): number {
    return 1.25 * Math.sqrt(Math.max(pack.cells.area[cell], 1));
  }

  /** Where most of the water round a burg on the shore is, none if it is on all sides */
  private getSide(isWater: (point: Point) => boolean): Point | undefined {
    const side: Point = [0, 0];
    for (let i = 0; i < 36; i++) {
      const [x, y] = [Math.cos((i * Math.PI) / 18), Math.sin((i * Math.PI) / 18)];
      if (!isWater([x * 2 * NEAR_SHORE, y * 2 * NEAR_SHORE])) continue;
      side[0] += x;
      side[1] += y;
    }
    return Math.hypot(...side) > 1 ? side : undefined;
  }

  /** Points of the shore up to a unit to both sides of the nearest one, which is the origin */
  private getShore(isWater: (point: Point) => boolean, [x, y]: Point, distance: number, unit: number): Point[] {
    return Array.from({ length: 2 * SHORE_POINTS + 1 }, (_, i) => {
      const along = i / SHORE_POINTS - 1;
      const isWet = (across: number) => {
        const depth = distance + across * unit;
        return isWater([x * depth - y * along * unit, y * depth + x * along * unit]);
      };
      const isBay = isWet(0);
      let steps = 0;
      while (along && steps < SHORE_DEPTH * SHORE_STEPS && isWet((isBay ? -steps : steps) / SHORE_STEPS) === isBay)
        steps++;
      const across = (isBay ? -steps : steps) / SHORE_STEPS;
      return [rn(x * across - y * along, 3), rn(y * across + x * along, 3)];
    });
  }

  /** The start of a line and its points a third, two thirds and one unit on, or its end */
  private walk(line: Point[]): Point[] {
    const taken = [line[0]];
    let walked = 0;
    for (let i = 1; i < line.length && taken.length < 4; i++) {
      const [[x1, y1], [x2, y2]] = [line[i - 1], line[i]];
      const length = Math.hypot(x2 - x1, y2 - y1);
      while (length && taken.length < 4 && taken.length / 3 <= walked + length) {
        const share = (taken.length / 3 - walked) / length;
        taken.push([x1 + (x2 - x1) * share, y1 + (y2 - y1) * share]);
      }
      walked += length;
    }
    if (taken.length < 4 && walked > (taken.length - 1) / 3 + 0.05) taken.push(line.at(-1)!);
    return taken.map(([x, y]) => [rn(x, 3), rn(y, 3)]);
  }
}

export const MagnaUrbis = new MagnaUrbisGenerator();
