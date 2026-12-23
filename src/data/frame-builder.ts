// Short forms for writing a frame: each gives a part of its style, `frame` puts them together
import type { FrameStyle } from "@/types/styles";

type Groups = FrameStyle["groups"];
type Parts = { [Part in keyof Groups]?: { [Bag in keyof Groups[Part]]: Partial<Groups[Part][Bag]> } };
type FrameOptions = Partial<FrameStyle["options"]>;
type PatternOptions = Groups["trim"]["options"];
type TitleOptions = Groups["title"]["options"];
type Colors = { fill?: string; line?: string; weight?: number; accent?: string; ground?: string };

const INK = "#1a1a1a";
const [PAPER, ACCENT] = ["#ffffff", "#a83a26"];

const OPTIONS = { scale: 1, spacing: 3, corners: "square", cornerSize: 40, paperOpacity: 1, matOpacity: 1 } as const;
/** What a part looks like once the user turns it on in a frame that has none */
const PARTS = {
  outer: line("single", 1.5, INK),
  trim: pattern("beads", 6, 1, { fill: PAPER, line: INK, weight: 0.8 }, { sides: "both" }),
  band: pattern("bars", 6, 2.5, { fill: INK, line: INK, ground: PAPER }),
  inner: line("single", 1, INK),
  scale: pattern("bars", 4, 2.5, { fill: INK, line: INK, ground: PAPER }),
  corners: ornament("weave", 2, { fill: PAPER, line: INK, ground: PAPER }, "square"),
  title: title("square", [PAPER, INK, "single", 1.5], ["IM Fell English", 22])
};

/** A whole frame, nothing of it comes from the style it is put on. Only the parts that are named are on */
export function frame(options: FrameOptions, parts: Parts, attrs: Partial<FrameStyle["attrs"]> = {}): FrameStyle {
  const groups = Object.entries(PARTS).map(([name, base]) => {
    const part = parts[name as keyof Groups];
    const show = Boolean(part);
    return [name, { attrs: { ...base.attrs, ...part?.attrs }, options: { ...base.options, show, ...part?.options } }];
  });
  return {
    attrs: { opacity: 1, filter: null, ...attrs },
    options: { ...OPTIONS, margin: 0, paper: PAPER, mat: PAPER, ...options },
    groups: Object.fromEntries(groups)
  };
}

/** A sheet of paper, seen in the frame and around it */
export const sheet = (margin: number, paper: string): FrameOptions => ({ margin, paper, mat: paper });

export function line<Type extends string>(type: Type, width: number, stroke: string, dashes: string | null = null) {
  return { attrs: { stroke, "stroke-dasharray": dashes }, options: { type, width } };
}

export function pattern(
  motif: PatternOptions["motif"],
  width: number,
  length: number,
  { accent = ACCENT, ground, ...paint }: Colors,
  options: Partial<PatternOptions> = {}
) {
  return {
    attrs: getPaint(paint),
    options: { motif, width, length, gap: 0, shading: 0, accent, ...getBackground(ground), ...options }
  };
}

export function ornament(
  id: Groups["corners"]["options"]["ornament"],
  size: number,
  { ground, ...paint }: Omit<Colors, "accent">,
  plate: Groups["corners"]["options"]["plate"] = "none"
) {
  return { attrs: getPaint(paint), options: { ornament: id, size, plate, ...getBackground(ground) } };
}

export function title(
  shape: TitleOptions["shape"],
  [background, lineColor, line, lineWidth]: [string, string, TitleOptions["line"], number],
  [family, size, spacing = null]: [string, number, (number | null)?],
  options: Partial<TitleOptions> = {},
  color = lineColor
) {
  const place = { text: "", case: "none", position: "bottom-center", shift: 0 } as const;
  return {
    options: { ...place, shape, padding: 6, background, backgroundOpacity: 1, line, lineWidth, lineColor, ...options },
    attrs: { "font-family": family, "font-size": `${size}px`, "letter-spacing": spacing, fill: color }
  };
}

function getPaint({ fill, line, weight = 1 }: Omit<Colors, "accent" | "ground">) {
  return { fill: fill ?? null, stroke: line ?? null, "stroke-width": line ? weight : 0 };
}

function getBackground(ground?: string) {
  return { ground: ground ?? PAPER, groundOpacity: ground ? 1 : 0 };
}
