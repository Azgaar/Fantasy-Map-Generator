import {
  color,
  interpolate,
  interpolateRainbow,
  lab,
  type RGBColor,
  range,
  scaleSequential,
  schemeCategory10,
  shuffler
} from "d3";

/**
 * A CSS color as HEX: hex is kept as written, rgb/rgba, hsl and a color name go through d3-color.
 * A translucent color becomes an 8-digit hex; "" means the value is not a color at all.
 */
export const toHEX = (cssColor: string): string => {
  const value = cssColor.trim();
  if (value.startsWith("#")) return value;

  const parsed = color(value);
  if (!parsed) return "";
  return parsed.opacity < 1 ? parsed.formatHex8() : parsed.formatHex();
};

/** Any CSS color as HEX; a value that is not a color (a pattern url, an empty string) is unchanged */
export const toColorHex = (value: string): string => toHEX(value) || value;

/** A usable fill color as HEX ("#a1b2c3" or a CSS color name), or a readable error */
export const requireColor = (value: unknown): string => {
  const hex = typeof value === "string" ? toHEX(value) : "";
  if (!/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(hex)) throw new Error("The color must be a HEX color like #a1b2c3");
  return hex;
};

/** A hatching fill: base pattern, optional HEX ink, then background, rotation 1-180° and tile size 25-1000%, "url(#hatch3-c0392b-f2e6d0-r30-s150)" */
export const HATCH_FILL =
  /^url\(#(hatch\d+)(?:-([\da-f]{6})(?:-([\da-f]{6}))?)?(?:-r([1-9]\d?|1[0-7]\d|180))?(?:-s(2[5-9]|[3-9]\d|[1-9]\d\d|1000))?\)$/;

/** A HEX color or a hatching pattern reference, as the fill picker gives them */
export const requireFill = (value: unknown): string =>
  typeof value === "string" && HATCH_FILL.test(value) ? value : requireColor(value);

/** Predefined set of 12 distinct pastel colors */
export const C_12 = [
  "#dababf",
  "#fb8072",
  "#80b1d3",
  "#fdb462",
  "#b3de69",
  "#fccde5",
  "#c6b9c1",
  "#bc80bd",
  "#ccebc5",
  "#ffed6f",
  "#8dd3c7",
  "#eb8de7"
];

export const getCardinalColor = (index: number) => schemeCategory10[index % schemeCategory10.length];

/**
 * Get an array of distinct colors
 * Uses shuffler with current Math.random to ensure seeded randomness works
 * @param {number} count - The count of colors to generate
 * @returns {string[]} - The array of HEX color strings
 */
export const getColors = (count: number): string[] => {
  const scaleRainbow = scaleSequential(interpolateRainbow);
  // Use shuffler() to create a shuffle function that uses the current Math.random
  const shuffle = shuffler(() => Math.random());
  const colors = shuffle(
    range(count).map(i => (i < 12 ? C_12[i] : color(scaleRainbow((i - 12) / (count - 12)))?.formatHex()))
  );
  return colors.filter((c): c is string => typeof c === "string");
};

/**
 * Get a random color in HEX format
 * @returns {string} - The HEX color string
 */
export const getRandomColor = (): string => {
  const colorFromRainbow: RGBColor = color(scaleSequential(interpolateRainbow)(Math.random())) as RGBColor;
  return colorFromRainbow.formatHex();
};

/**
 * Get a mixed color by blending a given color with a random color
 * @param {string} color - The base color in HEX format
 * @param {number} mix - The mix ratio (0 to 1)
 * @param {number} bright - The brightness adjustment
 * @returns {string} - The mixed HEX color string
 */
export const getMixedColor = (colorToMix: string, mix = 0.2, bright = 0.3): string => {
  const c = colorToMix && colorToMix[0] === "#" ? colorToMix : getRandomColor(); // if provided color is not hex (e.g. harching), generate random one
  const mixedColor: RGBColor = color(interpolate(c, getRandomColor())(mix)) as RGBColor;
  return mixedColor.brighter(bright).formatHex();
};

/** How far apart two colours look: the CIE76 distance in Lab, about 2.3 a just noticeable difference */
export const getColorDistance = (a: string, b: string): number => {
  const [x, y] = [lab(a), lab(b)];
  return Math.hypot(x.l - y.l, x.a - y.a, x.b - y.b);
};
