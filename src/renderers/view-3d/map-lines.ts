import type { Mesh } from "three";
import { Routes } from "@/model/economy/routes-generator";
import { DEFAULT_RIVER_GROUP, Rivers } from "@/model/physical/river-generator";
import { getBorders } from "@/renderers/layers/draw-borders";
import { Layers } from "@/renderers/layers/layers";
import type { Point } from "@/types/global";
import { log } from "@/utils/logger";
import { flattenCurve } from "@/utils/path-utils";
import { createDrapedLines, type DrapedLine } from "./draped-lines";
import type { Surface } from "./surface-height";

const CURVE_STEPS = 6;

type LineGroup = { lines: DrapedLine[]; attrs: Record<string, string | number | null | undefined> };

/** Layers the 3D view draws as lines on the terrain, and how each is made */
const LINE_LAYERS = { rivers: getRiverGroups, borders: getBorderGroups, routes: getRouteGroups };
type LineLayer = keyof typeof LINE_LAYERS;

/** The line layers that are on, bottom first */
export const getLineLayers = (): LineLayer[] => {
  if (options.app.mode === "heightmap") return []; // the pack is not there yet
  return Layers.state.order.filter((id): id is LineLayer => id in LINE_LAYERS && Layers.isOn(id as LineLayer));
};

export function createMapLines(surface: Surface): Mesh[] {
  log.time("createMapLines");
  const { width, height } = options.map.graph;
  const meshes: Mesh[] = [];
  for (const layer of getLineLayers()) {
    for (const { lines, attrs } of LINE_LAYERS[layer]()) {
      if (!lines.length) continue;
      const style = {
        color: String(attrs.stroke ?? attrs.fill ?? "#000"),
        opacity: Number(attrs.opacity ?? 1),
        dashes: attrs["stroke-dasharray"],
        cap: attrs["stroke-linecap"] as string | null
      };
      meshes.push(createDrapedLines(lines, style, surface, [width, height]));
    }
  }
  log.timeEnd("createMapLines");
  return meshes;
}

function getRiverGroups(): LineGroup[] {
  const { groups } = styles.rivers;
  return Object.entries(groups).map(([name, { attrs }]) => {
    const rivers = pack.rivers.filter(({ group }) => (group in groups ? group : DEFAULT_RIVER_GROUP) === name);
    const lines = rivers.flatMap(({ cells, points, widthFactor, sourceWidth }) => {
      if (!cells || cells.length < 2) return [];
      const course = Rivers.addMeandering(cells, points?.length === cells.length ? points : null);
      const widths = Rivers.getOffsets(course, widthFactor, sourceWidth);
      const curve = flattenCurve(
        course.map(([x, y]) => [x, y]),
        Rivers.CURVE,
        CURVE_STEPS
      );
      const halfWidths = curve.map((_, i) => {
        const at = (i / (curve.length - 1)) * (widths.length - 1);
        const from = Math.floor(at);
        return widths[from] + ((widths[from + 1] ?? widths[from]) - widths[from]) * (at - from);
      });
      return [{ points: curve, halfWidths }];
    });
    return { lines, attrs: { opacity: attrs.opacity, fill: attrs.fill } }; // the outline is left out
  });
}

function getBorderGroups(): LineGroup[] {
  const { stateBorders, provinceBorders } = getBorders();
  const { groups } = styles.borders;
  return [
    { lines: toLines(stateBorders, groups.stateBorders.attrs), attrs: groups.stateBorders.attrs },
    { lines: toLines(provinceBorders, groups.provinceBorders.attrs), attrs: groups.provinceBorders.attrs }
  ];
}

function getRouteGroups(): LineGroup[] {
  return Object.entries(styles.routes.groups).map(([name, { attrs }]) => {
    const curves = pack.routes
      .filter(({ group, points }) => group === name && points?.length > 1)
      .map(({ points }) =>
        flattenCurve(
          points.map(([x, y]) => [x, y]),
          Routes.getCurve(name),
          CURVE_STEPS
        )
      );
    return { lines: toLines(curves, attrs), attrs };
  });
}

const toLines = (lines: Point[][], attrs: LineGroup["attrs"]): DrapedLine[] =>
  lines.map(points => ({ points, halfWidths: [Number(attrs["stroke-width"] ?? 1) / 2] }));
