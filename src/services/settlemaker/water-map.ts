import { quadtree } from "d3";
import { RiverGeometry, type RiverSource } from "@/model/physical/river-geometry";
import { prepareRivers, surveyBurgRivers } from "./river-water-survey";
import type { WaterPoint, WaterSurvey } from "./water-context-types";
import { type SurveyBoundary, WaterSurveyIndex } from "./water-survey";

export interface Geography {
  graph: RiverSource["graph"];
  rivers: RiverSource["rivers"];
  cells: Omit<RiverSource["cells"], "p"> & { xy: Float64Array; f: typeof pack.cells.f };
  oceans: number[];
  boundaries: SurveyBoundary[];
}

export interface SurveyRequest {
  burg: WaterPoint;
  metresPerMapUnit: number;
  baseRadius: number;
  omittedRiverIds: number[];
  requiredRiverId?: string;
  requiredShore?: { kind: "ocean" | "lake"; featureId?: string };
}

export function prepareGeography(data: Geography, model?: RiverGeometry) {
  const { graph, cells, rivers, boundaries } = data;
  const { width, height } = graph;
  const index = new WaterSurveyIndex(boundaries, { minX: 0, minY: 0, maxX: width, maxY: height });
  const oceans = quadtree<[number, number, number]>()
    .x(p => p[0])
    .y(p => p[1]);
  const ids = new Set(data.oceans);
  const singleOcean = data.oceans.length === 1 && cells.f.includes(data.oceans[0]) ? data.oceans[0] : undefined;
  const p: RiverSource["cells"]["p"] = [];
  if (singleOcean === undefined)
    for (let i = 0; i < cells.xy.length / 2; i++) {
      const x = cells.xy[2 * i],
        y = cells.xy[2 * i + 1];
      if (ids.has(cells.f[i])) oceans.add([x, y, cells.f[i]]);
    }
  if (!model) {
    for (const river of rivers)
      for (const i of river.cells ?? []) {
        if (i >= 0) p[i] ??= [cells.xy[2 * i], cells.xy[2 * i + 1]];
      }
  }
  const source = { graph, cells: { ...cells, p }, rivers };
  const prepared = prepareRivers(model ?? new RiverGeometry(() => source), rivers);
  return ({
    burg,
    metresPerMapUnit,
    baseRadius,
    requiredRiverId,
    requiredShore,
    omittedRiverIds
  }: SurveyRequest): WaterSurvey => {
    const survey = (radiusM: number) =>
      index.survey({
        burg,
        radiusM,
        metresPerMapUnit,
        oceanAt: point => {
          if (singleOcean !== undefined) return singleOcean;
          const ocean = oceans.find(point.x, point.y);
          if (!ocean) throw new Error("The map has no ocean feature for this measured water area");
          return ocean[2];
        }
      });
    // Most associated shores are within the first kilometre of planning reserve.
    const mapRadius = Math.min(burg.x, burg.y, width - burg.x, height - burg.y) * metresPerMapUnit;
    let radius = requiredShore && baseRadius + 1000 <= mapRadius ? baseRadius + 1000 : baseRadius;
    let water = survey(radius);
    if (requiredShore) {
      const matches = (body: (typeof water.waterContext.bodies)[number]) =>
        body.kind === requiredShore.kind && (!requiredShore.featureId || body.featureId === requiredShore.featureId);
      let body = water.waterContext.bodies.find(matches);
      while (!body) {
        const nextRadius = Math.min(radius * 2, mapRadius);
        if (nextRadius <= radius)
          throw new Error("Cannot locate this settlement's associated shoreline within the map");
        radius = nextRadius;
        water = survey(radius);
        body = water.waterContext.bodies.find(matches);
      }
      const finalRadius = Math.ceil((baseRadius + body.distanceM) / 1000) * 1000;
      if (finalRadius !== radius) water = survey(finalRadius);
      radius = finalRadius;
    }
    const riverSurvey = surveyBurgRivers(prepared, burg, metresPerMapUnit, radius, omittedRiverIds, requiredRiverId);
    if (riverSurvey.omittedRiverIds.length)
      water.waterContext.omittedRivers = riverSurvey.omittedRiverIds.map(id => ({
        riverId: String(id),
        reason: "local-width-unavailable"
      }));
    return { ...water, ...(riverSurvey.rivers.length ? { rivers: riverSurvey.rivers } : {}) };
  };
}
