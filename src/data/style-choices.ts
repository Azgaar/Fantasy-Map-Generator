import { t } from "@/utils/i18n";
export const LINECAPS = { butt: t("Butt"), round: t("Round"), square: t("Square") };
export const LINEJOINS = { miter: t("Miter"), round: t("Round"), bevel: t("Bevel") };
export const FONT_STYLES = { italic: t("Italic") };
export const TEXT_DECORATIONS = { underline: t("Underline") };
export const TEXT_CASES = {
  none: t("As is"),
  uppercase: t("Uppercase"),
  lowercase: t("Lowercase"),
  capitalize: t("Capitalize")
};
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

export const COMPASS_POINTS = [4, 8, 16, 32] as const;
export const COMPASS_SHAPES = {
  straight: t("Straight"),
  curved: t("Curved"),
  wavy: t("Waves"),
  ornate: t("Flourish")
};
export const COMPASS_RINGS = {
  none: t("None"),
  single: t("Single"),
  double: t("Double"),
  band: t("Band"),
  bands: t("Double band"),
  bars: t("Scale bars"),
  ticks: t("Ruler ticks"),
  dots: t("Dots")
};
export const COMPASS_CENTERS = { none: t("None"), disc: t("Round"), circles: t("Circles") };
export const COMPASS_LINES = { none: t("None"), solid: t("Solid"), dotted: t("Solid and dotted") };
/** The letters are the map's own text, so they stay English */
export const COMPASS_LETTERS = { none: t("None"), north: "N", cardinal: "N, E, S, W", all: "N, NE, E, SE…" };

export const FRAME_CORNERS = {
  square: t("Square"),
  round: t("Round"),
  chamfered: t("Chamfered"),
  notched: t("Notched"),
  scalloped: t("Scalloped")
};
/** In a crossed one the frame is notched and its inner line goes on to a square corner */
export const FRAME_CORNER_STYLES = { ...FRAME_CORNERS, crossed: t("Crossed") };

const mix = (...names: string[]) => names.join(" + ");
/** Named from the outside in */
export const FRAME_LINES = {
  single: t("Single"),
  double: t("Double"),
  triple: t("Triple"),
  thickThin: mix(t("Thick"), t("Thin")),
  thinThick: mix(t("Thin"), t("Thick")),
  thinThickThin: mix(t("Thin"), t("Thick"), t("Thin"))
};
export const FRAME_EDGES = { ...FRAME_LINES, torn: t("Torn paper") };

export const FRAME_MOTIF_LABELS = {
  plain: t("Plain"),
  bars: t("Scale bars"),
  coloredBars: `${t("Scale bars")} 2`,
  checks: t("Checkerboard"),
  ticks: t("Ruler ticks"),
  dots: t("Dots"),
  dotsSquares: mix(t("Dots"), t("Square")),
  circles: t("Circles"),
  targets: mix(t("Circles"), t("Diamond")),
  arrowheads: mix(t("Circles"), t("Arrows")),
  beads: t("Beads"),
  squares: t("Square"),
  squaresBars: `${t("Square")} 2`,
  squaresDiamonds: mix(t("Square"), t("Diamond")),
  framedDiamonds: `${mix(t("Square"), t("Diamond"))} 2`,
  squaresPearls: mix(t("Square"), t("Beads")),
  squaresOvals: mix(t("Square"), t("Circles")),
  squaresFlowers: mix(t("Square"), t("Flower")),
  diamonds: t("Diamond"),
  spindles: mix(t("Diamond"), t("Cross")),
  curls: mix(t("Diamond"), t("Flourish")),
  triangles: t("Triangles"),
  trianglesCircles: mix(t("Triangles"), t("Circles")),
  chevrons: t("Chevrons"),
  crosses: t("Cross"),
  stars: t("Star"),
  starsCircles: mix(t("Star"), t("Circles")),
  suns: t("Sun"),
  moons: mix(t("Moon"), t("Star")),
  phases: t("Moon phases"),
  snowflakes: t("Snowflake"),
  flowers: t("Flower"),
  flowersStars: mix(t("Flower"), t("Star")),
  laurel: t("Laurel"),
  vine: t("Vine"),
  scallops: t("Scalloped"),
  fans: t("Fans"),
  lace: t("Lace"),
  waves: t("Waves"),
  swags: `${t("Waves")} 2`,
  scroll: t("Wave scroll"),
  key: t("Greek key"),
  tiles: t("Mosaic"),
  tilesTriangles: mix(t("Mosaic"), t("Triangles")),
  hatching: t("Hachures"),
  crosshatch: `${t("Hachures")} 2`,
  patches: `${t("Hachures")} 3`,
  rope: t("Rope"),
  braid: t("Braid"),
  weave: `${t("Braid")} 2`,
  knots: t("Knot"),
  knotPanels: mix(t("Knot"), t("Diamond")),
  runes: t("Runes")
};
export const FRAME_TRIM_SIDES = { both: t("Both sides"), outer: t("Outside"), inner: t("Inside") };
export const FRAME_ORNAMENTS = {
  plain: t("Plain"),
  diamond: t("Diamond"),
  star: t("Star"),
  sun: t("Sun"),
  flower: t("Flower"),
  weave: t("Knot"),
  boss: t("Circles"),
  flourish: t("Flourish")
};
export const FRAME_PLATES = {
  none: t("None"),
  square: t("Square"),
  disc: t("Round")
};
export const FRAME_TITLE_LINES = { none: t("None"), ...FRAME_LINES };
export const FRAME_TITLE_SHAPES = {
  none: t("None"),
  lines: t("Lines only"),
  square: t("Square"),
  round: t("Round"),
  oval: t("Oval"),
  chamfered: t("Chamfered"),
  hexagon: t("Hexagon"),
  trapezoid: t("Trapezoid"),
  notched: t("Notched"),
  plaque: t("Nameplate"),
  scalloped: t("Scalloped"),
  bracket: `${t("Scalloped")} 2`,
  ribbon: t("Ribbon"),
  banner: t("Banner"),
  scroll: t("Scroll")
};
export const COMPASS_CORNERS = {
  "top-left": t("Top left"),
  "top-right": t("Top right"),
  "bottom-left": t("Bottom left"),
  "bottom-right": t("Bottom right")
};
export const FRAME_TITLE_POSITIONS = {
  "top-left": t("Top left"),
  "top-center": t("Top"),
  "top-right": t("Top right"),
  "bottom-left": t("Bottom left"),
  "bottom-center": t("Bottom"),
  "bottom-right": t("Bottom right")
};
