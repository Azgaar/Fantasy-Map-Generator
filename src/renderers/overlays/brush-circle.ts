// The brush radius circle, drawn on #controls while a brush tool is active

import { Layers } from "@/renderers/layers/layers";
import { findEl } from "@/utils/node-utils";
import { rn } from "@/utils/number-utils";

const DASHES = 16; // dashes and gaps around the circle, whatever its radius

/**
 * Show the brush radius circle at the given point, creating it if needed
 * @param {number} x - The x coordinate of the circle center
 * @param {number} y - The y coordinate of the circle center
 * @param {number} r - The circle radius
 */
export function moveCircle(x: number, y: number, r = 20): void {
  const circle =
    findEl("brushCircle") ?? Layers.get("controls").find()?.insertAdjacentElement("afterbegin", createCircle());
  if (!circle) return;

  circle.setAttribute("cx", String(x));
  circle.setAttribute("cy", String(y));
  circle.setAttribute("r", String(r));
  // keep the outline readable down to a single-cell brush: dashes scale with the radius,
  // the stroke does not scale with the zoom
  circle.setAttribute("stroke-dasharray", String(rn((2 * Math.PI * r) / DASHES, 2)));
}

function createCircle(): SVGCircleElement {
  const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  circle.id = "brushCircle";
  circle.setAttribute("fill", "none");
  circle.setAttribute("stroke", "#373737");
  circle.setAttribute("stroke-width", "1.5");
  circle.setAttribute("vector-effect", "non-scaling-stroke");
  return circle;
}

/** Remove the brush radius circle */
export function removeCircle(): void {
  findEl("brushCircle")?.remove();
}
