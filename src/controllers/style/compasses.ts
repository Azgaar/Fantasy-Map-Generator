// Random looks of the compass rose
import type { CompassRose } from "@/types/styles";
import { P, ra, rw } from "@/utils/probability-utils";
import { getLightness, getPalettes } from "./palettes";

const FONTS = ["IM Fell English", "Cinzel", "Forum"];
const WIDTHS: Record<CompassRose["shape"], number[]> = {
  straight: [0.14, 0.17, 0.2, 0.25],
  wavy: [0.17, 0.2, 0.25],
  curved: [0.22, 0.28, 0.34],
  ornate: [0.2, 0.25]
};

/** A rose in one set of colors, always other than the one on the map; its rhumb lines are left as they are */
export function getRandomRose(): CompassRose {
  const current = styles.compass.groups.compassRose.options;
  const shape = rw({ straight: 5, curved: 3, wavy: 2, ornate: 2 }) as CompassRose["shape"];
  const points = shape === "ornate" ? ra([8, 16] as const) : shape === "wavy" ? 8 : ra([4, 8, 8, 16, 16, 16] as const);
  const width = ra(WIDTHS[shape]);

  // four points alone need a ring round them, and a plain one
  const ring =
    points === 4
      ? ra(["single", "double", "ticks", "bars"] as const)
      : ra(["none", "single", "double", "band", "bars", "ticks", "dots"] as const);

  return {
    points,
    shape,
    width,
    overhang: ring !== "ticks" && P(shape === "ornate" ? 0.7 : 0.4),
    center: ra(getCenters(shape, width)),
    ring,
    lines: current.lines,
    fleur: P(0.35),
    letters: ra(["none", "north", "cardinal", "cardinal", ring === "none" ? "cardinal" : "all"] as const),
    "font-family": ra(FONTS),
    ...getColors(current.light)
  };
}

function getCenters(shape: CompassRose["shape"], width: number): CompassRose["center"][] {
  if (shape === "ornate") return ["disc", "circles", "circles"]; // it leaves the middle open
  return width < 0.17 ? ["none", "disc"] : ["none", "disc", "circles"]; // thin points have no room for circles
}

/** The outline and the letters lie right on the sea, so they have to stand out from it */
function getColors(current: string) {
  const sea = getLightness(styles.ocean.groups.base.attrs.fill);
  const palettes = getPalettes().filter(({ ink }) => Math.abs(getLightness(ink) - sea) > 22);
  const { paper, ink, main, accent } = ra(palettes.filter(({ paper, main }) => ![paper, main].includes(current)));
  const [color, small] = P(0.5) ? [main, accent] : [ink, main];
  const isDark = getLightness(paper) < getLightness(ink); // the light side is of the ink then
  const [light, dark] = isDark ? [color, paper] : [paper, color];
  return { stroke: ink, light, dark, accent: small, ringColor: ra([ink, accent]) };
}
