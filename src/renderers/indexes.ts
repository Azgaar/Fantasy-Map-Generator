// Numbers over cells or grid tiles, kept to the viewport by their layer's reconciler
import { rn } from "@/utils/number-utils";

// the stroke is a halo under the digits; the layer's own dashes don't apply to it
export const INDEXES_ATTRS = {
  "paint-order": "stroke",
  "stroke-linejoin": "round",
  "stroke-dasharray": "none",
  "pointer-events": "none"
};

/** Fill an indexes group with centered numbers; the shift is in font sizes */
export function writeIndexes(group: SVGGElement, markup: string[], fontSize: number, dx: number, dy: number): void {
  group.setAttribute("font-size", String(fontSize));
  group.setAttribute("text-anchor", "middle");
  group.setAttribute("dominant-baseline", "central");
  if (dx || dy) group.setAttribute("transform", `translate(${rn(dx * fontSize, 2)} ${rn(dy * fontSize, 2)})`);
  else group.removeAttribute("transform");
  group.innerHTML = markup.join("");
}
