// Ready-made and random looks of the map frame
import { lab } from "d3";
import { frame, line, ornament, pattern, sheet, title } from "@/data/frame-builder";
import type { FRAME_CORNER_STYLES, FRAME_LINES, FRAME_MOTIF_LABELS, FRAME_TITLE_SHAPES } from "@/data/style-choices";
import { FRAME_MOTIFS } from "@/renderers/layers/frame/frame-motifs";
import type { FrameStyle } from "@/types/styles";
import { P, ra, rw } from "@/utils/probability-utils";

type Line = [type: keyof typeof FRAME_LINES, width: number];
type Motif = keyof typeof FRAME_MOTIF_LABELS;
type Corners = keyof typeof FRAME_CORNER_STYLES;
type TitleShape = keyof typeof FRAME_TITLE_SHAPES;
type Font = [family: string, size: number];
type Palette = { paper: string; ink: string; main: string; accent: string };

const LIGHT_PALETTES: Palette[] = [
  { paper: "#ffffff", ink: "#1a1a1a", main: "#1a1a1a", accent: "#a83a26" },
  { paper: "#f6eedb", ink: "#4a3220", main: "#8a3f1c", accent: "#c08a3a" },
  { paper: "#f3ead6", ink: "#231b15", main: "#5a4630", accent: "#a83a26" },
  { paper: "#f7f0e4", ink: "#4a1414", main: "#7a1f1f", accent: "#c9a44a" },
  { paper: "#fbf6e6", ink: "#33471c", main: "#4c6b3c", accent: "#c9a227" },
  { paper: "#f4efe2", ink: "#17395c", main: "#2f6f9f", accent: "#d8a45a" },
  { paper: "#f2f5f3", ink: "#1d3f43", main: "#3c7377", accent: "#c98f4a" },
  { paper: "#fff8f4", ink: "#5e2233", main: "#a8506b", accent: "#e9b63a" }
];
const DARK_PALETTES: Palette[] = [
  { paper: "#17321f", ink: "#c9a44a", main: "#e0bb58", accent: "#f0dfae" },
  { paper: "#111a38", ink: "#d8c98a", main: "#d8c98a", accent: "#f3eccf" },
  { paper: "#1c1713", ink: "#d9b36a", main: "#c98f4a", accent: "#f3dcb8" },
  { paper: "#0b1020", ink: "#7f96f0", main: "#a9b8f5", accent: "#e6ebff" },
  { paper: "#2b2a29", ink: "#b9b2a3", main: "#d6cfbf", accent: "#c98f4a" }
];

/** Bands of one spirit, and the fonts that go with them */
const BANDS: { motifs: Motif[]; fonts: Font[] }[] = [
  {
    motifs: ["knots", "weave", "braid", "knotPanels", "runes"],
    fonts: [
      ["Uncial Antiqua", 20],
      ["Metamorphous", 19]
    ]
  },
  {
    motifs: ["key", "scroll", "laurel", "beads"],
    fonts: [
      ["Cinzel", 20],
      ["Forum", 22]
    ]
  },
  {
    motifs: ["flowers", "flowersStars", "squaresFlowers", "laurel"],
    fonts: [
      ["Great Vibes", 30],
      ["Almendra SC", 22]
    ]
  },
  {
    motifs: ["stars", "moons", "phases", "snowflakes", "crosses"],
    fonts: [
      ["Metamorphous", 19],
      ["Forum", 22]
    ]
  },
  {
    motifs: ["diamonds", "trianglesCircles", "framedDiamonds", "squaresDiamonds", "spindles", "chevrons"],
    fonts: [
      ["Almendra SC", 22],
      ["IM Fell English", 22]
    ]
  },
  {
    motifs: ["patches", "crosshatch", "rope", "circles"],
    fonts: [
      ["IM Fell English", 22],
      ["Cinzel", 20]
    ]
  }
];
const DENSE: Motif[] = ["knots", "weave", "knotPanels", "rope", "circles"]; // blots unless light on a dark ground
const SCALES: { motif: Motif; widths: number[]; lengths: number[] }[] = [
  { motif: "bars", widths: [4, 5, 6], lengths: [3, 5, 7] },
  { motif: "coloredBars", widths: [5, 6, 7], lengths: [3, 5] },
  { motif: "checks", widths: [7, 8], lengths: [2, 3] },
  { motif: "ticks", widths: [8], lengths: [2] }
];
const FONTS: Font[] = [
  ["IM Fell English", 22],
  ["Almendra SC", 22],
  ["Cinzel", 20],
  ["Forum", 22]
];

/** Lines that make a frame alone, the outer and the inner ones */
const LINES: { outer: Line; inner?: Line; spacing: number }[] = [
  { outer: ["single", 2], spacing: 0 },
  { outer: ["thickThin", 6], spacing: 0 },
  { outer: ["thinThickThin", 8], spacing: 0 },
  { outer: ["single", 2.5], inner: ["single", 1], spacing: 4 },
  { outer: ["double", 5], inner: ["double", 5], spacing: 7 }
];

/** The box of a title repeats the corners of its frame */
const TITLE_SHAPES: Record<Corners, TitleShape[]> = {
  square: ["square", "lines", "ribbon", "banner", "trapezoid", "plaque"],
  round: ["round", "oval"],
  chamfered: ["chamfered", "hexagon"],
  notched: ["notched"],
  scalloped: ["scalloped", "bracket"],
  crossed: ["notched"]
};

/** A copy of the preset to put on the map: the words of the title are the map's own */
export function getFrameStyle(preset: FrameStyle): FrameStyle {
  const style = structuredClone(preset);
  style.groups.title.options.text = styles.frame.groups.title.options.text;
  return style;
}

