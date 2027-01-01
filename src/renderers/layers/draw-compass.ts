// The compass rose: rhumb lines, points, a ring and marks round one center, all made of a few options. The rules it
// follows are from https://heredragonsabound.blogspot.com/2020/02/map-compasses-part-1.html and the posts after it
import { pointRadial, range } from "d3";
import { CompassRoses } from "@/model/compass-roses";
import type { Layer } from "@/renderers/layers/layer";
import { viewport } from "@/renderers/viewport/viewport";
import type { CompassRose } from "@/types/styles";
import { rn } from "@/utils/number-utils";

const RADIUS = 212; // of the ring, in units of the rose; the placement scales them to map pixels
const HAIRLINE = 1.1;
const HATCHES = [0.2, 0.4, 0.6, 0.8]; // the lines on a side of a point, as shares of its width
const LINE_REACH = 20000; // past the edge of any map

/** Each ring and the radius it leaves to the points; its divisions are a multiple of the points, never between them */
const RINGS: Record<CompassRose["ring"], { room: number; draw: (rose: CompassRose) => string }> = {
  none: { room: RADIUS, draw: () => "" },
  single: { room: RADIUS - 5, draw: ({ ringWeight }) => circle(RADIUS, (ringWeight * 4) / HAIRLINE) },
  double: {
    room: RADIUS - 13,
    draw: ({ ringWeight }) =>
      circle(RADIUS, (ringWeight * 4) / HAIRLINE) + circle(RADIUS - 9, (ringWeight * 1.5) / HAIRLINE)
  },
  band: {
    room: RADIUS - 8,
    draw: ({ ringColor, ringWeight }) =>
      circle(RADIUS, (ringWeight * 8) / HAIRLINE) +
      circle(RADIUS - 1, (ringWeight * 8) / HAIRLINE, `stroke="${ringColor}"`) +
      circle(RADIUS - 5, ringWeight)
  },
  bands: {
    room: RADIUS - 23,
    draw: ({ ringColor, ringWeight }) => {
      const color = `stroke="${ringColor}"`;
      return (
        circle(RADIUS - 9, (ringWeight * 20) / HAIRLINE) +
        circle(RADIUS - 4.5, (ringWeight * 7.5) / HAIRLINE, color) +
        circle(RADIUS - 13.5, (ringWeight * 7.5) / HAIRLINE, color)
      );
    }
  },
  bars: { room: RADIUS - 15, draw: drawBars },
  ticks: { room: RADIUS - 17, draw: rose => circle(RADIUS, (rose.ringWeight * 3) / HAIRLINE) + drawTicks(rose) },
  dots: {
    room: RADIUS - 20,
    draw: ({ ringColor, ringWeight }) => {
      const dots = around(32, angle => `M${at(angle, RADIUS - 8)}h0`); // a line of no length is a dot
      const attrs = `stroke="${ringColor}" stroke-width="${(ringWeight * 6) / HAIRLINE}" stroke-linecap="round"`;
      return `${circle(RADIUS, (ringWeight * 3) / HAIRLINE)}${circle(RADIUS - 16, (ringWeight * 1.5) / HAIRLINE)}<path ${attrs} d="${dots}"/>`;
    }
  }
};

/** What covers the place where the points meet, for the size they leave to it */
const CENTERS: Record<CompassRose["center"], (rose: CompassRose, size: number) => string> = {
  none: () => "",
  disc: ({ light, dark, ringWeight }, size) => disc(size, light, ringWeight) + disc(size * 0.35, dark, ringWeight),
  circles: ({ light, ringColor, ringWeight }, size) =>
    disc(size, light, ringWeight) + disc(size * 0.72, ringColor, ringWeight) + disc(size * 0.35, light, ringWeight)
};

/** The side of a point, from its tip to the shoulder `spread` degrees away; a negative spread is the left side */
type Side = (angle: number, spread: number, tip: number, shoulder: number) => string;
type StarShape = Exclude<CompassRose["shape"], "ornate">;
const SIDES: Record<StarShape, Side> = {
  straight: (angle, spread, _tip, shoulder) => `L${at(angle + spread, shoulder)}`,
  curved: (angle, spread, _tip, shoulder) =>
    `Q${at(angle + spread * 0.35, shoulder * 1.05)} ${at(angle + spread, shoulder)}`,
  wavy: (angle, spread, tip, shoulder) => {
    const bends = `${at(angle + spread * 0.2 - 9, tip * 0.72)} ${at(angle + spread * 0.55 + 14, tip * 0.5)}`;
    return `C${bends} ${at(angle + spread, shoulder)}`;
  }
};

