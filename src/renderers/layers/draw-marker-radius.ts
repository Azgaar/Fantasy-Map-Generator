import { select } from "d3";
import { Layers } from "@/renderers/layers/layers";
import { createEl, findEl } from "@/utils/node-utils";
import { rn } from "@/utils/number-utils";

const GROUP_ID = "markerRadiusRing";

function ensureGroup(): SVGGElement {
  const existing = findEl<SVGGElement>(GROUP_ID);
  if (existing) return existing;
  const group = createEl<SVGGElement>("g", GROUP_ID, { "pointer-events": "none" });
  Layers.get("controls").getEl().after(group);
  return group;
}

export function drawMarkerRadius(x: number, y: number, radiusPx: number, color = "#d4351c"): void {
  const group = select(ensureGroup());
  group.selectAll("*").remove();

  group
    .append("circle")
    .attr("cx", rn(x, 1))
    .attr("cy", rn(y, 1))
    .attr("r", rn(radiusPx, 1))
    .attr("fill", "none")
    .attr("stroke", color)
    .attr("stroke-width", 1.4)
    .attr("stroke-dasharray", "5 4")
    .attr("vector-effect", "non-scaling-stroke");
}

export function clearMarkerRadius(): void {
  select(`#${GROUP_ID}`).remove();
}
