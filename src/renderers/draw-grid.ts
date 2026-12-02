import { select } from "d3";
import type { Layer } from "@/renderers/layer";

export function drawGrid(layer: Layer): void {
  const gridOverlay = select(layer.getEl());
  gridOverlay.selectAll("*").remove();

  const { type, scale, dx, dy } = styles.grid.options;
  const { attrs } = styles.grid;
  const pattern = `#pattern_${type || "pointyHex"}`;

  select(pattern)
    .attr("stroke", attrs.stroke || "#808080")
    .attr("stroke-width", attrs["stroke-width"] || 0.5)
    .attr("stroke-dasharray", attrs["stroke-dasharray"])
    .attr("stroke-linecap", attrs["stroke-linecap"])
    .attr("patternTransform", `scale(${scale}) translate(${dx} ${dy})`);

  gridOverlay
    .append("rect")
    .attr("width", options.map.graph.width)
    .attr("height", options.map.graph.height)
    .attr("fill", `url(${pattern})`)
    .attr("stroke", "none");
}