/** The ornate points stand on a circle; drawn to the south, where the light side is on the right */
const ORNATE = {
  half: "M39.4 95.2C33.7 104 30.8 110.5 28.9 117.2C15.2 113.4 13.5 127.2 23 131C13.7 145.8 7.8 173.9 0 212L0 103A103 103 0 0 0 39.4 95.2Z",
  small: "M-32 160.8A164 164 0 0 0 32 160.8C18.9 170.1 8.4 176.3 0 207C-8.4 176.3 -18.9 170.1 -32 160.8Z",
  width: 0.25 // the width it is drawn for
};

/** The right half of the fleur-de-lis, 100 high: a petal and a foot, then a leaf that curls out, its lower end and a band */
const FLEUR = {
  core: "M0-100C2-95 8-95 14-93C23-90 24-81 18-76C12-71 6-67 5.5-56L5-40H0ZM0-35H5C5-26 6-22 10-18C14-13 12-8 7-6C3-4 1-3 0 0Z",
  leaf: "M8-40C8-56 8-72 23-72C34-72 39-65 39-58C39-50 33-46 29-48C26-50 27-54 30-54C33-56 31-62 26-62C18-62 15-54 15-40ZM8-35C8-24 10-14 19-14C25-14 27-19 26-23C25-27 20-28 18-25C17-23 19-21 17-21C14-21 14-28 14-35ZM0-41H18V-34H0Z"
};

const NAMES = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const NAMED: Record<CompassRose["letters"], number> = { none: 0, north: 1, cardinal: 4, all: 8 }; // from the north on

/** Where the points end and the marks start */
type Sizes = { tip: number; smallTip: number; edge: number };

/** Draws compass roses; what they look like is up to the CompassRoses model */
class CompassRenderer {
  /** The rose of the map, as far from the frame as from the edges of a map without one */
  draw(layer: Layer): void {
    layer.getChild("compassRose").innerHTML = this.getRose(CompassRoses.current);
    this.place(layer, document, viewport.getFramedSize(options.map.graph));
  }

  /** Put the rose at its place on the map, or on its copy in an export, for a map of the given size */
  place(layer: Layer, root: ParentNode, map: { width: number; height: number }): void {
    const { x, y, size, rotation } = CompassRoses.getPlace(map);
    layer
      .find(root, "compassRose")
      ?.setAttribute("transform", `translate(${rn(x, 2)} ${rn(y, 2)}) rotate(${rotation}) scale(${size})`);
  }

  /** A rose over the color of the sea; all are of one size, but for a tall one that has to be smaller to fit in */
  getPicture(rose: CompassRose): string {
    const lineWidth = 3; // the browser skips some of the thin lines in a small picture
    return `<svg viewBox="${this.getBox(rose, 310)}" fill="none" style="background: #a9c6cf">${this.getRose(rose, lineWidth)}</svg>`;
  }

  /** The points and the ring alone, for where there is no room for more */
  getIcon(rose: CompassRose): string {
    const plain: CompassRose = { ...rose, lines: "none", fleur: 0, letters: "none" };
    return `<svg viewBox="${this.getBox(plain)}" fill="none">${this.getRose(plain)}</svg>`;
  }

  private getRose(rose: CompassRose, lineWidth = HAIRLINE): string {
    const sizes = this.getSizes(rose);
    const lines = this.drawLines(rose, (lineWidth * rose.lineWeight) / HAIRLINE);
    const points = rose.shape === "ornate" ? this.drawOrnate(rose, sizes) : this.drawStar(rose, rose.shape, sizes);
    const marks = this.drawFleur(rose, sizes) + this.drawLetters(rose, sizes); // the outermost
    return `<g stroke="${rose.stroke}" stroke-width="${rose.pointWeight}">${lines}${points}${marks}</g>`;
  }

  /** A square viewBox with the rose in its center, at least `least` units to each side */
  private getBox(rose: CompassRose, least = 0): string {
    const reach = Math.max(this.getSizes(rose).edge + rose.fleur * RADIUS + 18, least);
    return `${-reach} ${-reach} ${2 * reach} ${2 * reach}`;
  }

