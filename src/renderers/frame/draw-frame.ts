// The map frame: a stack of parts from the window's edge in (line, trim, band, trim, line) with the corner
// ornaments and the title on top. It stays on screen like the vignette, so the zoom never redraws it
import { type Cell, CORNER_ORNAMENTS, CORNER_PLATES, FRAME_MOTIFS, type Ornament } from "@/data/frame-motifs";
import { getRuneMotif } from "@/data/frame-runes";
import type { Layer } from "@/renderers/layer";
import { Layers } from "@/renderers/layers";
import { viewport } from "@/renderers/viewport/viewport";
import { drawFrameTitle, getFrameTitle } from "./draw-frame-title";
import { FrameOutline } from "./frame-outline";
import { CellPaths, getGround, getLines, getPattern } from "./frame-paths";

/** Draw the frame for a window of the given size, on the map or on its copy in an export */
export function drawFrame(
  layer: Layer,
  root: ParentNode = document,
  windowWidth = viewport.width,
  windowHeight = viewport.height
): void {
  const { scale, margin, corners, paper, paperOpacity, mat, matOpacity } = styles.frame.options;
  const { outer, trim, band, inner } = styles.frame.groups;
  const { depth, cut, ...insets } = getStack();

  const [width, height] = [windowWidth / scale, windowHeight / scale];
  const cornerSize = Math.min(cut, Math.min(width, height) / 3);
  const outline = new FrameOutline(margin, margin, width - margin * 2, height - margin * 2, corners, cornerSize);

  layer.find(root)?.setAttribute("transform", `scale(${scale})`);
  const put = (part: string, content: string) => {
    const group = layer.find(root, part);
    if (group) group.innerHTML = content;
  };

  const sheet = `M0 0L${width} 0L${width} ${height}L0 ${height}Z`;
  const grounds = [
    getGround(sheet + outline.path(0), mat, matOpacity),
    getGround(outline.path(0) + outline.path(depth), paper, paperOpacity)
  ];
  put("paper", grounds.join(""));
  put("outer", insets.outer === null ? "" : getLines(outline, insets.outer, outer.options));
  const outerTrim = drawPattern(outline, insets.outerTrim, trim.options);
  put("trim", outerTrim + drawPattern(outline, insets.innerTrim, trim.options, true));
  put("band", drawPattern(outline, insets.band, band.options));
  put("inner", insets.inner === null ? "" : getLines(outline, insets.inner, inner.options));
  put("corners", drawCorners(outline, depth));

  const title = layer.find(root, "title");
  const room = { width, height, middle: margin + depth / 2, corner: margin + Math.max(cornerSize, depth) };
  if (title) drawFrameTitle(title, layer, room);
}

export function removeFrame(layer: Layer): void {
  for (const part of Array.from(layer.getEl().children)) part.replaceChildren();
}

const CORNER_REACH = { square: 0, round: 0.3, chamfered: 1, notched: 1, scalloped: 1 }; // of its size, along a side

/** How much of the window the frame takes, for what else stays on screen: from a side, and along it from a corner */
export function getFrameInset(): { side: number; corner: number } {
  if (!Layers.isOn("frame")) return { side: 0, corner: 0 };
  const { scale, margin, corners } = styles.frame.options;
  const { depth, cut } = getStack();
  const ornament = getOrnament()?.isInside ? getOrnamentSize(depth) : 0;
  const reach = Math.max(cut * CORNER_REACH[corners], ornament);
  const side = Math.min((margin + depth) * scale, viewport.height / 3);
  return { side, corner: Math.min(side + reach * scale, viewport.width / 3) };
}

/** How far in each part starts, counted from the frame's outer edge, and the depth of them all; null is a part that is off */
function getStack() {
  const { spacing, cornerSize } = styles.frame.options;
  const { outer, trim, band, inner } = styles.frame.groups;
  let depth = 0;
  const add = (isOn: boolean, width: number): number | null => {
    if (!isOn) return null;
    const inset = depth ? depth + spacing : 0;
    depth = inset + width;
    return inset;
  };

  const hasTrim = (side: "outer" | "inner") =>
    trim.options.motif !== "none" && [side, "both"].includes(trim.options.sides);
  const insets = {
    outer: add(outer.options.type !== "none", outer.options.width),
    outerTrim: add(hasTrim("outer"), trim.options.width),
    band: add(band.options.motif !== "none", band.options.width),
    innerTrim: add(hasTrim("inner"), trim.options.width),
    inner: add(inner.options.type !== "none", inner.options.width)
  };
  return { ...insets, depth, cut: Math.max(cornerSize, depth * 1.15) };
}

type PatternOptions = (typeof styles.frame.groups)["band" | "trim"]["options"];

function drawPattern(
  outline: FrameOutline,
  inset: number | null,
  { motif, width, length, ground, groundOpacity }: PatternOptions,
  isFlipped = false
): string {
  if (inset === null || motif === "none") return "";
  const back = getGround(outline.path(inset) + outline.path(inset + width), ground, groundOpacity);
  const cells = motif === "runes" ? getRuneMotif(getFrameTitle()) : FRAME_MOTIFS[motif];
  return back + getPattern(outline, cells, { inset, width, length, isFlipped });
}

function getOrnament(): Ornament | null {
  const { ornament } = styles.frame.groups.corners.options;
  return ornament === "none" ? null : CORNER_ORNAMENTS[ornament];
}

const getOrnamentSize = (depth: number) => Math.max(depth, 10) * styles.frame.groups.corners.options.size;

function drawCorners(outline: FrameOutline, depth: number): string {
  const ornament = getOrnament();
  if (!ornament) return "";

  const place = (cell: Cell, start: number, size: number): string => {
    const paths = new CellPaths();
    for (const corner of [0, 1, 2, 3])
      paths.add(cell, (u, v) => outline.place(corner, [start + u * size, start + v * size]));
    return String(paths);
  };

  const { plate, ground, groundOpacity } = styles.frame.groups.corners.options;
  const size = getOrnamentSize(depth);
  if (ornament.isInside) return place(ornament, outline.cornerMiddle(depth), size);

  const start = Math.max(getOrnamentMiddle(outline, depth) - size / 2, -outline.x); // not past the window's edge
  if (plate === "none") return place(ornament, start, size);
  const plates = place(CORNER_PLATES[plate], start, size);
  return `<g fill="${ground}" fill-opacity="${groundOpacity}">${plates}</g>${place(ornament, start + size * 0.15, size * 0.7)}`;
}

/** An ornament fills the room a notched or a scalloped corner leaves outside the frame, else it sits on the frame */
function getOrnamentMiddle(outline: FrameOutline, depth: number): number {
  if (outline.shape === "notched") return outline.size / 2;
  if (outline.shape === "scalloped") return outline.size / 3;
  return outline.cornerMiddle(depth / 2);
}
