// The compass rose of the map: its place, its ready-made and random looks
import { COMPASS_PRESETS } from "@/data/compass-presets";
import type { CompassRose } from "@/types/styles";
import { P, ra, rw } from "@/utils/probability-utils";
import { Palettes } from "./palettes";
import { stylesSchema } from "./styles/styles-schema";

type Shape = CompassRose["shape"];
type Ring = CompassRose["ring"];
type Center = CompassRose["center"];

const SCHEMA = stylesSchema.shape.compass.shape.groups.shape.compassRose.shape.options;

// what random roses are made of
const SHAPES: Record<Shape, { points: CompassRose["points"][]; widths: number[] }> = {
  straight: { points: [4, 8, 8, 16, 16, 16, 32], widths: [0.14, 0.17, 0.2, 0.25] },
  curved: { points: [4, 8, 8, 16, 16, 16, 32], widths: [0.22, 0.28, 0.34] },
  wavy: { points: [8, 16, 32], widths: [0.17, 0.2, 0.25] },
  ornate: { points: [8, 16, 32], widths: [0.2, 0.25] }
};
const RINGS: Ring[] = ["none", "single", "double", "band", "bands", "bars", "ticks", "dots"];
const PLAIN_RINGS: Ring[] = ["single", "double", "ticks", "bars"]; // four points alone need one of these
const SMALL_RINGS: Ring[] = ["single", "double", "band", "bands"]; // the points may go far over these
const FONTS = ["IM Fell English", "Cinzel", "Forum"];

class CompassRosesModule {
  readonly presets: Readonly<Record<string, CompassRose>> = COMPASS_PRESETS;

  /** The rose on the map */
  get current(): Readonly<CompassRose> {
    return styles.compass.groups.compassRose.options;
  }

  /** The point the rose is at on a map of the given size, and its own size there */
  getPlace({ width, height }: { width: number; height: number }): {
    x: number;
    y: number;
    size: number;
    rotation: number;
  } {
    const { corner, x, y, size, rotation } = styles.compass.options;
    return {
      x: corner.endsWith("right") ? width - x : x,
      y: corner.startsWith("bottom") ? height - y : y,
      size,
      rotation
    };
  }

  /** The name of the preset the rose on the map is, if it is one */
  get preset(): string | undefined {
    const parts = Object.entries(this.current);
    return Object.keys(this.presets).find(name => {
      const preset: Record<string, unknown> = this.presets[name];
      return parts.every(([part, value]) => preset[part] === value);
    });
  }

  /** Give the rose on the map another look */
  set(rose: CompassRose): void {
    Object.assign(styles.compass.groups.compassRose.options, SCHEMA.parse(rose));
  }

  /** Give the rose on the map a random look in other colors; its rhumb lines are left as they are */
  shuffle(): void {
    this.set(this.getRandom());
  }

  private getRandom(): CompassRose {
    const shape = rw({ straight: 5, curved: 3, wavy: 2, ornate: 2 }) as Shape;
    const points = ra(SHAPES[shape].points);
    const width = ra(SHAPES[shape].widths);
    const ring = ra(points === 4 ? PLAIN_RINGS : RINGS);

    return {
      points,
      shape,
      width,
      ...this.getReach(shape, ring),
      center: ra(this.getCenters(shape, width)),
      ring,
      lines: this.current.lines,
      fleur: P(0.35) ? 0.4 : 0,
      letters: ra(["none", "north", "cardinal", "cardinal", ring === "none" ? "cardinal" : "all"] as const),
      hatching: P(0.25),
      "font-family": ra(FONTS),
      pointWeight: ra([0.8, 1.1, 1.1, 1.5]),
      lineWeight: ra([0.8, 1.1, 1.1, 1.5]),
      ringWeight: ra([0.8, 1.1, 1.1, 1.5]),
      ...this.getColors()
    };
  }

  /** How far the points go over the ring; those that go far are of one length */
  private getReach(shape: Shape, ring: Ring): Pick<CompassRose, "overhang" | "smallPoints"> {
    if (shape === "straight" && SMALL_RINGS.includes(ring) && P(0.3)) return { overhang: 0.5, smallPoints: 1 };
    const canCross = shape !== "ornate" && ring !== "ticks";
    return { overhang: canCross && P(0.4) ? 0.1 : 0, smallPoints: 0.8 };
  }

  private getCenters(shape: Shape, width: number): Center[] {
    if (shape === "ornate") return ["disc", "circles", "circles"]; // it leaves the middle open
    return width < 0.17 ? ["none", "disc"] : ["none", "disc", "circles"]; // thin points have no room for circles
  }

  /** The outline and the letters lie right on the sea, so they have to stand out from it */
  private getColors(): Pick<CompassRose, "stroke" | "light" | "dark" | "accent" | "ringColor"> {
    const { light: current } = this.current;
    const palette = ra(
      Palettes.getSuitable().filter(
        ({ paper, ink, main }) => Palettes.getSeaContrast(ink) > 22 && paper !== current && main !== current
      )
    );
    const { paper, ink, main, accent } = palette;
    const [color, small] = P(0.5) ? [main, accent] : [ink, main];
    const [light, dark] = Palettes.isDark(palette) ? [color, paper] : [paper, color];
    return { stroke: ink, light, dark, accent: small, ringColor: ra([ink, accent]) };
  }
}

export const CompassRoses = new CompassRosesModule();
