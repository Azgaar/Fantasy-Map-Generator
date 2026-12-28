// The compass rose: rhumb lines, points, a ring and marks round one center, all made of a few options. The rules it
// follows are from https://heredragonsabound.blogspot.com/2020/02/map-compasses-part-1.html and the posts after it
import { pointRadial, range } from "d3";
import type { Layer } from "@/renderers/layers/layer";
import type { CompassRose } from "@/types/styles";
import { rn } from "@/utils/number-utils";

const RADIUS = 212; // of the ring, in units of the rose; the placement scales them to map pixels
const OVERHANG = 22; // how far the points go out of the ring they cross
const GAP = 3; // between the ring and the points it holds
const HAIRLINE = 1.1;
const LINE_REACH = 20000; // past the edge of any map

/** How deep each ring is; its divisions are a multiple of the points, never between them */
const RINGS: Record<CompassRose["ring"], { depth: number; draw: (rose: CompassRose) => string }> = {
  none: { depth: 0, draw: () => "" },
  single: { depth: 2, draw: () => circle(RADIUS, 4) },
  double: { depth: 10, draw: () => circle(RADIUS, 4) + circle(RADIUS - 9, 1.5) },
  band: {
    depth: 5,
    draw: ({ ringColor }) => circle(RADIUS, 8) + circle(RADIUS - 1, 8, `stroke="${ringColor}"`) + circle(RADIUS - 5)
  },
  bars: { depth: 12, draw: drawBars },
  ticks: { depth: 14, draw: () => circle(RADIUS, 3) + drawTicks() },
  dots: {
    depth: 17,
    draw: ({ ringColor }) => {
      const dots = around(32).map(angle => {
        const [x, y] = place(angle, RADIUS - 8);
        return `<circle cx="${x}" cy="${y}" r="3"/>`;
      });
      return `${circle(RADIUS, 3)}${circle(RADIUS - 16, 1.5)}<g fill="${ringColor}" stroke="none">${dots.join("")}</g>`;
    }
  }
};

/** What covers the place where the points meet, for the size they leave to it */
const CENTERS: Record<CompassRose["center"], (rose: CompassRose, size: number) => string> = {
  none: () => "",
  disc: ({ light, dark }, size) => disc(size, light) + disc(size * 0.35, dark),
  circles: ({ light, ringColor }, size) => disc(size, light) + disc(size * 0.72, ringColor) + disc(size * 0.35, light)
};

/** The side of a point, from its tip to the shoulder it shares with the next one; `sign` tells the left from the right */
const SIDES: Record<Side, (point: Point, sign: number) => string> = {
  straight: ({ angle, shoulder, spread }, sign) => `L${at(angle + sign * spread, shoulder)}`,
  curved: ({ angle, shoulder, spread }, sign) =>
    `Q${at(angle + sign * spread * 0.35, shoulder * 1.05)} ${at(angle + sign * spread, shoulder)}`,
  wavy: ({ angle, tip, shoulder, spread }, sign) => {
    const bends = `${at(angle + sign * spread * 0.2 - 9, tip * 0.72)} ${at(angle + sign * spread * 0.55 + 14, tip * 0.5)}`;
    return `C${bends} ${at(angle + sign * spread, shoulder)}`;
  }
};
type Side = Exclude<CompassRose["shape"], "ornate">;
type Point = { angle: number; tip: number; shoulder: number; spread: number };

/** The ornate points stand on a circle; drawn to the south, where the light side is on the right */
const ORNATE = {
  half: "M39.4 95.2C33.7 104 30.8 110.5 28.9 117.2C15.2 113.4 13.5 127.2 23 131C13.7 145.8 7.8 173.9 0 212L0 103A103 103 0 0 0 39.4 95.2Z",
  small: "M-32 160.8A164 164 0 0 0 32 160.8C18.9 170.1 8.4 176.3 0 207C-8.4 176.3 -18.9 170.1 -32 160.8Z",
  width: 0.25 // the width it is drawn for
};

