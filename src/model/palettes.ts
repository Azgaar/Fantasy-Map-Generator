// The colors random looks are made of
import { lab } from "d3";

export type Palette = { paper: string; ink: string; main: string; accent: string };

const LIGHT: Palette[] = [
  { paper: "#ffffff", ink: "#1a1a1a", main: "#1a1a1a", accent: "#a83a26" },
  { paper: "#f6eedb", ink: "#4a3220", main: "#8a3f1c", accent: "#c08a3a" },
  { paper: "#f3ead6", ink: "#231b15", main: "#5a4630", accent: "#a83a26" },
  { paper: "#f7f0e4", ink: "#4a1414", main: "#7a1f1f", accent: "#c9a44a" },
  { paper: "#fbf6e6", ink: "#33471c", main: "#4c6b3c", accent: "#c9a227" },
  { paper: "#f4efe2", ink: "#17395c", main: "#2f6f9f", accent: "#d8a45a" },
  { paper: "#f2f5f3", ink: "#1d3f43", main: "#3c7377", accent: "#c98f4a" },
  { paper: "#fff8f4", ink: "#5e2233", main: "#a8506b", accent: "#e9b63a" }
];
const DARK: Palette[] = [
  { paper: "#17321f", ink: "#c9a44a", main: "#e0bb58", accent: "#f0dfae" },
  { paper: "#111a38", ink: "#d8c98a", main: "#d8c98a", accent: "#f3eccf" },
  { paper: "#1c1713", ink: "#d9b36a", main: "#c98f4a", accent: "#f3dcb8" },
  { paper: "#0b1020", ink: "#7f96f0", main: "#a9b8f5", accent: "#e6ebff" },
  { paper: "#2b2a29", ink: "#b9b2a3", main: "#d6cfbf", accent: "#c98f4a" }
];

class PalettesModule {
  /** Those that suit the map: a dark sea takes the dark ones, a light sea the light ones, and what is between both */
  getSuitable(): Palette[] {
    const sea = this.getSeaLightness();
    if (sea < 25) return DARK;
    return sea > 70 ? LIGHT : [...LIGHT, ...DARK];
  }

  isDark(palette: Palette): boolean {
    return DARK.includes(palette);
  }

  /** How much a color stands out from the sea, of 100 */
  getSeaContrast(color: string): number {
    return Math.abs(lab(color).l - this.getSeaLightness());
  }

  private getSeaLightness(): number {
    return lab(styles.ocean.groups.base.attrs.fill ?? "#ffffff").l;
  }
}

export const Palettes = new PalettesModule();
