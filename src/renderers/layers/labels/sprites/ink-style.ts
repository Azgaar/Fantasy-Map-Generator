// What the css of a label group says of its letters
import { viewport } from "@/renderers/viewport/viewport";
import type { Point } from "@/types/global";
import { rn } from "@/utils/number-utils";

export interface Paint {
  color: string;
  opacity: number; // 0 for none
}

/** px on screen */
interface Shadow {
  color: string;
  x: number;
  y: number;
  blur: number;
}

export interface InkStyle {
  font: [style: string, weight: string, family: string];
  caps: CanvasFontVariantCaps;
  css: string | null; // of the group: the text transform is in it
  isUnderlined: boolean;
  size: number; // of the layer's font size
  spacing: number; // map units
  shift: Point; // em
  fill: Paint;
  outline: Paint & { width: number; dash: number[]; join: CanvasLineJoin; cap: CanvasLineCap }; // map units
  shadows: Shadow[]; // the lowest first
  opacity: number;
  ratio: number; // of the px of the screen to css ones
}

export function readInkStyle(group: SVGGElement): InkStyle {
  const style = getComputedStyle(group);
  const { e, f } = new DOMMatrix(style.transform);
  const em = Number.parseFloat(style.fontSize);
  const width = Number.parseFloat(style.strokeWidth) || 0;

  return {
    font: [style.fontStyle, style.fontWeight, style.fontFamily],
    caps: style.fontVariantCaps as CanvasFontVariantCaps,
    css: group.getAttribute("style"),
    isUnderlined: style.textDecorationLine === "underline",
    size: Number.parseFloat(group.getAttribute("font-size") ?? "100") / 100,
    spacing: Number.parseFloat(style.letterSpacing) || 0,
    shift: [rn(e / em, 3), rn(f / em, 3)], // px change with the zoom
    fill: { color: style.fill, opacity: style.fill === "none" ? 0 : Number(style.fillOpacity) },
    outline: {
      color: style.stroke,
      opacity: style.stroke === "none" || !width ? 0 : Number(style.strokeOpacity),
      width,
      dash: Array.from(style.strokeDasharray.matchAll(/[\d.]+/g), Number),
      join: style.strokeLinejoin as CanvasLineJoin,
      cap: style.strokeLinecap as CanvasLineCap
    },
    shadows: readShadows(style.textShadow),
    opacity: Number(style.opacity),
    ratio: viewport.ratio
  };
}

/** As computed, the color goes first and the topmost shadow does */
function readShadows(value: string): Shadow[] {
  const shadows = value.matchAll(/(\w+\([^)]*\)) (\S+)px (\S+)px (\S+)px/g);
  return Array.from(shadows, ([, color, x, y, blur]) => ({ color, x: +x, y: +y, blur: +blur })).reverse();
}
