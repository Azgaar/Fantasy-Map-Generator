// The map frame stays on screen like the vignette, so the zoom never redraws it
import type { Layer } from "@/renderers/layers/layer";
import { Layers } from "@/renderers/layers/layers";
import { fitLegendBox } from "@/renderers/layers/legend/draw-legend";
import { viewport } from "@/renderers/viewport/viewport";
import { drawFrameTitle, getFrameTitle } from "./draw-frame-title";
import { getCornerSize, getFrameParts, getOrnamentReach, getStack } from "./frame-parts";

/** Draw the frame for a window of the given size, on the map or on its copy in an export */
export function drawFrame(
  layer: Layer,
  root: ParentNode = document,
  windowWidth = viewport.width,
  windowHeight = viewport.height
): void {
  const { frame } = styles;
  const { scale, margin } = frame.options;
  const [width, height] = [windowWidth / scale, windowHeight / scale];

  layer.find(root)?.setAttribute("transform", `scale(${scale})`);
  const parts = getFrameParts(frame, { width, height, title: getFrameTitle(), id: "frame" });
  for (const [part, content] of Object.entries(parts)) {
    const group = layer.find(root, part);
    if (group) group.innerHTML = content;
  }

  const { depth } = getStack(frame);
  const corner = margin + Math.max(getCornerSize(frame, width, height), depth);
  const title = layer.find(root, "title");
  if (title) drawFrameTitle(title, layer, { width, height, middle: margin + depth / 2, corner });
}

export function removeFrame(layer: Layer): void {
  for (const part of Array.from(layer.getEl().children)) part.replaceChildren();
}

/** Put what stays on screen clear of the frame */
export function fitInFrame(): void {
  Layers.draw("coordinates", "scaleBar");
  fitLegendBox();
  window.dispatchEvent(new CustomEvent("map:framed"));
}

/** How deep the frame hides the map at each side; one that shows the map through or around it hides nothing */
export function getFrameCover(): number {
  const { attrs, options } = styles.frame;
  const isOpaque = Math.min(attrs.opacity ?? 1, options.paperOpacity, options.matOpacity) === 1;
  return isOpaque ? Math.floor(getFrameInset().side) : 0;
}

const CORNER_REACH = { square: 0, round: 0.3, chamfered: 1, notched: 1, scalloped: 1, crossed: 1 }; // of its size, along a side

/** How much of the window the frame takes, for what else stays on screen: from a side, and along it from a corner */
export function getFrameInset(): { side: number; corner: number } {
  if (!Layers.isOn("frame")) return { side: 0, corner: 0 };
  const { frame } = styles;
  const { scale, margin, corners } = frame.options;
  const cut = getCornerSize(frame, viewport.width / scale, viewport.height / scale) * CORNER_REACH[corners];
  const side = Math.min((margin + getStack(frame).depth) * scale, viewport.height / 3);
  return { side, corner: Math.min(side + Math.max(cut, getOrnamentReach(frame)) * scale, viewport.width / 3) };
}
