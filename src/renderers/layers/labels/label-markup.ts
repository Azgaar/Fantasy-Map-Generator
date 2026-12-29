import { curveNatural, line } from "d3";
import type { LabelGroup } from "@/model/annotations/labels-generator";
import type { LabelData } from "@/renderers/layers/labels/labels";
import type { Point } from "@/types/global";
import { getSegmentId } from "@/utils/common-utils";
import { rn } from "@/utils/number-utils";
import { cutCurve, parseCurves } from "@/utils/path-utils";
import { escapeHtml, toAttributes } from "@/utils/string-utils";
import { estimateLabelLength } from "./label-arc";
import { getGroupStyle } from "./label-groups";
import { snapAngles } from "./snap-angles";

const lineGen = line<[number, number]>().curve(curveNatural);
const FIT_MARGIN = 1.7; // the length estimate is typeface-blind: a wide face runs up to half over it
const CURVE_STEPS = 16; // straight pieces a curve is cut into to find the point set on it

/** A label group as svg, with the labels it shows */
export function getGroupMarkup(group: LabelGroup, labels: LabelData[]): string {
  const { attrs } = getGroupStyle(group);
  const isOutlined = attrs.stroke !== "none" && Number(attrs["stroke-width"]) > 0;
  const markup = labels.map(label => getLabelMarkup(label) + (isOutlined ? getOverlay(label) : ""));
  return `<g data-group="${escapeHtml(group.name)}"${toAttributes(attrs)}>${markup.join("")}</g>`;
}

/** A label as svg: its text and, for one that is bent, the way it runs */
export function getLabelMarkup(label: LabelData): string {
  const { id, text, anchor, startOffset = 50, dx = 0, dy = 0 } = label;
  const names = getNames(label);
  const move = dx || dy ? `translate(${dx}, ${dy})` : null;
  const font = { "font-size": `${label.fontSize ?? 100}%`, "letter-spacing": label.letterSpacing };

  if (label.pathPoints?.length) {
    const path = { id: `textPath_${id}`, d: `M${getTextRuns(label).join("L")}` };
    const run = { href: `#${path.id}`, startOffset: `${startOffset}%`, "text-anchor": "middle", ...font };
    return `<defs${toAttributes(names)}><path${toAttributes(path)}/></defs><text${toAttributes({ id, ...names, "data-label-shape": "path", transform: move })}><textPath${toAttributes(run)}>${getLines(text, 0)}</textPath></text>`;
  }

  const [x, y] = anchor;
  return `<text${toAttributes({ id, ...names, "data-label-shape": "point", transform: move, x, y, ...font })}>${getLines(text, x)}</text>`;
}

const getNames = ({ type, entityId }: LabelData) => ({ "data-label-type": type, "data-id": entityId });

/** Bent text is drawn letter by letter, so an outline covers the letter before it: the letters go over the outlines once more */
function getOverlay(label: LabelData): string {
  if (!label.pathPoints?.length) return "";
  const look = { stroke: "none", style: "text-shadow: none", "pointer-events": "none" };
  return `<use${toAttributes({ href: `#${label.id}`, ...getNames(label), ...look })}/>`;
}

function getLines(text: string, x: number): string {
  const lines = text.split("|");
  if (lines.length === 1) return escapeHtml(text);
  const getShift = (i: number) => (i ? 1 : (lines.length - 1) / -2);
  return lines.map((line, i) => `<tspan x="${x}" dy="${getShift(i)}em">${escapeHtml(line)}</tspan>`).join("");
}

/** The straight runs a label's text is drawn along */
export function getTextRuns(label: LabelData): Point[] {
  return snapAngles(getLabelPath(label), estimateLabelLength(label) / label.text.length);
}

type PathSource = Pick<LabelData, "pathPoints"> & Partial<Pick<LabelData, "text" | "type" | "group">>;

/** The path a label's text runs along: its points, with straight tails when the text needs more room */
export function getLabelPath(label: PathSource): string {
  const points = label.pathPoints || [];
  const d = lineGen(points) || "";
  if (points.length < 2 || !label.text || !label.type || !label.group) return d;

  const length = points.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - points[i][0], y - points[i][1]), 0);
  const shortfall = estimateLabelLength(label as LabelData) * FIT_MARGIN - length;
  return shortfall > 0 ? extendEnds(d, shortfall / 2) : d;
}

/** Where a point set on the label's path goes among its points: one on a tail extends the path */
export function getNewPointIndex(label: PathSource, point: Point): number {
  const curves = parseCurves(getLabelPath(label));
  const vertices = [curves[0][0], ...curves.flatMap(curve => cutCurve(curve, CURVE_STEPS))];
  const index = Math.floor((getSegmentId(vertices, point, 0.1) - 1) / CURVE_STEPS);
  const hasTails = curves.length > label.pathPoints!.length;
  return hasTails ? index : index + 1;
}

// text past the end of its path is not drawn, and the text is centered: equal tails keep it in place
function extendEnds(d: string, extension: number): string {
  const n = (d.match(/-?\d*\.?\d+(?:e-?\d+)?/g) || []).map(Number);
  const tail = (fromX: number, fromY: number, x: number, y: number, fallback: number): string => {
    const length = Math.hypot(x - fromX, y - fromY);
    const [dx, dy] = length ? [(x - fromX) / length, (y - fromY) / length] : [fallback, 0]; // no direction: level
    return `${rn(x + dx * extension, 2)},${rn(y + dy * extension, 2)}`;
  };
  const start = tail(n[2], n[3], n[0], n[1], -1);
  const end = tail(n.at(-4)!, n.at(-3)!, n.at(-2)!, n.at(-1)!, 1);
  return `M${start}L${d.slice(1)}L${end}`;
}