const FLEUR =
  "M0-44C8-34 11-26 7-16 16-26 27-22 25-12 24-5 15-4 14-10 10-9 8-5 7-2H10V3H5L7 12 0 18-7 12-5 3H-10V-2H-7C-8-5-10-9-14-10-15-4-24-5-25-12-27-22-16-26-7-16-11-26-8-34 0-44Z";

const NAMES = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const NAMED: Record<CompassRose["letters"], string[]> = {
  none: [],
  north: ["N"],
  cardinal: ["N", "E", "S", "W"],
  all: NAMES
};

export function drawCompass(layer: Layer): void {
  layer.getChild("compassRose").innerHTML = getRose(styles.compass.groups.compassRose.options);
}

export function getRose(rose: CompassRose): string {
  const drawing = rose.shape === "ornate" ? drawOrnate(rose) : drawStar(rose);
  return `<g stroke="${rose.stroke}" stroke-width="${HAIRLINE}">${drawLines(rose)}${drawing}${drawMarks(rose)}</g>`;
}

function drawLines({ lines }: CompassRose): string {
  if (!lines) return "";
  return `<path stroke-opacity="0.85" d="${around(32, angle => `M0 0L${at(angle, LINE_REACH)}`)}"/>`;
}

/** Points of two sides that meet in the center, the smaller ones under the bigger */
function drawStar(rose: CompassRose): string {
  const { points, light, dark, accent, overhang } = rose;
  const shape = rose.shape as Side;
  const shoulder = RADIUS * rose.width;
  const inner = getInnerRadius(rose);
  const ordinal = overhang && rose.ring !== "none" ? inner : inner * 0.8;
  const other = shape === "wavy" ? "straight" : shape; // only one tier waves

  const draw = (count: number, start: number, tip: number, side: Side, color: string): string => {
    const spread = count === 8 ? 22.5 : 45;
    const getHalves = (sign: number) =>
      around(count, angle => {
        const point = { angle: angle + start, tip, shoulder, spread };
        const spine = side === "wavy" ? `C${at(point.angle + 14, tip * 0.3)} ${at(point.angle - 9, tip * 0.6)} ` : "L";
        return `M${at(point.angle, tip)}${SIDES[side](point, sign)}L0 0${spine}${at(point.angle, tip)}Z`;
      });
    return `<path fill="${light}" d="${getHalves(-1)}"/><path fill="${color}" d="${getHalves(1)}"/>`;
  };

  return [
    RINGS[rose.ring].draw(rose),
    points === 16 ? draw(8, 22.5, ordinal * 0.78, other, accent) : "",
    points > 4 ? draw(4, 45, ordinal, shape, accent) : "",
    draw(4, 0, getReach(rose), points > 4 ? other : shape, dark),
    CENTERS[rose.center](rose, shoulder * 0.62)
  ].join("");
}

/** A crown of points round a wide open center */
function drawOrnate(rose: CompassRose): string {
  const { points, light, dark, accent, stroke, ringColor, center } = rose;
  const width = Math.min(rose.width / ORNATE.width, 1);
  const scale = getReach(rose) / RADIUS;
  const draw = (path: string, fill: string, angles: number[], mirror = 1) =>
    angles.map(angle => `<path d="${path}" fill="${fill}" transform="rotate(${angle}) scale(${width * mirror} 1)"/>`);

  const main = around(Math.min(points, 8));
  const small = around(8).map(angle => angle + 22.5);
  const hub = `<circle r="9" fill="${stroke}" stroke="${dark}" stroke-width="8"/>`;
  const film = 'fill="#ffffff" fill-opacity="0.1"';
  return [
    center === "none" ? "" : hub,
    center === "circles" ? circle(75, 8, `stroke="${ringColor}" ${film}`) + circle(71) + circle(79) : "",
    rose.ring === "none" ? "" : `<circle r="${RADIUS - 1}" stroke="none" ${film}/>`,
    RINGS[rose.ring].draw(rose),
    `<g transform="scale(${rn(scale, 3)})">`,
    [94, 152, 164].map(radius => circle(radius)).join(""),
    ...draw(ORNATE.half, light, main),
    ...draw(ORNATE.half, dark, main, -1),
    ...(points === 16 ? draw(ORNATE.small, accent, small) : []),
    "</g>"
  ].join("");
}

