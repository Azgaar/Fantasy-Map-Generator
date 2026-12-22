// Short forms for writing a frame: each gives a part of its style, `frame` puts them together
import type { StylesData } from "@/types/styles";

type DeepPartial<T> = T extends object ? { [K in keyof T]?: DeepPartial<T[K]> } : T;
type Groups = StylesData["frame"]["groups"];
type PatternOptions = Groups["trim"]["options"];
type TitleOptions = Groups["title"]["options"];
type Colors = { fill?: string; line?: string; weight?: number; accent?: string; ground?: string };

/** Changes to the default style's frame */
export type FramePreset = DeepPartial<StylesData["frame"]>;
export type FrameOptions = NonNullable<FramePreset["options"]>;

const PARTS = ["outer", "trim", "band", "inner", "scale", "corners", "title"] as const;

/** Only the parts that are named are on */
export function frame(
  options: FrameOptions,
  groups: DeepPartial<Groups>,
  attrs: FramePreset["attrs"] = {}
): FramePreset {
  const parts = PARTS.map(part => {
    const style = groups[part];
    return [part, { ...style, options: { show: Boolean(style), ...style?.options } }];
  });
  return { attrs, options, groups: Object.fromEntries(parts) };
}

/** A sheet of paper, seen in the frame and around it */
export const sheet = (margin: number, paper: string): FrameOptions => ({ margin, paper, mat: paper });

export const line = <Type extends string>(type: Type, width: number, stroke: string, dashes: string | null = null) => ({
  attrs: { stroke, "stroke-dasharray": dashes },
  options: { type, width }
});

export const pattern = (
  motif: PatternOptions["motif"],
  width: number,
  length: number,
  { accent, ground, ...paint }: Colors,
  options: Partial<PatternOptions> = {}
) => ({
  attrs: getPaint(paint),
  options: { motif, width, length, ...(accent && { accent }), ...getBackground(ground), ...options }
});

export const ornament = (
  id: Groups["corners"]["options"]["ornament"],
  size: number,
  { ground, ...paint }: Omit<Colors, "accent">,
  plate: Groups["corners"]["options"]["plate"] = "none"
) => ({
  attrs: getPaint(paint),
  options: { ornament: id, size, plate, ...getBackground(ground) }
});

export const title = (
  shape: TitleOptions["shape"],
  [background, lineColor, line, lineWidth]: [string, string, TitleOptions["line"], number],
  [family, size, spacing = null]: [string, number, (number | null)?],
  options: Partial<TitleOptions> = {},
  color = lineColor
) => ({
  options: { shape, background, lineColor, line, lineWidth, ...options },
  attrs: { "font-family": family, "font-size": `${size}px`, "letter-spacing": spacing, fill: color }
});

const getPaint = ({ fill, line, weight = 1 }: Omit<Colors, "accent" | "ground">) => ({
  fill: fill ?? null,
  stroke: line ?? null,
  "stroke-width": line ? weight : 0
});

const getBackground = (ground?: string) => (ground ? { ground, groundOpacity: 1 } : { groundOpacity: 0 });
