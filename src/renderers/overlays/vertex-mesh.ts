// The cell structure under a vertex brush, drawn on #controls while the tool is active

import { Pack } from "@/model/graph/pack-generator";
import { Layers } from "@/renderers/layers/layers";
import { unique } from "@/utils/array-utils";
import { createEl, findEl } from "@/utils/node-utils";

const getGroup = (): SVGGElement => {
  const existing = findEl<SVGGElement>("vertices");
  if (existing) return existing;
  const group = createEl<SVGGElement>("g", "vertices");
  Layers.get("controls").find()?.append(group);
  return group;
};

/** Show the given vertices and the cells they shape */
export function drawMesh(vertexIds: number[]): void {
  const { cells, vertices } = pack;
  const cellIds = unique(vertexIds.flatMap(id => vertices.c[id])).filter(id => id >= 0 && id < cells.i.length);

  const polygons = cellIds.map(id => `<polygon points="${Pack.getPolygon(id)}"></polygon>`);
  const circles = vertexIds.map(id => {
    const [x, y] = vertices.p[id];
    return `<circle cx="${x}" cy="${y}"></circle>`;
  });
  getGroup().innerHTML = /* html */ `
    <style>
      #vertices > circle {
        r: calc(2.5 * var(--px));
        fill: #ff0000;
        stroke: #841f1f;
        stroke-width: calc(0.5 * var(--px));
        cursor: move;
        opacity: 0.8;
      }

      #vertices > circle:hover {
        stroke: #2c0808;
      }

      #vertices > polygon {
        fill: none;
        stroke: #808080;
        stroke-width: var(--px);
      }
    </style>
    ${polygons.join("")}${circles.join("")}`;
}

/** Remove the structure overlay */
export function removeMesh(): void {
  findEl("vertices")?.remove();
}
