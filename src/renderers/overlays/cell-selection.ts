// The Heightmap Move tool's selection on #controls: border, marquee and the floating copy being dragged. The Submap and Transform tools outline the new map with the marquee

import { Grid } from "@/model/graph/grid-generator";
import { Layers } from "@/renderers/layers/layers";
import type { Point } from "@/types/global";
import { addStyle } from "@/utils/node-utils";

const SVG_NS = "http://www.w3.org/2000/svg";
const GROUP_ID = "cellSelection";

const CSS = /* css */ `
  #cellSelection { pointer-events: none; }
  #cellSelection .dashes, #cellSelection .halo { fill: none; stroke-width: 1.5px; vector-effect: non-scaling-stroke; }
  #cellSelection .halo { stroke: #fff; }
  #cellSelection .dashes { stroke: #000; stroke-dasharray: 4 4; }
  #cellSelection .ants { animation: cell-selection-ants 0.5s linear infinite; }
  #cellSelection .hole { fill: #000; fill-opacity: 0.3; }
  @keyframes cell-selection-ants { to { stroke-dashoffset: -8; } }
`;

function getGroup(): SVGGElement | null {
  const existing = document.getElementById(GROUP_ID);
  if (existing) return existing as unknown as SVGGElement;
  addStyle(GROUP_ID, CSS);
  const group = document.createElementNS(SVG_NS, "g");
  group.id = GROUP_ID;
  Layers.get("controls").find()?.appendChild(group);
  return group;
}

function create<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  return el;
}

/** a dashed outline over a white halo, so it reads on any color */
function createOutline(d: string, animated = true): DocumentFragment {
  const outline = document.createDocumentFragment();
  outline.append(
    create("path", { class: "halo", d }),
    create("path", { class: animated ? "dashes ants" : "dashes", d })
  );
  return outline;
}

/** the edges between selected and unselected cells */
function getBorderPath(cells: number[]): string {
  const selected = new Set(cells);
  const { v: cellVertices } = grid.cells;
  const { p, c: vertexCells } = grid.vertices;
  const segments: string[] = [];

  for (const cell of cells) {
    const vertices = cellVertices[cell];
    for (let i = 0; i < vertices.length; i++) {
      const a = vertices[i];
      const b = vertices[(i + 1) % vertices.length];
      const across = vertexCells[a].find(other => other !== cell && vertexCells[b].includes(other));
      if (across !== undefined && selected.has(across)) continue;
      segments.push(`M${p[a]}L${p[b]}`);
    }
  }
  return segments.join("");
}

/** the selection border, replacing anything drawn before */
export function drawSelection(cells: number[]): void {
  const group = getGroup();
  if (!group) return;
  group.replaceChildren();
  if (cells.length) group.append(createOutline(getBorderPath(cells)));
}

/** the rectangle or lasso being drawn; an animated one redraws the map in every frame, so one that stays should not be */
export function drawMarquee(polygon: Point[], animated = true): void {
  const group = getGroup();
  if (!group) return;
  group.replaceChildren(createOutline(`M${polygon.join("L")}Z`, animated));
}

/** the selected cells lifted off the map: the area they leave shaded when cut, a copy over it to drag */
export function drawFloat(cells: number[], getFill: (cell: number) => string, cut: boolean): void {
  const group = getGroup();
  if (!group) return;
  group.replaceChildren();

  if (cut) {
    const hole = create("g", { class: "hole" });
    for (const cell of cells) hole.append(create("polygon", { points: String(Grid.getPolygon(cell)) }));
    group.append(hole);
  }

  const float = create("g", { id: "cellSelectionFloat" });
  for (const cell of cells)
    float.append(create("polygon", { points: String(Grid.getPolygon(cell)), fill: getFill(cell) }));
  float.append(createOutline(getBorderPath(cells)));
  group.append(float);
}

export function moveFloat(x: number, y: number): void {
  document.getElementById("cellSelectionFloat")?.setAttribute("transform", `translate(${x} ${y})`);
}

export function removeSelection(): void {
  document.getElementById(GROUP_ID)?.remove();
}
