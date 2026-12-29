// The frame of the map: its ready-made and random looks, and the title it keeps
import { frame, line, ornament, pattern, sheet, title } from "@/data/frame-builder";
import { FRAME_PRESETS } from "@/data/frame-presets";
import type { FRAME_CORNER_STYLES, FRAME_LINES, FRAME_MOTIF_LABELS, FRAME_TITLE_SHAPES } from "@/data/style-choices";
import type { FrameStyle, StylesData } from "@/types/styles";
import { deepMerge } from "@/utils/object-utils";
import { P, ra, rw } from "@/utils/probability-utils";
import { FrameMotifs } from "./frame-motifs";
import { type Palette, Palettes } from "./palettes";
import { stylesSchema } from "./styles/styles-schema";

type Line = [type: keyof typeof FRAME_LINES, width: number];
type Motif = keyof typeof FRAME_MOTIF_LABELS;
type Corners = keyof typeof FRAME_CORNER_STYLES;
type TitleShape = keyof typeof FRAME_TITLE_SHAPES;
type Font = [family: string, size: number];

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

class MapFramesModule {
  readonly presets: Readonly<Record<string, FrameStyle>> = FRAME_PRESETS;

  /** The frame on the map */
  get current(): Readonly<FrameStyle> {
    return styles.frame;
  }

  /** The name of the preset the frame on the map is, if it is one */
  get preset(): string | undefined {
    const print = (frame: FrameStyle) => JSON.stringify(this.prepare(frame));
    const current = print(this.current);
    return Object.keys(this.presets).find(name => print(this.presets[name]) === current);
  }

  /** The text of the title: the map's name unless the user gave another */
  get title(): string {
    const { text, case: letterCase } = this.current.groups.title.options;
    const title = text || options.map.lore.name;
    if (letterCase === "uppercase") return title.toUpperCase();
    if (letterCase === "lowercase") return title.toLowerCase();
    if (letterCase === "capitalize") return title.replace(/(^|[\s-])\p{L}/gu, start => start.toUpperCase());
    return title;
  }

  /** Give the map another frame */
  set(frame: FrameStyle): void {
    deepMerge(styles.frame, this.prepare(frame));
  }

  /** Give the map a random frame in other colors */
  shuffle(): void {
    this.set(this.getRandom());
  }

  /** Carry the title the user gave the map over to the style that is about to replace the current one */
  keepTitle(next: StylesData): void {
    next.frame.groups.title.options.text = this.current.groups.title.options.text;
  }

  /** A valid copy with its keys in one order; the words of the title are the map's own, not a part of the look */
  private prepare(frame: FrameStyle): FrameStyle {
    const copy = stylesSchema.shape.frame.parse(frame);
    copy.groups.title.options.text = this.current.groups.title.options.text;
    return copy;
  }

  /** One of a few kinds of frames in one set of colors, always other than the frame on the map */
  private getRandom(): FrameStyle {
    const palette = ra(Palettes.getSuitable().filter(({ paper }) => paper !== this.current.options.paper));
    const kind = rw({ band: 6, scale: 3, lines: 4, torn: 1 });
    if (kind === "band") return this.getBandFrame(palette);
    if (kind === "scale") return this.getScaleFrame(palette);
    if (kind === "lines") return this.getLinesFrame(palette);
    return this.getTornFrame(palette);
  }

  /** A pattern between two lines */
  private getBandFrame(palette: Palette): FrameStyle {
    const { paper, ink, main, accent } = palette;
    const { motifs, fonts } = ra(BANDS);
    const motif = ra(motifs.filter(id => id !== this.current.groups.band.options.motif));
    const { cells, isRigid } = FrameMotifs.get(motif);
    const isDark = Palettes.isDark(palette);
    const isFilled = !isDark && (DENSE.includes(motif) || P(0.5)); // the ground is in color and the figures are of paper
    const figure = isFilled ? paper : main;

    // figures drawn with lines alone are in the color a filled one would have
    const isDrawn = cells.every(cell => cell.line && !cell.shape && !cell.fill);
    const stroke = isDark && DENSE.includes(motif) ? paper : ink;
    const colors = {
      fill: figure,
      line: isDrawn ? figure : stroke,
      weight: 0.8,
      accent,
      ground: isFilled ? main : paper
    };

    // a figure that keeps its shape goes round any corner
    const canTurn = motif !== "runes" && isRigid;
    const corners = P(0.6)
      ? "square"
      : canTurn
        ? ra(["round", "chamfered", "notched", "scalloped"] as const)
        : "notched";
    const edge = line("single", ra([1, 1.5, 2]), ink);
    return frame(
      { ...sheet(ra([4, 8, 12]), paper), spacing: 2, corners, cornerSize: ra([24, 32]) },
      {
        outer: edge,
        band: pattern(motif, ra(DENSE.includes(motif) ? [15, 17] : [12, 14, 16]), 1, colors),
        inner: edge,
        ...this.getTitle(palette, ra(TITLE_SHAPES[corners]), ra(fonts), isFilled)
      }
    );
  }

  /** A narrow scale, as on old maps */
  private getScaleFrame(palette: Palette): FrameStyle {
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
        ...this.getTitle(palette, ra(TITLE_SHAPES[corners]), ra(FONTS))
      }
    );
  }

  /** Lines with a shaped or an adorned corner; they may lie right on the map */
  private getLinesFrame(palette: Palette): FrameStyle {
    const { paper, ink, accent } = palette;
    const { outer, inner, spacing } = ra(LINES);
    const corners =
      inner?.[0] === "double" ? "crossed" : ra(["square", "round", "chamfered", "notched", "scalloped"] as const);
    const adorned = corners === "square" && P(0.6);
    const isOnMap = corners !== "crossed" && Palettes.getSeaContrast(ink) > 28 && P(0.6);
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
        ...(adorned && { corners: this.getOrnament(paper, ink, accent) }),
        ...this.getTitle(
          palette,
          ra(TITLE_SHAPES[corners]),
          ra(FONTS),
          false,
          outer[0] === "single" ? undefined : ["double", 4]
        )
      }
    );
  }

  private getTornFrame(palette: Palette): FrameStyle {
    const { paper, ink } = palette;
    return frame(
      { ...sheet(6, paper), paperOpacity: 0 },
      { outer: line("torn", ra([12, 16, 20]), ink), ...this.getTitle(palette, ra(["scroll", "banner"]), ra(FONTS)) }
    );
  }

  private getOrnament(paper: string, ink: string, accent: string) {
    if (P(0.4)) return ornament("flourish", 9, { line: ink, weight: 2 });
    return ornament(ra(["weave", "star", "diamond"]), 2.2, { fill: accent, line: ink, ground: paper }, "square");
  }

  private getTitle(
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
}

export const MapFrames = new MapFramesModule();
