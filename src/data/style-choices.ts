import { t } from "@/utils/i18n";
export const LINECAPS = { butt: t("Butt"), round: t("Round"), square: t("Square") };
export const LINEJOINS = { miter: t("Miter"), round: t("Round"), bevel: t("Bevel") };
export const FONT_STYLES = { italic: t("Italic") };
export const TEXT_DECORATIONS = { underline: t("Underline") };
export const FONT_WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;
export const CLIPS = { "url(#land)": t("water"), "url(#water)": t("land") };

export const HEIGHTMAP_CURVES = {
  curveBasisClosed: t("Curved"),
  curveLinear: t("Linear"),
  curveStep: t("Rectangular")
};
export const CONTOUR_MODES = { off: t("Off"), overlay: t("Over colors"), only: t("Lines only") };
export const CONTOUR_INTERVALS = [10, 20, 50, 100, 200, 500, 1000, 2000] as const; // in the map's height unit
export const HACHURE_MODES = { off: t("Off"), overlay: t("Over colors"), only: t("Strokes only") };

export const LAKE_EMBELLISHMENTS = { none: t("None"), ripples: t("Ripples"), lines: t("Straight strokes") };

export const RELIEF_SETS = ["simple", "colored", "gray", "illustrated", "stickers"] as const;
export const RELIEF_SET_LABELS: Record<(typeof RELIEF_SETS)[number], string> = {
  simple: t("Simple"),
  colored: t("Colored"),
  gray: t("Gray"),
  illustrated: t("Illustrated"),
  stickers: t("Stickers")
};

export const POPULATION_TYPES = { bars: t("Bars"), cells: t("Cells") };

export const FLOW_DISPLAYS = { animation: t("Animation"), arrows: t("Arrows") };
export const WIND_COLORS = { humidity: t("Humidity"), force: t("Wind force") };

export const ZOOM_SIZES = {
  map: t("Grow with zoom 1:1"),
  arithmetic: t("Grow with zoom: arithmetic"),
  geometric: t("Grow with zoom: geometric"),
  natural: t("Grow with zoom: natural"),
  screen: t("Constant pixel size")
};
export type ZoomSize = keyof typeof ZOOM_SIZES;

export const WAVE_TYPES = { waves: t("Waves"), lines: t("Straight strokes") };

export const MAP_FILTERS = {
  "url(#filter-grayscale)": t("Grayscale"),
  "url(#filter-sepia)": t("Sepia"),
  "url(#filter-dingy)": t("Dingy"),
  "url(#filter-tint)": t("Tint")
};

export const FRAME_CORNERS = {
  square: t("Square"),
  round: t("Round"),
  chamfered: t("Chamfered"),
  notched: t("Notched"),
  scalloped: t("Scalloped")
};
/** Drawn from the outside in */
export const FRAME_LINES = {
  none: t("None"),
  single: "│",
  double: "││",
  triple: "│││",
  thickThin: "┃│",
  thinThick: "│┃",
  thinThickThin: "│┃│"
};
export const FRAME_MOTIF_LABELS = {
  none: t("None"),
  plain: t("Plain"),
  bars: t("Scale bars"),
  checks: t("Checkerboard"),
  ticks: t("Ruler ticks"),
  dots: t("Dots"),
  circles: t("Circles"),
  beads: t("Beads"),
  diamonds: t("Diamond"),
  triangles: t("Triangles"),
  chevrons: t("Chevrons"),
  crosses: t("Cross"),
  stars: t("Star"),
  flowers: t("Flower"),
  scallops: t("Scalloped"),
  waves: t("Waves"),
  scroll: t("Wave scroll"),
  key: t("Greek key"),
  rope: t("Rope"),
  braid: t("Braid"),
  laurel: t("Laurel"),
  runes: t("Runes")
};
export const FRAME_TRIM_SIDES = { both: t("Both sides"), outer: t("Outside"), inner: t("Inside") };
export const FRAME_ORNAMENTS = {
  none: t("None"),
  plain: t("Plain"),
  diamond: t("Diamond"),
  star: t("Star"),
  sun: t("Sun"),
  flower: t("Flower"),
  cross: t("Cross"),
  knot: t("Knot"),
  boss: t("Circles"),
  flourish: t("Flourish")
};
export const FRAME_PLATES = { none: t("None"), square: t("Square"), disc: t("Round") };
export const FRAME_TITLE_SHAPES = { none: t("None"), ...FRAME_CORNERS, ribbon: t("Ribbon") };
export const FRAME_TITLE_POSITIONS = {
  "top-left": "↖",
  "top-center": "↑",
  "top-right": "↗",
  "bottom-left": "↙",
  "bottom-center": "↓",
  "bottom-right": "↘"
};
