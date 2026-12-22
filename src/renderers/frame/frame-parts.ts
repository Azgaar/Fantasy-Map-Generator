// The parts of a frame from the window's edge in (line, trim, band, trim, line, scale) and its corner ornaments, as
// markup for the group of each. The title is apart: its text has to be measured, see draw-frame-title.ts
import { type Cell, CORNER_ORNAMENTS, CORNER_PLATES, FRAME_MOTIFS } from "@/data/frame-motifs";
import { getRuneMotif } from "@/data/frame-runes";
import type { StylesData } from "@/types/styles";
import { FrameOutline } from "./frame-outline";
import { CellPaths, getGround, getLines, getPattern, getShading, getTornEdge } from "./frame-paths";

export type FrameStyle = StylesData["frame"];
type Pattern = FrameStyle["groups"]["band" | "scale"];

/** What the frame is drawn for; the size is in its own units */
export type FramePlace = { width: number; height: number; title: string; id: string };
export type FramePart = Exclude<keyof FrameStyle["groups"], "title"> | "paper";

export function getFrameParts(frame: FrameStyle, { width, height, title, id }: FramePlace): Record<FramePart, string> {
  const { margin, corners, paper, paperOpacity, mat, matOpacity } = frame.options;
  const { outer, trim, band, inner, scale, corners: ornaments } = frame.groups;
  const { depth, ...insets } = getStack(frame);

  const isCrossed = corners === "crossed";
  const cut = getCornerSize(frame, width, height);
  const getOutline = (shape: FrameOutline["shape"]) =>
    new FrameOutline(margin, margin, width - margin * 2, height - margin * 2, shape, cut);
  const outline = getOutline(isCrossed ? "notched" : corners);
  const innermost = isCrossed ? getOutline("square") : outline;

  const torn =
    outer.options.show && outer.options.type === "torn" ? getTornEdge(outline, 0, outer.options.width) : null;
  const edge = torn?.edge ?? outline.path(0);
  const sheet = `M0 0L${width} 0L${width} ${height}L0 ${height}Z`;

  const drawPattern = (part: string, inset: number | null, { options }: Pattern, isFlipped = false): string => {
    const { motif, width, accent, shading, ground, groundOpacity } = options;
    if (inset === null) return "";
    const strip = { ...options, inset, isFlipped };
    const paths = getPattern(outline, motif === "runes" ? getRuneMotif(title) : FRAME_MOTIFS[motif], strip);
    return [
      getGround(outline.path(inset) + outline.path(inset + width), ground, groundOpacity),
      paths.getMarkup(accent),
      getShading(outline, strip, shading, paths.fills + paths.accents, `${id}-${part}`)
    ].join("");
  };
  const drawLines = (lines: FrameOutline, inset: number | null, { options }: FrameStyle["groups"]["inner"]) => {
    if (inset === null) return "";
    // crossing lines are straps of paper: the inner one hides the outer, and no map shows through either
    const strap = isCrossed ? lines.path(inset) + lines.path(inset + options.width) : "";
    return (strap && getGround(strap, paper, paperOpacity)) + getLines(lines, inset, options);
  };

  return {
    paper: getGround(sheet + edge, mat, matOpacity) + getGround(edge + innermost.path(depth), paper, paperOpacity),
    outer: torn
      ? `<path d="${torn.edge}${torn.cracks}" fill="none" stroke-width="${Math.max(outer.options.width / 9, 1)}"/>`
      : drawLines(outline, insets.outer, outer as FrameStyle["groups"]["inner"]),
    trim: drawPattern("outer", insets.outerTrim, trim) + drawPattern("inner", insets.innerTrim, trim, true),
    band: drawPattern("band", insets.band, band),
    inner: drawLines(innermost, insets.inner, inner),
    scale: drawPattern("scale", insets.scale, scale),
    corners: drawCorners(outline, depth, ornaments.options)
  };
}

/** How far in each part starts, counted from the frame's outer edge, and the depth of them all; null is a part that is off */
export function getStack({ options: { spacing }, groups }: FrameStyle) {
  const { outer, trim, band, inner, scale } = groups;
  let depth = 0;
  const add = (isOn: boolean, width: number): number | null => {
    if (!isOn) return null;
    const inset = depth ? depth + spacing : 0;
    depth = inset + width;
    return inset;
  };

  const hasTrim = (side: "outer" | "inner") => trim.options.show && [side, "both"].includes(trim.options.sides);
  const insets = {
    outer: add(outer.options.show, outer.options.width),
    outerTrim: add(hasTrim("outer"), trim.options.width),
    band: add(band.options.show, band.options.width),
    innerTrim: add(hasTrim("inner"), trim.options.width),
    inner: add(inner.options.show, inner.options.width),
    scale: add(scale.options.show, scale.options.width)
  };
  return { ...insets, depth };
}

/** How far along a side a cut corner goes; never less than the parts need to turn it */
export function getCornerSize(frame: FrameStyle, width: number, height: number): number {
  return Math.min(Math.max(frame.options.cornerSize, getStack(frame).depth * 1.15), width / 3, height / 3);
}

/** How far into the map an ornament goes from the frame's inner corner; in a cut corner it has a place of its own */
export function getOrnamentReach(frame: FrameStyle): number {
  const { show, ornament, size } = frame.groups.corners.options;
  if (!show) return 0;
  const { depth } = getStack(frame);
  const across = getOrnamentSize(depth, size);
  if (CORNER_ORNAMENTS[ornament].isInside) return across;
  return frame.options.corners === "square" ? Math.max((across - depth) / 2, 0) : 0;
}

const getOrnamentSize = (depth: number, size: number) => Math.max(depth, 10) * size;

function drawCorners(
  outline: FrameOutline,
  depth: number,
  options: FrameStyle["groups"]["corners"]["options"]
): string {
  const { show, plate, ground, groundOpacity } = options;
  if (!show) return "";
  const ornament = CORNER_ORNAMENTS[options.ornament];
  const size = getOrnamentSize(depth, options.size);
  const place = (cell: Cell, start: number, size: number): string => {
    const paths = new CellPaths();
    for (const corner of [0, 1, 2, 3])
      paths.add(cell, (u, v) => outline.place(corner, [start + u * size, start + v * size]));
    return paths.getMarkup();
  };

  if (ornament.isInside) return place(ornament, outline.cornerMiddle(depth), size);
  const start = Math.max(getOrnamentMiddle(outline, depth) - size / 2, -outline.x); // not past the window's edge
  if (plate === "none") return place(ornament, start, size);
  return [
    `<g fill="${ground}" fill-opacity="${groundOpacity}">${place(CORNER_PLATES[plate], start, size)}</g>`,
    place(ornament, start + size * 0.15, size * 0.7)
  ].join("");
}

/** An ornament fills the room a notched or a scalloped corner leaves outside the frame, else it sits on the frame */
function getOrnamentMiddle(outline: FrameOutline, depth: number): number {
  if (outline.shape === "notched") return outline.size / 2;
  if (outline.shape === "scalloped") return outline.size / 3;
  return outline.cornerMiddle(depth / 2);
}