/** One of a few kinds of frames in one set of colors, always other than the frame on the map */
export function getRandomFrame(): FrameStyle {
  const palette = ra(getPalettes().filter(({ paper }) => paper !== styles.frame.options.paper));
  const kind = rw({ band: 6, scale: 3, lines: 4, torn: 1 });
  if (kind === "band") return getBandFrame(palette);
  if (kind === "scale") return getScaleFrame(palette);
  if (kind === "lines") return getLinesFrame(palette);
  return getTornFrame(palette);
}

/** A dark map takes a dark frame, a light one a light frame, and what is between takes both */
function getPalettes(): Palette[] {
  const sea = getLightness(styles.ocean.groups.base.attrs.fill);
  if (sea < 25) return DARK_PALETTES;
  return sea > 70 ? LIGHT_PALETTES : [...LIGHT_PALETTES, ...DARK_PALETTES];
}

/** A pattern between two lines */
function getBandFrame(palette: Palette): FrameStyle {
  const { paper, ink, main, accent } = palette;
  const { motifs, fonts } = ra(BANDS);
  const motif = ra(motifs.filter(id => id !== styles.frame.groups.band.options.motif));
  const isDark = DARK_PALETTES.includes(palette);
  const isFilled = !isDark && (DENSE.includes(motif) || P(0.5)); // the ground is in color and the figures are of paper
  const figure = isFilled ? paper : main;

  // figures drawn with lines alone are in the color a filled one would have
  const isDrawn = motif === "runes" || FRAME_MOTIFS[motif].cells.every(cell => cell.line && !cell.shape && !cell.fill);
  const stroke = isDark && DENSE.includes(motif) ? paper : ink;
  const colors = {
    fill: figure,
    line: isDrawn ? figure : stroke,
    weight: 0.8,
    accent,
    ground: isFilled ? main : paper
  };

  // a figure that keeps its shape goes round any corner
  const canTurn = motif !== "runes" && FRAME_MOTIFS[motif].isRigid;
  const corners = P(0.6) ? "square" : canTurn ? ra(["round", "chamfered", "notched", "scalloped"] as const) : "notched";
  const edge = line("single", ra([1, 1.5, 2]), ink);
  return frame(
    { ...sheet(ra([4, 8, 12]), paper), spacing: 2, corners, cornerSize: ra([24, 32]) },
    {
      outer: edge,
      band: pattern(motif, ra(DENSE.includes(motif) ? [15, 17] : [12, 14, 16]), 1, colors),
      inner: edge,
      ...getTitle(palette, ra(TITLE_SHAPES[corners]), ra(fonts), isFilled)
    }
  );
}

/** A narrow scale, as on old maps */
function getScaleFrame(palette: Palette): FrameStyle {
  const { paper, ink, accent } = palette;
  const { motif, widths, lengths } = ra(SCALES);
  const corners = P(0.6) ? "square" : ra(["round", "chamfered"] as const); // bars break in a notch
  const edge = line("single", 1, ink);
  const colors = { fill: ink, line: ink, weight: 0.8, accent, ground: paper };
  return frame(
    { ...sheet(ra([4, 8, 12]), paper), spacing: 2, corners, cornerSize: ra([24, 32]) },
    {
      outer: edge,
      band: pattern(motif, ra(widths), ra(lengths), colors),
      inner: edge,
      ...getTitle(palette, ra(TITLE_SHAPES[corners]), ra(FONTS))
    }
  );
}

/** Lines with a shaped or an adorned corner; they may lie right on the map */
function getLinesFrame(palette: Palette): FrameStyle {
  const { paper, ink, accent } = palette;
  const { outer, inner, spacing } = ra(LINES);
  const corners =
    inner?.[0] === "double" ? "crossed" : ra(["square", "round", "chamfered", "notched", "scalloped"] as const);
  const adorned = corners === "square" && P(0.6);
  const contrast = Math.abs(getLightness(ink) - getLightness(styles.ocean.groups.base.attrs.fill));
  const isOnMap = corners !== "crossed" && contrast > 28 && P(0.6);
  return frame(
    {
      ...sheet(isOnMap ? 16 : ra([6, 10, 14]), paper),
      ...(isOnMap && { paperOpacity: 0, matOpacity: 0 }),
      spacing,
      corners,
      cornerSize: ra([20, 28, 36])
    },
    {
      outer: line(...outer, ink),
      ...(inner && { inner: line(...inner, ink) }),
      ...(adorned && { corners: getOrnament(paper, ink, accent) }),
      ...getTitle(
        palette,
        ra(TITLE_SHAPES[corners]),
        ra(FONTS),
        false,
        outer[0] === "single" ? undefined : ["double", 4]
      )
    }
  );
}

function getTornFrame(palette: Palette): FrameStyle {
  const { paper, ink } = palette;
  return frame(
    { ...sheet(6, paper), paperOpacity: 0 },
    { outer: line("torn", ra([12, 16, 20]), ink), ...getTitle(palette, ra(["scroll", "banner"]), ra(FONTS)) }
  );
}

function getOrnament(paper: string, ink: string, accent: string) {
  if (P(0.4)) return ornament("flourish", 9, { line: ink, weight: 2 });
  return ornament(ra(["weave", "star", "diamond"]), 2.2, { fill: accent, line: ink, ground: paper }, "square");
}

function getTitle(
  { paper, ink, main }: Palette,
  shape: TitleShape,
  font: Font,
  isFilled = P(0.3),
  [type, width]: Line = ["single", 1.5]
) {
  if (P(0.2)) return {};
  const [background, color] = isFilled ? [main, paper] : [paper, ink];
  const position = P(0.75) ? "bottom-center" : "top-center";
  return { title: title(shape, [background, color, type, width], font, { padding: 5, position }) };
}

const getLightness = (color: string | null) => lab(color ?? "#ffffff").l;
