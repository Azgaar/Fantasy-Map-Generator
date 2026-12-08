import { ensureEl } from "@/utils/node-utils";

const listeners = new Set<() => void>();

/** Let temporary presentations restore the complete SVG before saving or exporting. */
export function onBeforeMapSnapshot(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function cloneMapSvg(): SVGSVGElement {
  for (const listener of listeners) listener();
  return ensureEl<SVGSVGElement>("map").cloneNode(true) as SVGSVGElement;
}
