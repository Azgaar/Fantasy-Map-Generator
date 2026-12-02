import { easeBounceOut, easeLinear, easeSinIn, interpolateString, select, transition } from "d3";
import { Layers } from "@/renderers/layers";
import { viewport } from "@/renderers/viewport/viewport";
import type { Point } from "@/types/global";
import { minmax } from "@/utils/number-utils";
import { parseTransform } from "@/utils/string-utils";
import { zoomTo } from "./zoom";

const debugLayer = () => select(Layers.get("debug").find());

function getBBox(element: Element): DOMRect {
  const attr = (name: string) => Number.parseFloat(element.getAttribute(name) || "0") || 0;
  return new DOMRect(attr("x"), attr("y"), attr("width"), attr("height"));
}

/** Draw a temporary outline around an element, optionally zooming to it */
export function highlightElement(target: Element | null, zoom?: number): void {
  const element = target as SVGGraphicsElement | null;
  if (!element) return;
  const nested = element.tagName === "svg"; // its box is in its parent's space
  const box = nested ? getBBox(element) : element.getBBox();
  // Ancestors move elements too (burg icon groups centre their icons by CSS): map the box into the outline's layer
  const space = (nested ? element.parentElement : element) as SVGGraphicsElement | null;
  const layerMatrix = debugLayer().node()?.getScreenCTM?.();
  const spaceMatrix = space?.getScreenCTM?.();
  if (!layerMatrix || !spaceMatrix) {
    highlightArea(box, zoom, element.getAttribute("transform"));
    return;
  }

  const matrix = layerMatrix.inverse().multiply(spaceMatrix);
  const { a, b, c, d, e, f } = matrix;
  highlightArea(box, undefined, `matrix(${a} ${b} ${c} ${d} ${e} ${f})`);
  if (!zoom) return;
  const center = new DOMPoint(box.x + box.width / 2, box.y + box.height / 2).matrixTransform(matrix);
  zoomTo(center.x, center.y, Math.max(viewport.scale, zoom), 1600);
}

type Box = Pick<DOMRect, "x" | "y" | "width" | "height">;

/** Draw a temporary outline around a map-space box: for content the viewport renderer may have culled */
export function highlightArea(box: Box, zoom?: number, transformAttr: string | null = null): void {
  const layer = debugLayer();
  if (layer.select(".highlighted").size()) return; // allow only 1 highlighted element simultaneously

  const enter = transition().duration(1000).ease(easeBounceOut);
  const padding = minmax(Math.max(box.width, box.height) / 4, 8, 60); // map units: the view may still be zooming

  layer
    .append("rect")
    .attr("x", box.x - padding)
    .attr("y", box.y - padding)
    .attr("width", box.width + padding * 2)
    .attr("height", box.height + padding * 2)
    .classed("highlighted", true)
    .attr("fill", "none")
    .attr("stroke", "#0da6ff")
    .attr("stroke-width", 3)
    .attr("stroke-dasharray", "6 6")
    .attr("vector-effect", "non-scaling-stroke")
    .attr("transform", transformAttr)
    .transition(enter)
    .attr("x", box.x)
    .attr("y", box.y)
    .attr("width", box.width)
    .attr("height", box.height)
    .transition()
    .duration(500)
    .ease(easeLinear)
    .style("stroke-opacity", 0)
    .delay(1000)
    .remove();

  if (!zoom) return;

  const [shiftX, shiftY] = parseTransform(transformAttr || "");
  const x = box.x + box.width / 2 + (Number(shiftX) || 0);
  const y = box.y + box.height / 2 + (Number(shiftY) || 0);
  zoomTo(x, y, viewport.scale > 2 ? viewport.scale : zoom, 1600);
}

/** Animate the area or place an emblem belongs to */
type EmblemOwner = { i: number; x?: number; y?: number; pole?: Point; center?: number };

export function highlightEmblemElement(type: string, element: EmblemOwner) {
  const { cells } = pack;
  const animation = transition().duration(1000).ease(easeSinIn);
  const layer = debugLayer();

  if (type === "burg") {
    layer
      .append("circle")
      .attr("cx", element.x ?? 0)
      .attr("cy", element.y ?? 0)
      .attr("r", 0)
      .attr("fill", "none")
      .attr("stroke", "#d0240f")
      .attr("stroke-width", 1)
      .attr("opacity", 1)
      .transition(animation)
      .attr("r", 20)
      .attr("opacity", 0.1)
      .attr("stroke-width", 0)
      .remove();
    return;
  }

  const [x, y] = element.pole || cells.p[element.center ?? 0];
  const owner = type === "state" ? cells.state : cells.province;
  const borderCells = Array.from(cells.i).filter(
    id => owner[id] === element.i && cells.c[id].some(n => owner[n] !== element.i)
  );
  const rays = borderCells
    .filter((_cellId, index) => !(index % 2))
    .map(cellId => cells.p[cellId])
    .map(([px, py]) => [px, py, Math.hypot(px - x, py - y)]);

  layer
    .selectAll("line")
    .data(rays)
    .enter()
    .append("line")
    .attr("x1", x)
    .attr("y1", y)
    .attr("x2", d => d[0])
    .attr("y2", d => d[1])
    .attr("stroke", "#d0240f")
    .attr("stroke-width", 0.5)
    .attr("opacity", 0.2)
    .attr("stroke-dashoffset", d => d[2])
    .attr("stroke-dasharray", d => d[2])
    .transition(animation)
    .attr("stroke-dashoffset", 0)
    .attr("opacity", 1)
    .transition()
    .duration(1000)
    .ease(easeSinIn)
    .delay(1000)
    .attr("stroke-dashoffset", d => d[2])
    .attr("opacity", 0)
    .remove();
}

/** Trace a path outline in red, animated along its length. Removed by the callers' highlight-off */
export function highlightOutline(d: string | null): void {
  if (!d) return;
  const path = debugLayer()
    .append("path")
    .attr("class", "highlight")
    .attr("d", d)
    .attr("fill", "none")
    .attr("stroke", "red")
    .attr("stroke-width", 1)
    .attr("opacity", 1)
    .attr("filter", "url(#blur1)");

  const totalLength = (path.node() as SVGPathElement).getTotalLength();
  const duration = (totalLength + 5000) / 2;
  const interpolate = interpolateString(`0, ${totalLength}`, `${totalLength}, ${totalLength}`);
  path
    .transition()
    .duration(duration)
    .attrTween("stroke-dasharray", () => interpolate);
}
