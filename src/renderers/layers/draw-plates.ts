import { Grid } from "@/model/graph/grid-generator";
import { Plates } from "@/model/physical/tectonics/map-plates";
import { type BorderType, findMiddles } from "@/model/physical/tectonics/plate-borders";
import { HeightmapColorSchemes } from "@/renderers/layers/heightmap/heightmap-color-schemes";
import type { Layer } from "@/renderers/layers/layer";
import { ARROW_HEAD, DEFAULT_WIDTH, layArrow } from "@/renderers/tectonic-plates";
import { SEA_LEVEL } from "@/utils/height-utils";
import { log } from "@/utils/logger";
import { rn } from "@/utils/number-utils";
import { getIsolines } from "@/utils/path-utils";

/** the colour of a plate, by its place in the list */
export const getPlateColor = (plate: number): string => `hsl(${rn(plate * 137.5) % 360}, 55%, 55%)`;

/** The tectonic plates: their areas, their borders by what the plates do there, and their drifts */
export function drawPlates(layer: Layer): void {
  log.time("drawPlates");
  const { fill, width, arrows } = styles.plates.options;
  const { plateOf, heights } = Plates.getShown();
  const isDraft = heights !== grid.cells.h;
  const unit = getArrowUnit();

  // plates are numbered from 1: 0 is no type
  const areas = Object.entries(getIsolines(grid, cell => plateOf[cell] + 1, { fill: true }))
    .map(([id, area]) => `<path id="plate${id}" d="${area.fill}" fill="${getPlateColor(+id - 1)}"/>`)
    .join("");
  const borders = Object.entries(traceBorders(plateOf))
    .map(([type, path]) => `<path d="${path}" stroke="${styles.plates.options[type as BorderType]}"/>`)
    .join("");

  layer.getEl().innerHTML = /* html */ `
    ${isDraft ? drawNewGround(heights) : ""}
    <g class="plateAreas" fill-opacity="${fill}">${areas}</g>
    <g fill="none" stroke-width="${rn(1.5 * width * unit, 2)}" stroke-linecap="round" stroke-linejoin="round">${borders}</g>
    ${arrows || isDraft ? drawArrows(unit) : ""}`;
  log.timeEnd("drawPlates");
}

/** the cells the plates being edited would raise, lower or flood, in the colours they would get */
function drawNewGround(heights: ArrayLike<number>): string {
  const MIN_CHANGE = 2;
  const scheme = HeightmapColorSchemes.get(styles.heightmap.groups.landHeights.options.scheme);
  const sea = styles.ocean.groups.base.attrs.fill ?? "none";
  const paths = new Map<string, string>();
  for (const cell of grid.cells.i) {
    const height = heights[cell];
    const isLand = height >= SEA_LEVEL;
    const wasLand = grid.cells.h[cell] >= SEA_LEVEL;
    if (isLand === wasLand && (!isLand || Math.abs(height - grid.cells.h[cell]) < MIN_CHANGE)) continue;
    const color = isLand ? HeightmapColorSchemes.getColor(height, scheme) : sea;
    paths.set(color, `${paths.get(color) ?? ""}M${Grid.getPolygon(cell).join("L")}Z`);
  }
  return Array.from(
    paths,
    ([color, path]) => `<path d="${path}" fill="${color}" stroke="${color}" stroke-width=".3"/>`
  ).join("");
}

/** a path per border type, its sides joined into lines */
function traceBorders(plateOf: Uint8Array): Record<BorderType, string> {
  const { cells, vertices } = grid;
  const links: Record<BorderType, Map<number, number[]>> = {
    colliding: new Map(),
    parting: new Map(),
    sliding: new Map()
  };
  for (const cell of cells.i) {
    for (const neighbor of cells.c[cell]) {
      if (neighbor < cell || plateOf[neighbor] === plateOf[cell]) continue;
      const [from, to] = cells.v[cell].filter(vertex => cells.v[neighbor].includes(vertex));
      if (from === undefined || to === undefined) continue;
      const linked = links[Plates.getBorderType(cell)];
      linked.set(from, [...(linked.get(from) ?? []), to]);
      linked.set(to, [...(linked.get(to) ?? []), from]);
    }
  }

  const trace = (linked: Map<number, number[]>): string => {
    let path = "";
    const follow = (start: number) => {
      const line = [start];
      for (let next = linked.get(start)!.pop(); next !== undefined; next = linked.get(next)!.pop()) {
        const sides = linked.get(next)!;
        sides.splice(sides.indexOf(line.at(-1)!), 1);
        line.push(next);
      }
      path += `M${line.map(vertex => vertices.p[vertex].map(value => rn(value, 1)).join(" ")).join("L")}`;
    };
    // open lines from their ends first, what is left are rings
    for (const [vertex, sides] of linked) if (sides.length % 2) follow(vertex);
    for (const [vertex, sides] of linked) while (sides.length) follow(vertex);
    return path;
  };
  return { colliding: trace(links.colliding), parting: trace(links.parting), sliding: trace(links.sliding) };
}

/** size of the arrows: that of the preview, a bit finer on the large map */
export const getArrowUnit = (): number => (options.map.graph.width / DEFAULT_WIDTH) * 0.65;

/** the drift arrow of every shown plate, null for a plate with no cells */
export function getPlateArrows() {
  const { plateOf, plates } = Plates.getShown();
  return findMiddles(grid, plateOf, plates.length).map((middle, plate) =>
    middle < 0 ? null : layArrow(grid.points[middle], plates[plate], options.map.graph, getArrowUnit())
  );
}

function drawArrows(unit: number): string {
  const { plates } = Plates.getShown();
  let lines = "";
  let starts = "";
  getPlateArrows().forEach((arrow, plate) => {
    if (!arrow) return;
    const { x, y, tipX, tipY } = arrow;
    const { angle } = plates[plate];
    const barb = (turn: number) =>
      `${rn(tipX - ARROW_HEAD * unit * 1.2 * Math.cos(angle + turn), 1)} ${rn(tipY - ARROW_HEAD * unit * 1.2 * Math.sin(angle + turn), 1)}`;
    const tip = `${rn(tipX, 1)} ${rn(tipY, 1)}`;
    lines += `M${rn(x, 1)} ${rn(y, 1)}L${tip}M${barb(0.58)}L${tip}L${barb(-0.58)}`;
    starts += `M${rn(x, 1)} ${rn(y, 1)}h0`;
  });

  const draw = (color: string, width: number, dot: number) =>
    `<path d="${lines}" stroke="${color}" stroke-width="${rn(width * unit, 2)}"/><path d="${starts}" stroke="${color}" stroke-width="${rn(dot * unit, 2)}"/>`;
  return `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${draw("#fff", 4.5, 8.8)}${draw("#3d3d3d", 1.8, 6)}</g>`;
}
