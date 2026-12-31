import type { Layer } from "@/renderers/layers/layer";

const requested = new Set<string>();

/** A layer that cuts a box to its text is drawn again once the font is there */
export function redrawWithFont(family: string, text: string, layer: Layer): void {
  const request = `${layer.id} ${family}`;
  if (requested.has(request)) return;
  requested.add(request);
  const font = `16px "${family}"`;
  if (document.fonts.check(font, text)) return;
  void document.fonts.load(font, text).then(() => layer.params.draw?.(layer));
}
