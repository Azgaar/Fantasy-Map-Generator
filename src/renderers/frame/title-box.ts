// The box of a frame's title: its shapes, cut to the text
import type { FRAME_TITLE_SHAPES } from "@/data/style-choices";
import type { StylesData } from "@/types/styles";
import { rn } from "@/utils/number-utils";
import { type CornerShape, FrameOutline, getPolygon, type Outline } from "./frame-outline";
import { getGround, getLines } from "./frame-paths";

type TitleStyle = StylesData["frame"]["groups"]["title"]["options"];
type Size = { width: number; height: number };
type Drawing = { outline: Outline; ground?: string; behind?: string; front?: string }; // the ground is the outline's own if not given

interface TitleShape {
  room: number; // on both sides of the text, in heights of the body
  over?: { side: number; top: number; bottom: number }; // what sticks out of the body, in the same
  draw: (body: Size, style: TitleStyle, border: number) => Drawing;
}

const TAIL = { side: 0.48, top: 0, bottom: 0.22 };
const ROLL = { side: 0.36, top: 0.1, bottom: 0.1 };

const TITLE_SHAPES: Record<Exclude<keyof typeof FRAME_TITLE_SHAPES, "none">, TitleShape> = {
  square: cornered("square", 0),
  round: cornered("round", 0.28),
  oval: cornered("round", 0.5, 0.3),
  chamfered: cornered("chamfered", 0.28),
  hexagon: polygon(0.42, ({ width, height }) => [
    [height / 2, 0],
    [width - height / 2, 0],
    [width, height / 2],
    [width - height / 2, height],
    [height / 2, height],
    [0, height / 2]
  ]),
  trapezoid: polygon(0.3, ({ width, height }, { position }) => {
    const [wide, narrow] = position.startsWith("top") ? [0, height * 0.4] : [height * 0.4, 0];
    return [
      [wide, 0],
      [width - wide, 0],
      [width - narrow, height],
      [narrow, height]
    ];
  }),
  notched: cornered("notched", 0.28),
  plaque: {
    room: 0.54,
    draw: ({ width, height }, _style, border) => {
      const inset = border + height * 0.34;
      return {
        outline: new FrameOutline(0, 0, width, height, "notched", height * 0.14),
        front: [inset, width - inset].map(x => drawScrew(x, height / 2, height * 0.09)).join("")
      };
    }
  },
  scalloped: cornered("scalloped", 0.28),
  bracket: {
    room: 0.46,
    draw: ({ width, height }, _style, border) => ({
      outline: new FrameOutline(0, 0, width, height, "scalloped", height / 2 - border)
    })
  },
  ribbon: {
    room: 0,
    over: TAIL,
    draw: ({ width, height }, style) => ({
      outline: new FrameOutline(0, 0, width, height, "square", 0),
      behind: drawTail(0, -1, height, style) + drawTail(width, 1, height, style)
    })
  },
  banner: polygon(0.42, ({ width, height }) => [
    [0, 0],
    [width, 0],
    [width - height * 0.36, height / 2],
    [width, height],
    [0, height],
    [height * 0.36, height / 2]
  ]),
  scroll: {
    room: 0.1,
    over: ROLL,
    draw: ({ width, height }, style, border) => ({
      outline: new FrameOutline(0, 0, width, height, "square", 0),
      front: [-ROLL.side * height, width].map(x => drawRoll(x, height, style, border)).join("")
    })
  },
  lines: {
    room: 0.2,
    draw: ({ width, height }) => ({
      outline: { path: inset => `M0 ${rn(inset, 2)}H${rn(width, 2)}M0 ${rn(height - inset, 2)}H${rn(width, 2)}` },
      ground: `M0 0H${rn(width, 2)}V${rn(height, 2)}H0Z`
    })
  }
};

/** The body holds the text in its middle and has its top left corner at the origin; `over` is what sticks out of it */
export type TitleBox = { body: Size; over: { side: number; top: number; bottom: number }; markup: string };

export function getTitleBox(style: TitleStyle, textWidth: number, fontSize: number): TitleBox {
  const { shape, padding, line, lineWidth, lineColor, background, backgroundOpacity } = style;
  const border = shape === "none" || line === "none" ? 0 : lineWidth;
  const height = fontSize * 1.1 + (padding + border) * 2;
  const getBody = (room: number) => ({ width: textWidth + (padding * 1.8 + border + room * height) * 2, height });
  if (shape === "none") return { body: getBody(0), over: { side: 0, top: 0, bottom: 0 }, markup: "" };

  const { room, over = { side: 0, top: 0, bottom: 0 }, draw } = TITLE_SHAPES[shape];
  const body = getBody(room);
  const { outline, ground = outline.path(0), behind = "", front = "" } = draw(body, style, border);
  return {
    body,
    over: { side: over.side * height, top: over.top * height, bottom: over.bottom * height },
    markup: [
      behind,
      getGround(ground, background, backgroundOpacity),
      `<g stroke="${lineColor}">${getLines(outline, 0, { type: line, width: border })}${front}</g>`
    ].join("")
  };
}

function cornered(shape: CornerShape, cut: number, room = cut): TitleShape {
  return {
    room,
    draw: ({ width, height }, _style, border) => ({
      outline: new FrameOutline(0, 0, width, height, shape, Math.max(cut * height, border * 1.2))
    })
  };
}

function polygon(room: number, getPoints: (body: Size, style: TitleStyle) => [number, number][]): TitleShape {
  return { room, draw: (body, style) => ({ outline: getPolygon(getPoints(body, style)) }) };
}

function drawScrew(x: number, y: number, radius: number): string {
  const slot = radius * 0.6;
  return (
    `<circle cx="${rn(x, 2)}" cy="${rn(y, 2)}" r="${rn(radius, 2)}" fill="none"/>` +
    `<path d="M${rn(x - slot, 2)} ${rn(y + slot, 2)}L${rn(x + slot, 2)} ${rn(y - slot, 2)}"/>`
  );
}

/** A tail of a ribbon, from a side of the body out, with the fold it turns under */
function drawTail(side: number, out: 1 | -1, height: number, { background, lineColor }: TitleStyle): string {
  const [top, bottom] = [height * TAIL.bottom, height * (1 + TAIL.bottom)];
  const [near, far] = [side - out * height * 0.32, side + out * height * TAIL.side];
  const notch = far - out * height * 0.3;
  const tail = `M${near} ${top}L${far} ${top}L${notch} ${(top + bottom) / 2}L${far} ${bottom}L${near} ${bottom}Z`;
  const fold = `M${side} ${height}L${near} ${height}L${near} ${bottom}Z`;
  return (
    `<path d="${tail}" fill="${background}" stroke="${lineColor}"/>` +
    `<path d="${fold}" fill="${lineColor}" stroke="none"/>`
  );
}

/** A rolled end of a scroll */
function drawRoll(x: number, height: number, { background, line }: TitleStyle, border: number): string {
  const [width, top] = [height * ROLL.side, -height * ROLL.top];
  const roll = new FrameOutline(x, top, width, height - top * 2, "round", width / 2);
  const [from, to] = [top + width * 0.6, height - top - width * 0.6];
  return [
    getGround(roll.path(0), background, 1),
    getLines(roll, 0, { type: line === "none" ? "none" : "single", width: Math.min(border, 1.5) }),
    `<path d="M${rn(x + width * 0.36, 2)} ${rn(from, 2)}V${rn(to, 2)}M${rn(x + width * 0.64, 2)} ${rn(from, 2)}V${rn(to, 2)}" stroke-opacity=".5"/>`
  ].join("");
}
