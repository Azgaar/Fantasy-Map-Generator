// The title of the map frame: its text is measured on the page, its box is cut to it
import type { Layer } from "@/renderers/layer";
import { rn } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";
import { getTitleBox, type TitleBox } from "./title-box";

/** The size of the window, how deep the middle of the frame lies in it and how much of a side a corner takes */
type Room = { width: number; height: number; middle: number; corner: number };

const CORNER_GAP = 12; // between a corner and the title next to it

/** The text of the title: the map's name unless the style has its own */
export function getFrameTitle(): string {
  const { text, case: letterCase } = styles.frame.groups.title.options;
  const title = text || options.map.lore.name;
  if (letterCase === "uppercase") return title.toUpperCase();
  if (letterCase === "lowercase") return title.toLowerCase();
  if (letterCase === "capitalize") return title.replace(/(^|[\s-])\p{L}/gu, start => start.toUpperCase());
  return title;
}

export function drawFrameTitle(root: SVGGElement, layer: Layer, room: Room): void {
  const { attrs, options } = styles.frame.groups.title;
  const title = getFrameTitle();
  root.innerHTML = options.show ? `<g><text text-anchor="middle" dy=".34em">${escapeHtml(title)}</text></g>` : "";
  const text = root.querySelector("text"); // the shift puts the middle of the capitals on y, alike in every renderer
  if (!text) return;

  const fontSize = Number.parseFloat(attrs["font-size"]);
  const spacing = attrs["letter-spacing"] ?? 0; // follows the last letter too
  const box = getTitleBox(options, text.getComputedTextLength() - spacing, fontSize);
  text.setAttribute("x", String(rn((box.body.width + spacing) / 2, 2)));
  text.setAttribute("y", String(rn(box.body.height / 2, 2)));
  if (options.shape === "none") addHalo(text, fontSize);
  text.insertAdjacentHTML("beforebegin", box.markup);
  text.parentElement!.setAttribute("transform", placeBox(box, room));
  redrawWithFont(attrs["font-family"], title, layer);
}

function addHalo(text: SVGTextElement, fontSize: number): void {
  const { background, backgroundOpacity } = styles.frame.groups.title.options;
  text.setAttribute("stroke", background);
  text.setAttribute("stroke-opacity", String(backgroundOpacity));
  text.setAttribute("stroke-width", String(rn(fontSize / 6, 2)));
  text.setAttribute("stroke-linejoin", "round");
  text.setAttribute("paint-order", "stroke");
}

/** The transform that puts the box over the inner half of the frame, or as far from it as the style shifts it; a title
 * too long for the window is made smaller */
function placeBox({ body, over }: TitleBox, room: Room): string {
  const { position, shift } = styles.frame.groups.title.options;
  const [row, column] = position.split("-");
  const [width, height] = [body.width + over.side * 2, body.height + over.top + over.bottom];
  const gap = room.corner + CORNER_GAP;
  const scale = Math.min((room.width - gap * 2) / width, 1);

  let x = (room.width - width * scale) / 2;
  if (column === "left") x = gap;
  if (column === "right") x = room.width - gap - width * scale;

  const fromEdge = Math.max(room.middle + shift, 1);
  const y = row === "top" ? fromEdge : room.height - fromEdge - height * scale;
  return `translate(${rn(x + over.side * scale, 2)} ${rn(y + over.top * scale, 2)}) scale(${rn(scale, 3)})`;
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