  /** Where the points end: before the ring or out of it, never inside. The marks start from the edge */
  private getSizes({ shape, ring, overhang, smallPoints }: CompassRose): Sizes {
    const { room } = RINGS[ring];
    const isTouching = shape === "ornate" && room > RADIUS - 10; // its sharp tips may touch a thin ring
    const tip = overhang && ring !== "none" ? RADIUS * (1 + overhang) : isTouching ? RADIUS : room;
    const smallTip = tip * smallPoints;
    const isInRing = smallTip > room && smallTip < RADIUS + 3;
    return { tip, smallTip: isInRing ? room : smallTip, edge: Math.max(tip, RADIUS + 4) + 6 };
  }

  private drawLines({ lines }: CompassRose, width: number): string {
    if (lines === "none") return "";
    const line = (angle: number) => `M0 0L${at(angle, LINE_REACH)}`;
    const attrs = `stroke-opacity="0.85" stroke-width="${width}"`;
    if (lines === "solid") return `<path ${attrs} d="${around(32, line)}"/>`;
    // a path for each: the browser skips the dots out of view only when a path is a single line
    const dotted = around(8, angle => `<path d="${line(angle)}"/>`, 22.5);
    return `<g ${attrs}><path d="${around(8, line)}"/><g stroke-width="${Math.max(width, 2)}" stroke-dasharray="2 6">${dotted}</g></g>`;
  }

  /** Points of two sides that meet in the center, the smaller ones under the bigger */
  private drawStar(rose: CompassRose, shape: StarShape, { tip, smallTip }: Sizes): string {
    const { points, light, dark, accent, hatching } = rose;
    const shoulder = RADIUS * rose.width;
    const other = shape === "wavy" ? "straight" : shape; // only one tier waves

    const draw = (count: number, tip: number, shape: StarShape, color: string, start = 180 / count): string => {
      const side = (angle: number, sign: number, share = 1) =>
        `M${at(angle, tip)}${SIDES[shape](angle, (sign * 180) / count, tip, shoulder * share)}`;
      const spine = (angle: number) =>
        shape === "wavy" ? `C${at(angle + 14, tip * 0.3)} ${at(angle - 9, tip * 0.6)} ${at(angle, tip)}` : "";
      const half = (sign: number, fill: string) =>
        `<path fill="${fill}" d="${around(count, angle => `${side(angle, sign)}L0 0${spine(angle)}Z`, start)}"/>`;
      const lines = HATCHES.map(share => around(count, angle => side(angle, 1, share), start)).join("");
      return half(-1, light) + half(1, color) + (hatching ? hatch(`<path d="${lines}"/>`) : "");
    };

    return [
      RINGS[rose.ring].draw(rose),
      points === 32 ? draw(16, smallTip * 0.78, other, accent) : "",
      points === 32 ? draw(8, smallTip, shape, accent) : points === 16 ? draw(8, smallTip * 0.78, other, accent) : "",
      points === 16
        ? draw(4, smallTip, shape, accent)
        : points > 4 && points !== 32
          ? draw(4, smallTip, shape, accent)
          : "",
      draw(points >= 32 ? 8 : 4, tip, points > 4 ? other : shape, dark, 0),
      CENTERS[rose.center](rose, shoulder * 0.62)
    ].join("");
  }

  /** A crown of points round a wide open center */
  private drawOrnate(rose: CompassRose, { tip }: Sizes): string {
    const { points, light, dark, accent, stroke, ringColor, center, ring, hatching } = rose;
    const width = Math.min(rose.width / ORNATE.width, 1);
    const film = 'fill="#ffffff" fill-opacity="0.1"';
    const draw = (path: string, count: number, fill: string, share = 1, start = 0) => {
      const scale = rn(width * share, 3);
      const turn = (angle: number) => `<path d="${path}" transform="rotate(${angle}) scale(${scale} 1)"/>`;
      return `<g fill="${fill}">${around(count, turn, start)}</g>`;
    };

    const main = Math.min(points, 8);
    return [
      center === "none" ? "" : circle(9, (rose.ringWeight * 8) / HAIRLINE, `fill="${stroke}" stroke="${dark}"`),
      center === "circles"
        ? circle(75, (rose.ringWeight * 8) / HAIRLINE, `stroke="${ringColor}" ${film}`) +
          circle(71, rose.ringWeight) +
          circle(79, rose.ringWeight)
        : "",
      ring === "none" ? "" : circle(RADIUS - 1, rose.ringWeight, film),
      RINGS[ring].draw(rose),
      `<g transform="scale(${rn(tip / RADIUS, 3)})">`,
      circle(94) + circle(152) + circle(164),
      draw(ORNATE.half, main, light),
      draw(ORNATE.half, main, dark, -1),
      hatching ? hatch(HATCHES.map(share => draw(ORNATE.half, main, "none", -share)).join("")) : "",
      points >= 16 ? draw(ORNATE.small, points === 32 ? 16 : 8, accent, 1, points === 32 ? 11.25 : 22.5) : "",
      "</g>"
    ].join("");
  }