/** The fleur-de-lis takes the place of N, the letters are the outermost */
function drawMarks(rose: CompassRose): string {
  const edge = Math.max(getReach(rose), RADIUS + 4) + 6;
  const fleur = `<path d="${FLEUR}" fill="${rose.accent}" transform="translate(0 ${-edge - 21}) scale(1.15)"/>`;
  const names = NAMED[rose.letters].filter(name => name !== "N" || !rose.fleur);
  const letters = names.map(name => {
    const [size, distance] = name.length === 1 ? [38, edge + 21] : [24, RADIUS + 23];
    const [x, y] = place(NAMES.indexOf(name) * 45, distance);
    return `<text x="${x}" y="${y}" font-size="${size}">${name}</text>`;
  });
  const font = `font-family="${rose["font-family"]}" text-anchor="middle" dominant-baseline="central"`;
  return `${rose.fleur ? fleur : ""}<g fill="${rose.stroke}" stroke="none" ${font}>${letters.join("")}</g>`;
}

function drawBars({ points, light, ringColor }: CompassRose): string {
  const count = points === 16 ? 64 : 32;
  const step = 360 / count;
  const [outer, inner] = [RADIUS, RADIUS - 11];
  const getBars = (start: number) =>
    around(count / 2, turn => {
      const [from, to] = [turn + start, turn + start + step];
      const sides = `A${outer} ${outer} 0 0 1 ${at(to, outer)}L${at(to, inner)}A${inner} ${inner} 0 0 0 ${at(from, inner)}`;
      return `M${at(from, outer)}${sides}Z`;
    });
  const bars = `<path fill="${light}" d="${getBars(step / 2)}"/><path fill="${ringColor}" d="${getBars(-step / 2)}"/>`;
  return bars + circle(outer, 2) + circle(inner, 2); // the bars that are of the sea's color still have an edge
}

function drawTicks(): string {
  const getLength = (angle: number) => (angle % 45 === 0 ? 14 : angle % 15 === 0 ? 9 : 5);
  const ticks = around(72, angle => `M${at(angle, RADIUS)}L${at(angle, RADIUS - getLength(angle))}`);
  return `<path stroke-width="2" d="${ticks}"/>`;
}

/** Where the points end: before the ring or out of it, never inside */
function getReach(rose: CompassRose): number {
  if (!rose.overhang || rose.ring === "none") return getInnerRadius(rose);
  return rose.shape === "ornate" ? RADIUS : RADIUS + OVERHANG;
}

function getInnerRadius({ ring }: CompassRose): number {
  return ring === "none" ? RADIUS : RADIUS - RINGS[ring].depth - GAP;
}

const circle = (radius: number, width = HAIRLINE, attrs = "") =>
  `<circle r="${radius}" stroke-width="${width}" ${attrs}/>`;
const disc = (radius: number, fill: string) => `<circle r="${rn(radius, 2)}" fill="${fill}"/>`;

/** The angles of `count` even turns from the north, or the path drawn at each */
function around(count: number): number[];
function around(count: number, draw: (angle: number) => string): string;
function around(count: number, draw?: (angle: number) => string): number[] | string {
  const angles = range(count).map(index => (index * 360) / count);
  return draw ? angles.map(draw).join("") : angles;
}

/** The point at an angle clockwise from the north */
function place(angle: number, radius: number): [number, number] {
  const [x, y] = pointRadial((angle * Math.PI) / 180, radius);
  return [rn(x, 2), rn(y, 2)];
}
const at = (angle: number, radius: number) => place(angle, radius).join(" ");
