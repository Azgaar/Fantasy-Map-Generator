// The map frame stays on screen like the vignette, so the zoom never redraws it
import { FrameMotifs } from "@/model/frame-motifs";
import { MapFrames } from "@/model/map-frames";
import type { Layer } from "@/renderers/layers/layer";
import { Layers } from "@/renderers/layers/layers";
import { fitLegendBox } from "@/renderers/layers/legend/draw-legend";
import { viewport } from "@/renderers/viewport/viewport";
import type { FrameStyle } from "@/types/styles";
import { drawFrameTitle } from "./draw-frame-title";
import { FrameOutline } from "./frame-outline";
import { type FramePart, getCornerSize, getFrameParts, getOrnamentReach, getStack } from "./frame-parts";
import { CellPaths, getGround, getPattern } from "./frame-paths";

type Band = Pick<FrameStyle["groups"]["band"]["options"], "motif" | "length" | "accent" | "ground" | "groundOpacity">;
type OrnamentId = FrameStyle["groups"]["corners"]["options"]["ornament"];

const CORNER_REACH = { square: 0, round: 0.3, chamfered: 1, notched: 1, scalloped: 1, crossed: 1 }; // of its size, along a side

/** Draws map frames; what they look like is up to the MapFrames model */
class FrameRenderer {
  /** The frame of the map for a window of the given size, on the map or on its copy in an export */
  draw(layer: Layer, root: ParentNode = document, windowWidth = viewport.width, windowHeight = viewport.height): void {
    const frame = MapFrames.current;
    const { scale, margin } = frame.options;
    const [width, height] = [windowWidth / scale, windowHeight / scale];

    layer.find(root)?.setAttribute("transform", `scale(${scale})`);
    const parts = getFrameParts(frame, { width, height, title: MapFrames.title, id: "frame" });
    for (const [part, content] of Object.entries(parts)) {
      const group = layer.find(root, part);
      if (group) group.innerHTML = content;
    }

    const { depth } = getStack(frame);
    const corner = margin + Math.max(getCornerSize(frame, width, height), depth);
    const title = layer.find(root, "title");
    if (title) drawFrameTitle(title, layer, { width, height, middle: margin + depth / 2, corner });
  }

  remove(layer: Layer): void {
    for (const part of Array.from(layer.getEl().children)) part.replaceChildren();
  }

  /** Put what else stays on screen clear of the frame */
  makeRoom(): void {
    Layers.draw("coordinates", "scaleBar");
    fitLegendBox();
    window.dispatchEvent(new CustomEvent("map:framed"));
  }

  /** How deep the frame hides the map at each side; one that shows the map through or around it hides nothing */
  getCover(): number {
    const { attrs, options } = MapFrames.current;
    const isOpaque = Math.min(attrs.opacity ?? 1, options.paperOpacity, options.matOpacity) === 1;
    return isOpaque ? Math.floor(this.getInset().side) : 0;
  }

  /** How much of the window the frame takes, for what else stays on screen: from a side, and along it from a corner */
  getInset(): { side: number; corner: number } {
    if (!Layers.isOn("frame")) return { side: 0, corner: 0 };
    const frame = MapFrames.current;
    const { scale, margin, corners } = frame.options;
    const cut = getCornerSize(frame, viewport.width / scale, viewport.height / scale) * CORNER_REACH[corners];
    const side = Math.min((margin + getStack(frame).depth) * scale, viewport.height / 3);
    return { side, corner: Math.min(side + Math.max(cut, getOrnamentReach(frame)) * scale, viewport.width / 3) };
  }

  /** The top left corner of a frame over the color of the sea; the id has to be unique on the page */
  getPicture(frame: FrameStyle, id: string): string {
    const parts = getFrameParts(frame, { width: 900, height: 600, title: MapFrames.title, id });
    const groups = Object.entries(parts).map(([part, content]) => {
      const attrs = Object.entries(part === "paper" ? {} : frame.groups[part as Exclude<FramePart, "paper">].attrs);
      const written = attrs.filter(([, value]) => value !== null).map(([name, value]) => `${name}="${value}"`);
      return `<g ${written.join(" ")}>${content}</g>`;
    });
    return `<svg viewBox="0 0 208 130" style="background: #a9c6cf">${groups.join("")}</svg>`;
  }

  /** A piece of a band from the middle of a side, across a box of the given size */
  getBandSample({ motif: id, length, accent, ground, groundOpacity }: Band, width: number, height: number): string {
    const [bandWidth, reach] = [14, 60]; // the side is longer than the box
    const top = (height - bandWidth) / 2;
    const outline = new FrameOutline(-reach, top, width + reach * 2, reach, "square", 0);
    const motif = FrameMotifs.get(id);
    const isScale = motif.cells.length > 1 && !motif.isRigid; // its bars are cut to have a few in the box
    const longest = isScale ? width / 3 / bandWidth / motif.length : 1;
    const strip = { inset: 0, width: bandWidth, length: Math.min(length, longest), gap: 0 };
    const paper = getGround(`M0 ${top}H${width}V${top + bandWidth}H0Z`, ground, groundOpacity);
    return paper + getPattern(outline, motif, strip).getMarkup(accent);
  }

  /** An ornament as high as a box of the given size, in its middle */
  getOrnamentSample(id: OrnamentId, width: number, height: number): string {
    const left = (width - height) / 2;
    const paths = new CellPaths();
    paths.add(FrameMotifs.getOrnament(id), (u, v) => [left + u * height, v * height]);
    return paths.getMarkup();
  }
}

export const FrameView = new FrameRenderer();
