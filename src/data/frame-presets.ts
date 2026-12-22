// Ready-made frames, each a set of changes to the default style's frame. The light ones come first; most of them are the
// borders shown in https://heredragonsabound.blogspot.com/2019/02/map-borders-part-1.html and the posts after it
import { type FramePreset, frame, line, ornament, pattern, sheet, title } from "./frame-builder";

const INK = "#1a1a1a";
const CREAM = "#f6eedb";

export const FRAME_PRESETS: Record<string, FramePreset> = {
  bars: {},

  // lines
  neatline: frame(sheet(16, "#ffffff"), {
    outer: line("single", 1.5, INK),
    title: title("square", ["#ffffff", INK, "single", 1.5], ["IM Fell English", 22], { show: false, padding: 4 })
  }),
  chamferedLine: frame(
    { margin: 20, corners: "chamfered", cornerSize: 26, matOpacity: 0 },
    {
      outer: line("single", 2, INK),
      title: title("hexagon", ["#ffffff", INK, "single", 2], ["IM Fell English", 22], { padding: 4, shift: -18 })
    }
  ),
  concaveLine: frame(
    { ...sheet(14, CREAM), corners: "scalloped", cornerSize: 14 },
    {
      outer: line("single", 1.5, "#4a3220"),
      title: title("scalloped", [CREAM, "#4a3220", "single", 1.5], ["IM Fell English", 22], { padding: 4 })
    }
  ),
  notchedLines: frame(
    { ...sheet(10, "#ffffff"), corners: "notched", cornerSize: 12 },
    {
      outer: line("double", 5, INK),
      title: title("notched", ["#ffffff", INK, "double", 4], ["Cinzel", 18], { show: false, padding: 5 })
    }
  ),
  tripleLine: frame(sheet(14, "#ffffff"), {
    outer: line("triple", 11, "#333333"),
    title: title("square", ["#ffffff", "#333333", "none", 0], ["Forum", 22], { padding: 2, shift: -14 })
  }),
  nameplate: frame(sheet(28, CREAM), {
    outer: line("thickThin", 5, INK),
    title: title("plaque", ["#fdf6ea", INK, "double", 4.5], ["IM Fell English", 20], {
      position: "bottom-center",
      padding: 5,
      shift: -20
    })
  }),
  plain: frame(
    { margin: 18, spacing: 0, paperOpacity: 0, matOpacity: 0.7 },
    {
      outer: line("thickThin", 9, "#2b2b2b"),
      title: {
        options: { shape: "square", line: "none", padding: 4, shift: -19 },
        attrs: { "font-size": "28px", "letter-spacing": 6 }
      }
    }
  ),
  goldLine: frame(
    { ...sheet(0, "#f3ead2"), spacing: 4 },
    {
      outer: line("single", 7, "#2b2119"),
      inner: line("single", 2, "#b98a2f"),
      title: title(
        "trapezoid",
        ["#2b2119", "#b98a2f", "single", 1.5],
        ["Cinzel", 18],
        { padding: 5, shift: -8 },
        "#e6c678"
      )
    }
  ),
  redLine: frame(
    { ...sheet(12, CREAM), spacing: 3 },
    {
      outer: line("single", 2, INK),
      inner: line("single", 4, "#a3241f"),
      title: title("square", [CREAM, "#a3241f", "single", 2], ["Almendra SC", 24], { show: false, padding: 4 })
    }
  ),
  darkRedLines: frame(
    { ...sheet(0, "#f7f0e4"), spacing: 4 },
    {
      outer: line("single", 8, "#6b1717"),
      inner: line("double", 5, "#6b1717"),
      title: title("oval", ["#6b1717", "#f1d9b5", "single", 1], ["Cinzel", 18], { padding: 6 }, "#f7e6c8")
    }
  ),
  offsetLines: frame(
    { ...sheet(10, "#ffffff"), corners: "notched", cornerSize: 20 },
    {
      outer: line("thinThickThin", 14, INK),
      title: title("notched", ["#ffffff", INK, "thinThickThin", 7], ["Cinzel", 18], { show: false, padding: 5 })
    }
  ),
  crossedLines: frame(
    { ...sheet(10, "#f1ecdd"), spacing: 12, corners: "crossed", cornerSize: 34 },
    {
      outer: line("double", 6, "#4a3526"),
      inner: line("double", 6, "#4a3526"),
      title: title("notched", ["#f1ecdd", "#4a3526", "double", 5], ["Cinzel", 18], { padding: 6 })
    }
  ),
  goldTube: frame(
    { ...sheet(6, "#141a30"), paperOpacity: 0 },
    {
      band: pattern("plain", 10, 1, { ground: "#a08c56" }, { shading: 0.75 }),
      title: title("oval", ["#1c2440", "#a08c56", "thickThin", 5], ["Cinzel", 18], { padding: 6 }, "#e3d5a6")
    }
  ),
  torn: frame(
    { margin: 6, mat: "#f4f1ea", paperOpacity: 0 },
    {
      outer: line("torn", 16, "#2a211b"),
      title: title("scroll", ["#f4f1ea", "#2a211b", "single", 1.5], ["Metamorphous", 20], { padding: 6 })
    }
  ),

  // scales
  checks: frame(sheet(10, "#ffffff"), {
    outer: line("single", 1.5, INK),
    band: pattern("checks", 7, 1.4, { fill: INK, line: INK, weight: 0.8, ground: "#ffffff" }),
    title: title("square", ["#ffffff", INK, "single", 1.5], ["IM Fell English", 22], { show: false, padding: 4 })
  }),
  redScale: frame(
    { ...sheet(14, "#f5efe0"), spacing: 2 },
    {
      outer: line("single", 1, "#9c2b20"),
      band: pattern("bars", 5, 7, { fill: "#9c2b20", line: "#9c2b20", ground: "#f5efe0" }),
      inner: line("single", 1, "#9c2b20"),
      title: title("lines", ["#f5efe0", "#9c2b20", "double", 4], ["IM Fell English", 22], { padding: 4 })
    }
  ),
  coloredScale: frame(sheet(10, CREAM), {
    outer: line("single", 1, "#3a2a1e"),
    band: pattern("coloredBars", 7, 3.4, {
      fill: "#3a2a1e",
      accent: "#a83a26",
      line: "#3a2a1e",
      weight: 0.8,
      ground: "#f3e3bd"
    }),
    title: title("square", [CREAM, "#3a2a1e", "thickThin", 4], ["Almendra SC", 24], {
      padding: 4,
      position: "top-left"
    })
  }),
  runeScale: frame(
    { ...sheet(0, "#f3ead6"), spacing: 4 },
    {
      outer: line("single", 7, "#231b15"),
      trim: pattern(
        "bars",
        4,
        4,
        { fill: "#231b15", line: "#231b15", weight: 0.8, ground: "#f3ead6" },
        { sides: "outer" }
      ),
      band: pattern("runes", 15, 1, { line: "#231b15", weight: 1.3 }),
      scale: pattern("bars", 4, 10, { fill: "#231b15", line: "#231b15", weight: 0.8, ground: "#f3ead6" }),
      title: title("hexagon", ["#f3ead6", "#231b15", "thickThin", 6], ["Metamorphous", 20], { padding: 6 })
    }
  ),
  thinRunes: frame(
    { ...sheet(8, "#f0e3c4"), spacing: 2 },
    {
      outer: line("single", 1, "#7a6a4c"),
      band: pattern("runes", 14, 1, { line: "#7a6a4c", weight: 1.1 }),
      inner: line("single", 3, "#d9b773"),
      title: title("square", ["#f0e3c4", "#7a6a4c", "single", 1.5], ["Metamorphous", 20], { show: false, padding: 6 })
    }
  ),

  // engraved bands
  patches: frame(sheet(10, "#fbf8ef"), {
    outer: line("single", 2, INK),
    band: pattern("patches", 11, 1, { line: INK, weight: 0.7, ground: "#fbf8ef" }),
    title: title("lines", ["#fbf8ef", INK, "single", 1.5], ["IM Fell English", 22], { padding: 4 })
  }),
  crosshatch: frame(
    { ...sheet(10, "#ffffff"), spacing: 3, corners: "notched", cornerSize: 24 },
    {
      outer: line("single", 1.5, INK),
      band: pattern("crosshatch", 9, 1, { line: INK, weight: 0.7, ground: "#ffffff" }),
      inner: line("single", 1.5, INK),
      title: title("notched", ["#ffffff", INK, "double", 4], ["IM Fell English", 22], { padding: 4 })
    }
  ),

  // boxes, pearls and diamonds
  squaresDiamonds: frame(sheet(6, "#ffffff"), {
    band: pattern("squaresDiamonds", 13, 1, { fill: "#9a9a9a", accent: "#9a9a9a", ground: "#0d0d0d" }),
    title: title(
      "square",
      ["#0d0d0d", "#9a9a9a", "single", 1.5],
      ["Cinzel", 18],
      { show: false, padding: 6 },
      "#dddddd"
    )
  }),
  pearls: frame(
    { ...sheet(8, "#ffffff"), spacing: 2 },
    {
      outer: line("single", 1.5, INK),
      band: pattern("dots", 12, 1, { fill: "#f4f4f4", ground: "#6f6f6f" }, { shading: 0.6 }),
      inner: line("single", 1.5, INK),
      title: title("oval", ["#6f6f6f", INK, "single", 1.5], ["Forum", 22], { padding: 5 }, "#ffffff")
    }
  ),
  squaresPearls: frame(
    { ...sheet(6, "#efe3d6"), spacing: 2 },
    {
      outer: line("double", 4, INK),
      band: pattern(
        "squaresPearls",
        12,
        1,
        { fill: "#efe3d6", accent: "#cfc8bf", ground: "#0f0d0c" },
        { shading: 0.25 }
      ),
      inner: line("double", 4, INK),
      title: title(
        "square",
        ["#0f0d0c", "#efe3d6", "double", 4],
        ["IM Fell English", 22],
        { padding: 6, position: "bottom-center" },
        "#efe3d6"
      )
    }
  ),
  pinkPearls: frame(
    { ...sheet(6, "#ffffff"), corners: "notched", cornerSize: 22 },
    {
      band: pattern("squaresPearls", 13, 1, { fill: "#f7e7c6", accent: "#eba9a0", ground: "#111111" }),
      inner: line("single", 1.5, "#111111"),
      title: title(
        "notched",
        ["#111111", "#eba9a0", "single", 1.5],
        ["Forum", 20],
        { show: false, padding: 6 },
        "#f7e7c6"
      )
    }
  ),
  squaresOvals: frame(sheet(8, "#ffffff"), {
    outer: line("single", 1.5, INK),
    band: pattern("squaresOvals", 13, 1, { fill: "#d9d2c3", accent: "#e9b87e", ground: "#1c1713" }, { shading: 0.5 }),
    inner: line("single", 1.5, INK),
    title: title("oval", ["#1c1713", "#e9b87e", "single", 1.5], ["Forum", 22], { padding: 5 }, "#f3dcb8")
  }),
  squaresBars: frame(sheet(8, "#ffffff"), {
    outer: line("single", 1.5, INK),
    band: pattern("squaresBars", 10, 1, { fill: INK, accent: "#e8e8e8", line: INK, weight: 0.8, ground: "#ffffff" }),
    inner: line("single", 1.5, INK),
    title: title("square", ["#ffffff", INK, "double", 4], ["Cinzel", 18], { show: false, padding: 5 })
  }),
  framedDiamonds: frame(
    { ...sheet(8, "#ffffff"), corners: "notched", cornerSize: 24 },
    {
      outer: line("single", 1.5, "#111111"),
      band: pattern("framedDiamonds", 13, 1, { fill: "#ffffff", accent: "#7fd3df", ground: "#111111" }),
      inner: line("single", 1.5, "#111111"),
      title: title("notched", ["#111111", "#7fd3df", "single", 1.5], ["Forum", 20], { padding: 6 }, "#ffffff")
    }
  ),
  targets: frame(
    { ...sheet(6, "#ffffff"), corners: "notched", cornerSize: 24 },
    {
      band: pattern("targets", 14, 1, { fill: "#ffffff", accent: "#5cc4d6", ground: "#8f1d1d" }),
      inner: line("single", 2, "#8f1d1d"),
      title: title("notched", ["#8f1d1d", "#ffffff", "single", 1.5], ["Forum", 20], { padding: 6 }, "#ffffff")
    }
  ),
  dotsSquares: frame(
    { ...sheet(8, "#ffffff"), spacing: 3 },
    {
      outer: line("double", 4, INK),
      band: pattern("dotsSquares", 9, 1, { fill: INK, accent: "#a83a26" }),
      inner: line("double", 4, INK),
      scale: pattern("coloredBars", 5, 3, { fill: INK, accent: "#a83a26", line: INK, weight: 0.7, ground: "#f3e3bd" }),
      title: title("square", ["#ffffff", INK, "double", 4], ["Forum", 22], { show: false, padding: 5 })
    }
  ),
  curls: frame(sheet(6, "#d9b98c"), {
    outer: line("single", 1.5, "#2b1d12"),
    band: pattern("curls", 18, 1, { fill: "#d9b98c", accent: "#3f7a63", line: "#2b1d12", ground: "#8a6344" }),
    inner: line("single", 1.5, "#2b1d12"),
    title: title("bracket", ["#d9b98c", "#2b1d12", "single", 1.5], ["Almendra SC", 24], { padding: 6 })
  }),
  spindles: frame(
    { margin: 4, spacing: 0, paper: "#ffffff", mat: "#ffffff" },
    {
      outer: line("torn", 16, INK),
      band: pattern("spindles", 9, 1, { fill: "#ffffff", ground: "#111111" }),
      title: title("banner", ["#111111", "#ffffff", "single", 1], ["IM Fell English", 22], { padding: 5 }, "#ffffff")
    }
  ),
  arrowheads: frame(
    { ...sheet(8, "#b9c2c6"), spacing: 5 },
    {
      band: pattern("arrowheads", 13, 1, { fill: "#7c1d17" }),
      scale: pattern("bars", 5, 4, { fill: "#7c1d17", line: "#7c1d17", weight: 0.8, ground: "#e6e3dc" }),
      title: title("lines", ["#e6e3dc", "#7c1d17", "single", 1.5], ["Metamorphous", 18], { padding: 5 })
    }
  ),
  trianglesCircles: frame(
    { ...sheet(0, "#c9bfa6"), spacing: 2 },
    {
      outer: line("single", 1.5, "#2b2620"),
      trim: pattern("circles", 5, 1, { fill: "#c9bfa6", line: "#2b2620", weight: 0.8 }, { sides: "outer" }),
      band: pattern("trianglesCircles", 17, 1, {
        fill: "#e4dcc6",
        accent: "#8f836a",
        line: "#2b2620",
        weight: 0.8,
        ground: "#c9bfa6"
      }),
      scale: pattern("swags", 7, 1, { line: "#2b2620", weight: 0.9 }),
      title: title("bracket", ["#c9bfa6", "#2b2620", "triple", 6], ["Metamorphous", 20], { padding: 6 })
    }
  ),

  // lace
  lace: frame(
    { ...sheet(8, "#ffffff"), spacing: 0 },
    {
      trim: pattern("lace", 7, 1.3, { fill: "#ffffff", line: "#111111", weight: 0.8 }, { sides: "outer" }),
      band: pattern("targets", 13, 1, { fill: "#f6efe0", accent: "#7fb8c4", ground: "#0d0d0d" }),
      title: title("scalloped", ["#0d0d0d", "#f6efe0", "single", 1], ["Forum", 20], { padding: 6 }, "#ffffff")
    }
  ),

  // sky and flowers
  phases: frame(
    { margin: 6, spacing: 2, paper: "#111a38", mat: "#111a38" },
    {
      outer: line("single", 1, "#d8c98a"),
      trim: pattern("crosses", 4, 1.4, { fill: "#d8c98a" }),
      band: pattern("phases", 13, 1.2, { fill: "#d8c98a", accent: "#f3eccf", line: "#f3eccf", weight: 0.6 }),
      inner: line("single", 1, "#d8c98a"),
      title: title("oval", ["#111a38", "#d8c98a", "double", 4], ["Metamorphous", 18], { padding: 6 }, "#f3eccf")
    }
  ),
  moons: frame(sheet(8, "#ffffff"), {
    outer: line("single", 1.5, "#1b2450"),
    band: pattern("moons", 13, 1.1, { fill: "#ffffff", accent: "#ffe08a", ground: "#1b2450" }),
    inner: line("single", 1.5, "#1b2450"),
    title: title(
      "round",
      ["#1b2450", "#ffe08a", "single", 1.5],
      ["Metamorphous", 18],
      { show: false, padding: 6 },
      "#ffffff"
    )
  }),
  starsCircles: frame(sheet(8, "#ffffff"), {
    band: pattern("starsCircles", 14, 1, { fill: "#ffffff", accent: "#e2b23c", ground: "#1c1713" }),
    inner: line("single", 1.5, "#1c1713"),
    title: title("square", ["#1c1713", "#e2b23c", "single", 1.5], ["Forum", 20], { show: false, padding: 6 }, "#ffffff")
  }),
  suns: frame(
    { ...sheet(8, "#fffaf0"), spacing: 3 },
    {
      outer: line("single", 1.5, "#8a5a12"),
      band: pattern("suns", 11, 1.3, { fill: "#d08a1d" }),
      inner: line("single", 1.5, "#8a5a12"),
      title: title("ribbon", ["#fffaf0", "#8a5a12", "double", 4], ["Forum", 22], { padding: 5 })
    }
  ),
  snowflakes: frame(
    { ...sheet(8, "#ffffff"), corners: "chamfered", cornerSize: 26 },
    {
      outer: line("single", 1.5, "#2f5d86"),
      band: pattern("snowflakes", 14, 1, { line: "#ffffff", weight: 1.1, ground: "#5b92bd" }),
      inner: line("single", 1.5, "#2f5d86"),
      title: title("hexagon", ["#5b92bd", "#2f5d86", "single", 1.5], ["Forum", 22], { padding: 5 }, "#ffffff")
    }
  ),
  squaresFlowers: frame(
    { ...sheet(6, "#ffffff"), spacing: 2 },
    {
      band: pattern("squaresFlowers", 14, 1, { fill: "#f3e3c3", accent: "#d9822b", ground: "#0f0d0c" }),
      inner: line("single", 1.5, "#0f0d0c"),
      title: title(
        "square",
        ["#0f0d0c", "#f3e3c3", "single", 1.5],
        ["Almendra SC", 22],
        { show: false, padding: 5 },
        "#f3e3c3"
      )
    }
  ),
  flowersStars: frame(
    { ...sheet(8, "#fffaf4"), spacing: 2, corners: "round", cornerSize: 26 },
    {
      outer: line("single", 1.5, "#4c6b3c"),
      band: pattern("flowersStars", 14, 1, { fill: "#d46a8c", accent: "#e9b63a" }),
      inner: line("single", 1.5, "#4c6b3c"),
      title: title("ribbon", ["#fffaf4", "#4c6b3c", "single", 1.5], ["Satisfy", 24], {
        padding: 5,
        position: "bottom-center"
      })
    }
  ),
  blueKey: frame(
    { ...sheet(8, "#ffffff"), spacing: 2 },
    {
      outer: line("single", 1.5, "#1d3b6e"),
      band: pattern("key", 12, 1, { fill: "#1d3b6e" }),
      inner: line("single", 1.5, "#1d3b6e"),
      title: title("hexagon", ["#ffffff", "#1d3b6e", "double", 4], ["Cinzel", 18], { padding: 6 })
    }
  ),
  bronzeScroll: frame(
    { ...sheet(15, "#7a5526"), spacing: 1 },
    {
      outer: line("single", 1, "#3a240d"),
      band: pattern("scroll", 13, 1, { fill: "#8a3f1c", line: "#3a240d", weight: 0.6, ground: "#d9b36a" }),
      inner: line("single", 1, "#3a240d"),
      scale: pattern("bars", 4, 8, { fill: "#8a3f1c", line: "#3a240d", weight: 0.7, ground: "#d9b36a" }),
      title: title("ribbon", ["#d9b36a", "#3a240d", "single", 1.5], ["Almendra SC", 24], { padding: 5 })
    }
  ),

  // knotwork
  weave: frame(sheet(10, "#ece0c6"), {
    band: pattern("weave", 13, 1, { fill: "#d9c49a", line: "#3d3020", weight: 0.9, ground: "#5a4630" }),
    title: title("square", ["#ece0c6", "#3d3020", "single", 1.5], ["Uncial Antiqua", 20], { show: false, padding: 6 })
  }),
  knots: frame(
    { ...sheet(6, "#ffffff"), spacing: 3 },
    {
      outer: line("single", 1.5, "#111111"),
      band: pattern("knots", 15, 1, { fill: "#f0a5ae", line: "#111111", weight: 0.9 }),
      inner: line("single", 1.5, "#111111"),
      title: title("round", ["#ffffff", "#111111", "double", 4], ["Uncial Antiqua", 20], { show: false, padding: 6 })
    }
  ),
  goldKnots: frame(
    { margin: 4, spacing: 0, paper: "#17321f", mat: "#17321f" },
    {
      outer: line("single", 2, "#c9a44a"),
      band: pattern("knots", 18, 1, { fill: "#e0bb58", line: "#0d1c12", ground: "#17321f" }, { shading: 0.35 }),
      inner: line("single", 2, "#c9a44a"),
      title: title("round", ["#17321f", "#c9a44a", "double", 4], ["Uncial Antiqua", 20], { padding: 6 }, "#f0dfae")
    }
  ),
  knotPanels: frame(sheet(8, "#ffffff"), {
    band: pattern("knotPanels", 16, 1, { fill: "#8fd0dc", line: "#0d0d0d", weight: 0.7, ground: "#0d0d0d" }),
    title: title(
      "square",
      ["#0d0d0d", "#8fd0dc", "single", 1.5],
      ["Uncial Antiqua", 20],
      { show: false, padding: 6 },
      "#ffffff"
    )
  }),
  ropeBraid: frame(
    { ...sheet(6, "#efe2c2"), spacing: 0 },
    {
      trim: pattern("rope", 5, 1.3, { fill: "#cfae74", line: "#4b3518", weight: 0.8 }),
      band: pattern("braid", 13, 1.1, { fill: "#e3c88e", line: "#4b3518", weight: 0.9, ground: "#8a6a3b" }),
      scale: pattern("bars", 4, 4, { fill: "#4b3518", line: "#4b3518", weight: 0.7, ground: "#efe2c2" }),
      title: title("scroll", ["#efe2c2", "#4b3518", "double", 4], ["Almendra SC", 24], { padding: 5 })
    }
  ),

  // corner boxes
  boxedLine: frame(sheet(20, "#ffffff"), {
    outer: line("single", 1.5, INK),
    corners: ornament("weave", 2.4, { fill: "#ffffff", line: INK, ground: "#ffffff" }, "square"),
    title: title("square", ["#ffffff", INK, "single", 1.5], ["Uncial Antiqua", 18], { show: false, padding: 5 })
  }),
  doubleBox: frame(
    { ...sheet(16, "#ffffff"), spacing: 4 },
    {
      outer: line("double", 7, INK),
      corners: ornament("diamond", 3, { fill: "#ffffff", line: INK, weight: 1.5, ground: "#ffffff" }, "square"),
      title: title("square", ["#ffffff", INK, "double", 5], ["Cinzel", 18], { show: false, padding: 6 })
    }
  ),

  // rich ones
  ticks: frame(
    { ...sheet(10, "#fbf8ee"), spacing: 2 },
    {
      outer: line("single", 1, "#1a1a1a"),
      trim: pattern("ticks", 11, 1, { fill: "#222222", line: "#222222", weight: 0.8 }, { sides: "inner" }),
      band: pattern("checks", 9, 1.6, { fill: "#222222", line: "#1a1a1a", ground: "#ffffff" }),
      inner: line("single", 1, "#1a1a1a"),
      title: title("square", ["#ffffff", "#1a1a1a", "single", 1], ["Almendra SC", 26], { position: "top-left" })
    }
  ),
  key: frame(
    { margin: 0, spacing: 3, paper: "#e9d5ac", paperOpacity: 1 },
    {
      outer: line("thickThin", 8, "#4a2c17"),
      band: pattern("key", 20, 1, { fill: "#7d3b22" }),
      inner: line("thinThick", 8, "#4a2c17"),
      corners: ornament("flower", 1, { fill: "#7d3b22", line: "#4a2c17", ground: "#e9d5ac" }, "square"),
      title: title("notched", ["#e9d5ac", "#4a2c17", "thickThin", 5], ["Cinzel", 26, 3])
    }
  ),
  braid: frame(
    { margin: 0, spacing: 3, paper: "#f1e6cb" },
    {
      outer: line("single", 5, "#23402f"),
      band: pattern("braid", 26, 1.1, { fill: "#d9a441", line: "#2a2013", weight: 1.2, ground: "#23402f" }),
      inner: line("single", 3, "#23402f"),
      title: title("round", ["#23402f", "#d9a441", "double", 6], ["Uncial Antiqua", 26], {}, "#f1e6cb")
    }
  ),
  laurel: frame(
    { ...sheet(8, "#fbf6e6"), spacing: 4, corners: "scalloped", cornerSize: 46 },
    {
      outer: line("double", 5, "#8a6d1f"),
      band: pattern("laurel", 18, 1, { fill: "#5f7d3a", line: "#33471c", weight: 0.6 }),
      inner: line("single", 1.5, "#8a6d1f"),
      title: title("ribbon", ["#fbf6e6", "#8a6d1f", "single", 1.5], ["Great Vibes", 32], {}, "#33471c")
    }
  ),
  scroll: frame(
    { margin: 0, spacing: 0, corners: "notched", cornerSize: 62, paper: "#f4efe2", mat: "#17395c" },
    {
      trim: pattern("rope", 8, 1.3, { fill: "#d8b67a", line: "#5b3d1c" }),
      band: pattern("scroll", 22, 1.1, { fill: "#2f6f9f", ground: "#f4efe2" }),
      corners: ornament("star", 1.35, { fill: "#d8b67a", line: "#f4efe2", ground: "#ffffff" }),
      title: title("ribbon", ["#f4efe2", "#17395c", "single", 2], ["Pirata One", 32])
    }
  ),
  diamonds: frame(
    { ...sheet(0, "#5c1a1b"), spacing: 0 },
    {
      outer: line("thickThin", 10, "#d4af37"),
      trim: pattern("beads", 8, 1, { fill: "#d4af37", line: "#6b4e0e", weight: 0.8, ground: "#3a0f10" }),
      band: pattern("diamonds", 22, 1.2, { fill: "#d4af37", line: "#6b4e0e", ground: "#5c1a1b" }),
      inner: line("single", 3, "#d4af37"),
      title: title("scalloped", ["#5c1a1b", "#d4af37", "thickThin", 6], ["Almendra SC", 28], {}, "#f2dc94")
    },
    { filter: "url(#dropShadow05)" }
  ),
  stars: frame(
    { margin: 10, spacing: 2, corners: "round", cornerSize: 90, paper: "#141a3a", mat: "#0b0f26" },
    {
      outer: line("double", 5, "#c9b36a"),
      band: pattern("stars", 16, 2, { fill: "#e8d48b", ground: "#141a3a" }),
      inner: line("single", 1.5, "#c9b36a"),
      title: title("round", ["#141a3a", "#c9b36a", "double", 5], ["Metamorphous", 22], {}, "#e8d48b")
    }
  ),
  runes: frame(
    { margin: 0, spacing: 0, corners: "chamfered", cornerSize: 60, paper: "#4b4a47", mat: "#2d2c2a" },
    {
      outer: line("single", 4, "#1f1e1d"),
      trim: pattern("triangles", 7, 1.6, { fill: "#8d8a83", line: "#1f1e1d", ground: "#33322f" }),
      band: pattern("runes", 24, 1, { fill: "#e7d9b0", line: "#e7d9b0", weight: 1.8, ground: "#4b4a47" }),
      inner: line("single", 4, "#1f1e1d"),
      title: title("chamfered", ["#4b4a47", "#1f1e1d", "single", 4], ["Metal Mania", 30], {}, "#e7d9b0")
    }
  ),
  flowers: frame(
    { margin: 0, spacing: 0, paperOpacity: 0, matOpacity: 0 },
    {
      outer: line("single", 8, "#7b2d43"),
      trim: pattern("scallops", 11, 1, { fill: "#fff8f4", line: "#7b2d43" }, { sides: "inner" }),
      band: pattern("flowers", 18, 1, { fill: "#c4607d", line: "#7b2d43", weight: 0.8, ground: "#fff8f4" }),
      title: title("scalloped", ["#fff8f4", "#7b2d43", "double", 5], ["Satisfy", 28])
    }
  ),
  flourish: frame(
    { margin: 16, spacing: 4, paperOpacity: 0, matOpacity: 0 },
    {
      outer: line("single", 2.5, "#3b2a1a"),
      inner: line("single", 1, "#3b2a1a"),
      corners: ornament("flourish", 10, { line: "#3b2a1a", weight: 2, ground: "#ffffff" }, "square"),
      title: title("none", ["#ffffff", "#1a1a1a", "double", 5], ["Great Vibes", 46], {}, "#3b2a1a")
    }
  ),
  chevrons: frame(
    { margin: 12, spacing: 5, corners: "chamfered", cornerSize: 46, paperOpacity: 0, mat: "#05070f" },
    {
      outer: line("single", 1.5, "#19e3ff"),
      trim: pattern("ticks", 6, 3, { fill: "#ff2bd6", line: "#ff2bd6" }, { sides: "inner" }),
      band: pattern("chevrons", 8, 1.4, { fill: "#19e3ff", ground: "#05070f" }, { groundOpacity: 0.8 }),
      title: title("hexagon", ["#05070f", "#19e3ff", "single", 1.5], ["Orbitron", 20, 4])
    }
  )
};
