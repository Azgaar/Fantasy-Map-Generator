// Ready-made and random looks of the map frame
import { type FramePreset, frame, line, ornament, pattern, sheet, title } from "@/data/frame-builder";
import { FRAME_MOTIFS } from "@/data/frame-motifs";
import { FRAME_MOTIF_LABELS, FRAME_TITLE_SHAPES } from "@/data/style-choices";
import { Styles } from "@/model/styles/styles";
import type { StylesData } from "@/types/styles";
import { deepMerge } from "@/utils/object-utils";
import { P, ra } from "@/utils/probability-utils";

export type FrameStyle = StylesData["frame"];

const PALETTES = [
  { paper: "#ffffff", ink: "#1a1a1a", main: "#1a1a1a", accent: "#a83a26" },
  { paper: "#f6eedb", ink: "#4a3220", main: "#8a3f1c", accent: "#c08a3a" },
  { paper: "#f3ead6", ink: "#231b15", main: "#5a4630", accent: "#a83a26" },
  { paper: "#f7f0e4", ink: "#4a1414", main: "#7a1f1f", accent: "#c9a44a" },
  { paper: "#fbf6e6", ink: "#33471c", main: "#4c6b3c", accent: "#c9a227" },
  { paper: "#f4efe2", ink: "#17395c", main: "#2f6f9f", accent: "#d8a45a" },
  { paper: "#fff8f4", ink: "#5e2233", main: "#a8506b", accent: "#e9b63a" },
  { paper: "#17321f", ink: "#c9a44a", main: "#e0bb58", accent: "#f0dfae" },
  { paper: "#111a38", ink: "#d8c98a", main: "#d8c98a", accent: "#f3eccf" },
  { paper: "#1c1713", ink: "#d9b36a", main: "#c98f4a", accent: "#f3dcb8" }
];

type MotifId = keyof typeof FRAME_MOTIF_LABELS;
const getIds = <Id extends string>(labels: Record<Id, unknown>, ...excluded: Id[]) =>
  (Object.keys(labels) as Id[]).filter(id => !excluded.includes(id));

const LINES = { single: 2, double: 5, triple: 9, thickThin: 7, thinThick: 7, thinThickThin: 11 }; // by type, their widths
const SCALES: MotifId[] = ["bars", "coloredBars", "checks"];
const TRIMS: MotifId[] = ["lace", "beads", "rope", "crosses", "circles", "triangles"];
const TOO_PLAIN: MotifId[] = ["plain", "ticks", "scallops", "waves", "swags", "hatching"]; // for the main band
const BANDS = getIds(FRAME_MOTIF_LABELS, ...SCALES, ...TRIMS, ...TOO_PLAIN);
const ORNAMENTS = ["diamond", "star", "flower", "weave"] as const;
const CUT_CORNERS = ["notched", "round", "chamfered", "scalloped"] as const;
const TITLE_SHAPES = getIds(FRAME_TITLE_SHAPES, "none");
const TITLE_LINES = [["single", 1.5] as const, ["double", 4] as const, ["thickThin", 5] as const];
const TITLE_POSITIONS = ["top-center", "top-center", "top-center", "bottom-center", "top-left"] as const;
const FONTS = ["IM Fell English", "Almendra SC", "Cinzel", "Forum", "Metamorphous", "Uncial Antiqua"];

/** A whole style of the frame: what the preset doesn't name is the default, the words of the title are the map's own */
export function getFrameStyle(preset: FramePreset): FrameStyle {
  const style: FrameStyle = deepMerge(structuredClone(Styles.defaults.frame as FrameStyle), preset);
  style.groups.title.options.text = styles.frame.groups.title.options.text;
  return style;
}

/** Parts picked at random to go together, in one set of colors */
export function getRandomFrame(): FramePreset {
  const { paper, ink, main, accent } = ra(PALETTES);
  const [hasBand, isTorn, isDark] = [P(0.7), P(0.08), P(0.5)];
  const motif = ra(P(0.3) ? SCALES : BANDS);
  const isScale = SCALES.includes(motif);

  const getLine = () => {
    const type = ra(getIds(LINES));
    return line(hasBand ? "single" : type, hasBand ? ra([1, 1.5, 2]) : LINES[type], ink);
  };
  // figures drawn with lines alone are in the color a filled one would have
  const isDrawn = motif === "runes" || FRAME_MOTIFS[motif].cells.every(cell => cell.line && !cell.shape && !cell.fill);
  const figure = isDark ? paper : main;
  const colors = { fill: figure, line: isDrawn ? figure : ink, weight: 0.8, accent, ground: isDark ? main : paper };
  const band = isScale
    ? pattern(motif, ra([5, 7, 9]), ra([2, 3, 5]), { ...colors, fill: ink, line: ink, ground: paper })
    : pattern(motif, ra([11, 13, 15, 18]), 1, colors);
  const trim = pattern(ra(TRIMS), 6, 1.2, { fill: paper, line: ink, weight: 0.8 }, { sides: ra(["both", "outer"]) });
  const scale = pattern("bars", 4, ra([3, 5, 8]), { fill: ink, line: ink, weight: 0.7, ground: paper });

  // a figure that keeps its shape goes round any corner
  const canTurn = !hasBand || isScale || (motif !== "runes" && FRAME_MOTIFS[motif].isRigid);
  const corners = P(0.6) ? "square" : ra(canTurn ? CUT_CORNERS : (["notched"] as const));

  return frame(
    { ...sheet(ra([4, 8, 12, 16]), paper), spacing: ra([1, 2, 3, 4]), corners, cornerSize: ra([18, 26, 34]) },
    {
      ...((!hasBand || P(0.7)) && { outer: isTorn ? line("torn", 16, ink) : getLine() }),
      ...(hasBand && { band }),
      ...(hasBand && !isScale && P(0.2) && { trim }),
      ...(P(0.5) && { inner: getLine() }),
      ...(hasBand && !isScale && P(0.25) && { scale }),
      ...(corners === "square" &&
        P(0.12) && {
          corners: ornament(ra(ORNAMENTS), 2, { fill: accent, line: ink, ground: paper }, "square")
        }),
      ...(P(0.6) && { title: getTitle(ink, paper, main) })
    }
  );
}

function getTitle(ink: string, paper: string, main: string) {
  const [background, color] = P(0.4) ? [main, paper] : [paper, ink];
  const [type, width] = ra(TITLE_LINES);
  const options = { padding: 5, position: ra(TITLE_POSITIONS) };
  return title(ra(TITLE_SHAPES), [background, color, type, width], [ra(FONTS), 20], options);
}
