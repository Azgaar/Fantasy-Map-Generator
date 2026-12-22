// The title of the map frame and the box around it
import type { Layer } from "@/renderers/layer";
import { rn } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";
import { FrameOutline } from "./frame-outline";
import { getGround, getLines } from "./frame-paths";

/** The size of the window, how deep the middle of the frame lies in it and how much of a side a corner takes */
type Room = { width: number; height: number; middle: number; corner: number };
type Box = { width: number; height: number; tail: number }; // the tail of a ribbon sticks out on both sides

const CORNER_GAP = 12; // between a corner and the title next to it
const TAIL_LENGTH = 0.8; // the sizes of a ribbon's tail are in shares of the box height
const TAIL_DROP = 0.22;

/** The text of the title: the map's name unless the style has its own */
export const getFrameTitle = (): string => styles.frame.groups.title.options.text || options.map.lore.name;

export function drawFrameTitle(root: SVGGElement, layer: Layer, room: Room): void {
  const { attrs, options } = styles.frame.groups.title;
  const title = getFrameTitle();
  root.innerHTML = options.show ? `<g><text text-anchor="middle" dy=".34em">${escapeHtml(title)}</text></g>` : "";
  const text = root.querySelector("text"); // the shift puts the middle of the capitals on y, alike in every renderer
  if (!text) return;

  const box = drawBox(text);
  text.parentElement!.setAttribute("transform", placeBox(box, room));
  redrawWithFont(attrs["font-family"], title, layer);
}

/** Put the text in a box cut to it, with the top left corner at the origin */
function drawBox(text: SVGTextElement): Box {
  const { attrs, options } = styles.frame.groups.title;
  const { shape, padding, line, lineWidth, lineColor, background, backgroundOpacity } = options;
  const fontSize = Number.parseFloat(attrs["font-size"]);
  const spacing = attrs["letter-spacing"] ?? 0; // follows the last letter too

  const border = shape === "none" || line === "none" ? 0 : lineWidth;
  const height = fontSize * 1.1 + (padding + border) * 2;
  const isPlain = shape === "none" || shape === "square" || shape === "ribbon";
  const cut = isPlain ? 0 : Math.max(height * 0.28, border * 1.2);
  const width = text.getComputedTextLength() - spacing + (padding * 1.8 + border + cut) * 2;
  const tail = shape === "ribbon" ? height * TAIL_LENGTH : 0;

  text.setAttribute("x", String(rn((width + spacing) / 2, 2)));
  text.setAttribute("y", String(rn(height / 2, 2)));

  if (shape === "none") {
    text.setAttribute("stroke", background); // a halo
    text.setAttribute("stroke-opacity", String(backgroundOpacity));
    text.setAttribute("stroke-width", String(rn(fontSize / 6, 2)));
    text.setAttribute("stroke-linejoin", "round");
    text.setAttribute("paint-order", "stroke");
    return { width, height, tail };
  }

  const outline = new FrameOutline(0, 0, width, height, isPlain ? "square" : shape, cut);
  const tails = tail ? drawTail(0, -1, height, tail) + drawTail(width, 1, height, tail) : "";
  const back = getGround(outline.path(0), background, backgroundOpacity);
  const lines = getLines(outline, 0, { type: line, width: border });
  text.insertAdjacentHTML("beforebegin", `${tails}${back}<g stroke="${lineColor}">${lines}</g>`);
  return { width, height, tail };
}

/** The transform that puts the box on the frame; a title too long for the window is made smaller */
function placeBox({ width, height, tail }: Box, room: Room): string {
  const { position, shift } = styles.frame.groups.title.options;
  const [row, column] = position.split("-");
  const gap = room.corner + CORNER_GAP;
  const scale = Math.min((room.width - gap * 2) / (width + tail * 2), 1);
  const [boxWidth, boxHeight] = [width * scale, height * scale];

  const start = gap + tail * scale;
  let x = (room.width - boxWidth) / 2;
  if (column === "left") x = start;
  if (column === "right") x = room.width - start - boxWidth;

  const drop = tail ? boxHeight * TAIL_DROP : 0;
  const fromEdge = Math.max(room.middle + shift - boxHeight / 2, 1);
  const y = row === "top" ? fromEdge : room.height - Math.max(fromEdge, drop + 1) - boxHeight;
  return `translate(${rn(x, 2)} ${rn(y, 2)}) scale(${rn(scale, 3)})`;
}

/** A tail of a ribbon, from a side of the box out, with the fold it turns under */
function drawTail(side: number, out: 1 | -1, height: number, length: number): string {
  const { background, lineColor } = styles.frame.groups.title.options;
  const [top, bottom] = [height * TAIL_DROP, height * (1 + TAIL_DROP)];
  const [near, far] = [side - out * length * 0.4, side + out * length * 0.6];
  const notch = far - out * height * 0.3;
  const tail = `M${near} ${top}L${far} ${top}L${notch} ${(top + bottom) / 2}L${far} ${bottom}L${near} ${bottom}Z`;
  const fold = `M${side} ${height}L${near} ${height}L${near} ${bottom}Z`;
  return (
    `<path d="${tail}" fill="${background}" stroke="${lineColor}"/>` +
    `<path d="${fold}" fill="${lineColor}" stroke="none"/>`
  );
}

const requestedFonts = new Set<string>();

/** The box is cut to the text, so it is cut again once the font is there */
function redrawWithFont(family: string, title: string, layer: Layer): void {
  if (requestedFonts.has(family)) return;
  requestedFonts.add(family);
  const font = `16px "${family}"`;
  if (document.fonts.check(font, title)) return;
  void document.fonts.load(font, title).then(() => layer.params.draw?.(layer));
}
