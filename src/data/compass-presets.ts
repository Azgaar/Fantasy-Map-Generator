// Ready-made compass roses, one of each idea: a new one has to differ from all in its drawing, not in colors alone
import type { CompassRose } from "@/types/styles";

const INK = "#1a1a1a";
const PAPER = "#ffffff";
const CREAM = "#f6eedb";

const rose = (look: Partial<CompassRose>, colors: ReturnType<typeof paint>): CompassRose => ({
  points: 16,
  shape: "straight",
  width: 0.2,
  overhang: 0,
  smallPoints: 0.8,
  pointWeight: 1.1,
  lineWeight: 1.1,
  ringWeight: 1.1,
  center: "none",
  ring: "none",
  lines: "none",
  fleur: 0,
  letters: "none",
  hatching: false,
  "font-family": "IM Fell English",
  ...look,
  ...colors
});
const paint = (light: string, dark: string, accent = dark, ringColor = dark, stroke = dark) => ({
  stroke,
  light,
  dark,
  accent,
  ringColor
});

export const COMPASS_PRESETS: Record<string, CompassRose> = {
  // the one of the Default style; the loading screen has a copy in index.html
  classic: rose(
    { shape: "ornate", width: 0.25, center: "circles", ring: "band", lines: "solid" },
    paint("#47a3d1", "#000000", "#c2390f", "#008000", "#1b1b1b")
  ),
  crown: rose(
    { points: 8, shape: "ornate", width: 0.25, center: "disc", ring: "dots", letters: "cardinal" },
    paint(CREAM, "#7a1f1f", "#c9a44a", "#7a1f1f", "#4a1414")
  ),
  mariner: rose(
    { center: "disc", ring: "bars", fleur: 0.4, letters: "cardinal", lines: "solid" },
    paint(PAPER, INK, "#a83a26", INK)
  ),
  plain: rose({ points: 4, width: 0.18, letters: "north" }, paint(PAPER, INK)),
  fourPoints: rose({ points: 4, shape: "curved", width: 0.24, ring: "single", overhang: 0.1 }, paint(CREAM, "#4a3220")),
  portolan: rose(
    { width: 0.3, center: "circles", fleur: 0.4, lines: "solid" },
    paint("#f2e2bb", "#24508f", "#b8322f", "#c9a227", "#3a2a18")
  ),
  sun: rose(
    { points: 8, shape: "wavy", width: 0.28, center: "circles", ring: "single" },
    paint("#fbe9a9", "#c9781d", "#d9a52f", "#d9a52f", "#6b3d10")
  ),
  flame: rose(
    { points: 4, shape: "wavy", width: 0.26, center: "disc", ring: "band", letters: "cardinal" },
    paint("#fbe3c4", "#a83a26", "#a83a26", "#a83a26", "#4a1414")
  ),
  degrees: rose({ points: 8, width: 0.13, center: "disc", ring: "ticks", letters: "all" }, paint(PAPER, "#17395c")),
  needles: rose({ width: 0.09, overhang: 0.1, ring: "double", letters: "north" }, paint(PAPER, INK)),
  pearls: rose(
    { points: 8, shape: "curved", width: 0.3, center: "circles", ring: "dots" },
    paint("#fff8f4", "#a8506b", "#e9b63a", "#a8506b", "#5e2233")
  ),
  spikes: rose(
    { shape: "curved", width: 0.24, ring: "band", overhang: 0.1, letters: "cardinal" },
    paint("#f2f5f3", "#1d3f43", "#3c7377", "#c98f4a")
  ),
  gilded: rose(
    { shape: "ornate", width: 0.18, center: "circles", ring: "bars", fleur: 0.4 },
    paint("#f0dfae", "#17321f", "#c9a44a", "#17321f")
  ),
  sunburst: rose(
    { shape: "wavy", width: 0.22, center: "circles", ring: "double", overhang: 0.1 },
    paint("#ffffff", "#2f6f9f", "#d8a45a", "#2f6f9f", "#17395c")
  ),
  crosshair: rose(
    { points: 4, width: 0.1, center: "disc", ring: "ticks", letters: "cardinal", "font-family": "Forum" },
    paint(CREAM, "#7a1f1f", "#7a1f1f")
  ),
  engraved: rose(
    {
      points: 8,
      width: 0.33,
      overhang: 0.5,
      smallPoints: 1,
      ring: "bands",
      lines: "dotted",
      fleur: 1,
      hatching: true
    },
    paint("#f2b65a", "#8f9cd0", "#8f9cd0", "#d9534a", "#2b2b3a")
  ),
  star: rose({ points: 8, width: 0.38 }, paint(CREAM, "#5a4630", "#a83a26", INK, "#231b15"))
};