  private drawFleur({ fleur, light, hatching, pointWeight }: CompassRose, { edge }: Sizes): string {
    if (!fleur) return "";
    const size = (fleur * RADIUS) / 100;
    const draw = (path: string, share: number) => `<path d="${path}" transform="scale(${share} 1)"/>`;
    const halves = draw(FLEUR.core + FLEUR.leaf, 1) + draw(FLEUR.core + FLEUR.leaf, -1);
    const lines = [0.25, 0.5, 0.75].map(share => draw(FLEUR.core, share)).join("");
    const transform = `translate(0 ${rn(-edge, 2)}) scale(${rn(size, 3)})`;
    return `<g fill="${light}" stroke-width="${rn(pointWeight / size, 2)}" transform="${transform}">${halves}${hatching ? hatch(lines, size) : ""}</g>`;
  }

  private drawLetters(rose: CompassRose, { smallTip, edge }: Sizes): string {
    const letters = around(NAMED[rose.letters], angle => {
      const name = NAMES[angle / 45];
      if (name === "N" && rose.fleur) return ""; // the fleur-de-lis takes its place
      const [size, distance] = name.length === 1 ? [38, edge + 21] : [24, Math.max(smallTip, RADIUS) + 23];
      return `<text transform="translate(${at(angle, distance)})" font-size="${size}">${name}</text>`;
    });
    const font = `font-family="${rose["font-family"]}" text-anchor="middle" dominant-baseline="central"`;
    return letters && `<g fill="${rose.stroke}" stroke="none" ${font}>${letters}</g>`;
  }
}

export const CompassView = new CompassRenderer();

function drawBars({ points, light, ringColor, ringWeight }: CompassRose): string {
  const count = points === 32 ? 64 : points === 16 ? 32 : 16; // of each color
  const half = 90 / count;
  const [outer, inner] = [RADIUS, RADIUS - 11];
  const draw = (fill: string, start: number) => {
    const bars = around(
      count,
      angle => {
        const [from, to] = [angle - half, angle + half];
        const sides = `A${outer} ${outer} 0 0 1 ${at(to, outer)}L${at(to, inner)}A${inner} ${inner} 0 0 0 ${at(from, inner)}`;
        return `M${at(from, outer)}${sides}Z`;
      },
      start
    );
    return `<path fill="${fill}" d="${bars}"/>`;
  };
  const edges = circle(outer, (ringWeight * 2) / HAIRLINE) + circle(inner, (ringWeight * 2) / HAIRLINE); // for the bars that are of the sea's color
  return draw(light, 2 * half) + draw(ringColor, 0) + edges;
}

function drawTicks({ ringWeight }: CompassRose): string {
  const getLength = (angle: number) => (angle % 45 === 0 ? 14 : angle % 15 === 0 ? 9 : 5);
  const ticks = around(72, angle => `M${at(angle, RADIUS)}L${at(angle, RADIUS - getLength(angle))}`);
  return `<path stroke-width="${(ringWeight * 2) / HAIRLINE}" d="${ticks}"/>`;
}

/** Thin lines over a side that is already drawn, in a drawing of the given scale */
const hatch = (lines: string, scale = 1) =>
  `<g fill="none" stroke-width="${rn(0.8 / scale, 2)}" stroke-opacity="0.6">${lines}</g>`;
const circle = (radius: number, width = HAIRLINE, attrs = "") =>
  `<circle r="${rn(radius, 2)}" stroke-width="${width}" ${attrs}/>`;
const disc = (radius: number, fill: string, width = HAIRLINE) => circle(radius, width, `fill="${fill}"`);

/** What is drawn at each of `count` even turns, clockwise from the north or from `start` */
const around = (count: number, draw: (angle: number) => string, start = 0) =>
  range(count)
    .map(index => draw(start + (index * 360) / count))
    .join("");

/** The point at an angle clockwise from the north */
const at = (angle: number, radius: number) =>
  pointRadial((angle * Math.PI) / 180, radius)
    .map(value => rn(value, 2))
    .join(" ");
