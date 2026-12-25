// Ready-made frames, one of each idea: a new one has to differ from all in its pattern, not in colors alone. Many are the
// borders shown in https://heredragonsabound.blogspot.com/2019/02/map-borders-part-1.html and the posts after it
import type { FrameStyle } from "@/types/styles";
import { frame, line, ornament, pattern, sheet, title } from "./frame-builder";

const WHITE = "#ffffff";
const INK = "#1a1a1a";
const CREAM = "#f6eedb";

export const FRAME_PRESETS: Record<string, FrameStyle> = {
  // lines
  neatline: frame(sheet(16, WHITE), { outer: line("single", 1.5, INK) }),
  boxedLine: frame(sheet(15, WHITE), {
    outer: line("single", 1.5, INK),
    corners: ornament("weave", 2.4, { fill: WHITE, line: INK, ground: WHITE }, "square"),
    title: title("square", [WHITE, INK, "double", 5], ["Amarante", 24], { shift: 14 }, "#242424")
  }),
  chamferedLine: frame(
    { margin: 22, corners: "chamfered", cornerSize: 26, matOpacity: 0 },
    {
      outer: line("single", 2, INK),
      title: title("hexagon", ["#b4d5db", INK, "single", 2], ["IM Fell English", 20], {
        position: "top-center",
        padding: 3.5,
        shift: -17
      })
    }
  ),
  concaveLine: frame(
    { ...sheet(14, CREAM), corners: "scalloped", cornerSize: 20 },
    {
      outer: line("single", 1.5, "#4a3220"),
      title: title("scalloped", [CREAM, "#4a3220", "single", 1.5], ["IM Fell English", 22], { padding: 4, shift: -17 })
    }
  ),
  thickThin: frame(
    { margin: 14, spacing: 0, paperOpacity: 0, matOpacity: 0.7 },
    {
      outer: line("thickThin", 6, "#2b2b2b"),
      title: title(
        "scalloped",
        [WHITE, "#4a3220", "single", 1.5],
        ["Arima Madurai", 22],
        { position: "top-center", padding: 4, shift: 14, backgroundOpacity: 0.65 },
        "#1a1919"
      )
    }
  ),
  nameplate: frame(sheet(28, CREAM), {
    outer: line("triple", 8, INK),
    title: title("plaque", ["#fdf6ea", INK, "double", 4.5], ["IM Fell English", 20], {
      padding: 5,
      shift: -20
    })
  }),
  crossedLines: frame(
    { ...sheet(6, "#dfd7c9"), spacing: 8, corners: "crossed", cornerSize: 35 },
    {
      outer: line("double", 6, "#4a3526"),
      inner: line("double", 6, "#4a3526"),
      title: title("notched", ["#eae5dc", "#4a3526", "double", 5], ["Cinzel", 22], {
        position: "top-center",
        shift: 17
      })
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
  goldTube: frame(
    { ...sheet(16, "#141a30"), corners: "scalloped", paperOpacity: 0 },
    {
      band: pattern("plain", 10, 1, { ground: "#a08c56" }, { shading: 0.75 }),
      corners: ornament("sun", 3.2, { fill: "#bbab86", line: INK, weight: 0.7 }),
      title: title("oval", ["#1c2440", "#a08c56", "thickThin", 5], ["Eagle Lake", 26, 2], { shift: 18 }, "#e3d5a6")
    }
  ),
  torn: frame(
    { margin: 6, mat: "#f4f1ea", paperOpacity: 0 },
    {
      outer: line("torn", 16, "#2a211b"),
      title: title("scroll", ["#f4f1ea", "#2a211b", "single", 1.5], ["Metamorphous", 20])
    }
  ),
  flourish: frame(
    { margin: 16, spacing: 4, paperOpacity: 0, matOpacity: 0 },
    {
      outer: line("single", 2.5, "#3b2a1a"),
      inner: line("single", 1, "#3b2a1a"),
      corners: ornament("flourish", 10, { line: "#3b2a1a", weight: 2 }),
      title: title("none", [WHITE, INK, "none", 0], ["Great Vibes", 46], {}, "#3b2a1a")
    }
  ),

  // scales
  bars: frame(sheet(0, WHITE), {
    outer: line("single", 2, INK),
    band: pattern("bars", 4, 2.5, { fill: INK, line: INK, ground: WHITE }),
    title: title("square", [WHITE, INK, "thinThick", 4], ["Georgia", 20], {
      case: "uppercase",
      position: "top-center",
      padding: 3.5,
      shift: 12
    })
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
  checks: frame(
    { ...sheet(4, "#fffaf4"), corners: "round", cornerSize: 34 },
    {
      band: pattern("checks", 5, 2, { fill: "#000000", line: "#000000", weight: 0.8, ground: WHITE }),
      title: title("oval", [WHITE, "#4a3220", "single", 1.5], ["Georgia", 20], { padding: 3.5, shift: 13 }, "#000000")
    }
  ),
  ticks: frame(sheet(0, WHITE), {
    trim: pattern("ticks", 8, 2, { fill: INK, line: INK, ground: WHITE }, { sides: "inner" }),
    title: title("scalloped", [WHITE, INK, "single", 1], ["Arial", 18], {
      padding: 4,
      shift: 16
    })
  }),
  radar: frame(
    { margin: 8, spacing: 0, corners: "round", cornerSize: 90, paper: "#04070f", mat: "#000000" },
    {
      outer: line("single", 1, "#3a4785"),
      trim: pattern("ticks", 10, 3, { fill: "#7f96f0", line: "#7f96f0", weight: 0.8 }, { sides: "inner" }),
      title: title("lines", ["#04070f", "#7f96f0", "single", 1], ["Courier New", 18, 5], {
        case: "uppercase",
        padding: 4
      })
    }
  ),

  // bands
  patches: frame(sheet(6, "#fbf8ef"), {
    outer: line("single", 2, INK),
    band: pattern("patches", 11, 1, { line: INK, weight: 0.7, ground: "#fbf8ef" })
  }),
  framedDiamonds: frame(
    { ...sheet(8, WHITE), corners: "notched", cornerSize: 24 },
    {
      outer: line("single", 1.5, "#111111"),
      band: pattern("framedDiamonds", 13, 1, { fill: WHITE, accent: "#7fd3df", ground: "#111111" }),
      inner: line("single", 1.5, "#111111"),
      title: title("notched", ["#111111", "#7fd3df", "single", 1.5], ["Forum", 20], {}, WHITE)
    }
  ),
  triangles: frame(
    { ...sheet(0, "#c9bfa6"), spacing: 2 },
    {
      outer: line("single", 1.5, "#2b2620"),
      band: pattern("trianglesCircles", 17, 1, {
        fill: "#e4dcc6",
        accent: "#8f836a",
        line: "#2b2620",
        weight: 0.8,
        ground: "#c9bfa6"
      }),
      inner: line("single", 1.5, "#2b2620"),
      title: title("bracket", ["#c9bfa6", "#2b2620", "triple", 6], ["Metamorphous", 20])
    }
  ),
  key: frame(
    { ...sheet(6, "#f3e4c4"), spacing: 2 },
    {
      outer: line("single", 1.5, "#7d3b22"),
      band: pattern("key", 13, 1, { fill: "#a34a28" }),
      inner: line("single", 1.5, "#7d3b22"),
      title: title("hexagon", ["#f3e4c4", "#7d3b22", "double", 4], ["Cinzel", 20], { case: "uppercase" })
    }
  ),
  waves: frame(
    { ...sheet(8, "#f4efe2"), spacing: 2 },
    {
      outer: line("single", 2, "#17395c"),
      band: pattern("scroll", 14, 1.1, { fill: "#2f6f9f" }),
      inner: line("single", 1, "#17395c"),
      title: title("ribbon", ["#f4efe2", "#17395c", "single", 1.5], ["Pirata One", 26])
    }
  ),
  rope: frame(
    { margin: 10, corners: "round", cornerSize: 30, paperOpacity: 0, mat: "#efe2c2" },
    {
      band: pattern("rope", 9, 1.3, { fill: "#d8b67a", line: "#4b3518", weight: 0.8 }),
      title: title("banner", ["#efe2c2", "#4b3518", "single", 1.5], ["Almendra SC", 24], { padding: 5 })
    }
  ),
  knots: frame(sheet(0, "#d9b98c"), {
    outer: line("single", 1.5, "#2b1d12"),
    band: pattern("knots", 18, 1, { fill: "#d9b98c", line: "#2b1d12", ground: "#8a6344" }),
    inner: line("single", 1.5, "#2b1d12"),
    title: title("bracket", ["#d9b98c", "#2b1d12", "single", 1.5], ["Cinzel", 20], {
      case: "uppercase",
      shift: 28
    })
  }),
  braid: frame(
    { ...sheet(3, "#17321f"), spacing: 0 },
    {
      outer: line("single", 2, "#c9a44a"),
      band: pattern("braid", 15, 1.1, { fill: "#e0bb58", line: "#0d1c12", weight: 0.9, ground: "#17321f" }),
      inner: line("single", 2, "#c9a44a"),
      title: title("round", ["#17321f", "#c9a44a", "double", 4], ["Uncial Antiqua", 20], {}, "#f0dfae")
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
  flowers: frame(
    { ...sheet(8, "#fffaf4"), spacing: 2, corners: "round", cornerSize: 26 },
    {
      outer: line("single", 1.5, "#4c6b3c"),
      band: pattern("flowersStars", 14, 1, { fill: "#d46a8c", accent: "#e9b63a" }),
      inner: line("single", 1.5, "#4c6b3c"),
      title: title("oval", ["#fffaf4", "#4c6b3c", "single", 1.5], ["Satisfy", 24], {
        padding: 5
      })
    }
  ),
  snowflakes: frame(
    { ...sheet(0, WHITE), cornerSize: 26 },
    {
      outer: line("single", 1.5, "#2f5d86"),
      band: pattern("snowflakes", 14, 1, { line: WHITE, weight: 1.1, ground: "#5b92bd" }),
      inner: line("single", 1.5, "#2f5d86"),
      title: title(
        "hexagon",
        ["#5b92bd", "#2f5d86", "single", 1.5],
        ["Forum", 22],
        { case: "uppercase", shift: 22, padding: 5 },
        WHITE
      )
    }
  ),
  moonPhases: frame(
    { ...sheet(6, "#111a38"), spacing: 2 },
    {
      outer: line("single", 1, "#d8c98a"),
      band: pattern("phases", 13, 1.2, { fill: "#d8c98a", accent: "#f3eccf", line: "#f3eccf", weight: 0.6 }),
      inner: line("single", 1, "#d8c98a"),
      title: title("round", ["#111a38", "#d8c98a", "double", 4], ["Metamorphous", 18], {}, "#f3eccf")
    }
  ),
  runes: frame(
    { spacing: 0, corners: "chamfered", cornerSize: 60, paper: "#4b4a47", mat: "#2d2c2a" },
    {
      outer: line("single", 4, "#1f1e1d"),
      trim: pattern("triangles", 7, 1.6, { fill: "#8d8a83", line: "#1f1e1d", ground: "#33322f" }),
      band: pattern("runes", 24, 1, { fill: "#e7d9b0", line: "#e7d9b0", weight: 1.8, ground: "#4b4a47" }),
      inner: line("single", 4, "#1f1e1d"),
      title: title(
        "chamfered",
        ["#4b4a47", "#1f1e1d", "single", 4],
        ["Metal Mania", 32, 3],
        { position: "top-center", shift: -8 },
        "#e7d9b0"
      )
    }
  ),
  chevrons: frame(
    { margin: 12, spacing: 5, corners: "chamfered", cornerSize: 46, paperOpacity: 0, mat: "#05070f" },
    {
      trim: pattern("ticks", 6, 5, { fill: "#ff2bd6", line: "#ff2bd6" }, { sides: "inner" }),
      band: pattern("chevrons", 8, 1.4, { fill: "#19e3ff", ground: "#05070f" }, { groundOpacity: 0.8 }),
      title: title(
        "hexagon",
        ["#05070f", "#ff2ad6", "single", 1.5],
        ["Orbitron", 22, 4],
        { case: "uppercase", position: "top-center", shift: -10 },
        "#19e3ff"
      )
    }
  ),
  tesserae: frame(
    { ...sheet(0, "#f3e8cc"), spacing: 0 },
    {
      outer: line("single", 4, "#5b1a12"),
      trim: pattern("squares", 4.6, 0.46, { fill: "#fbf4e0", line: "#5b1a12", weight: 0.7, ground: "#5b1a12" }),
      band: pattern("tiles", 24, 1, {
        fill: "#8c2a1b",
        accent: "#1c7192",
        line: "#4a2a1c",
        weight: 0.45,
        ground: "#f1dfae"
      }),
      inner: line("single", 3, "#5b1a12"),
      title: title("square", ["#f3e8cc", "#5b1a12", "thickThin", 6], ["Cinzel", 24, 3], {
        case: "uppercase",
        padding: 9,
        shift: 30
      })
    }
  ),
  crowstep: frame(
    { ...sheet(0, "#efe6d2"), spacing: 0 },
    {
      outer: line("single", 3, "#1f1d1b"),
      band: pattern("tilesTriangles", 21, 1, {
        fill: "#1f1d1b",
        accent: "#b5532f",
        line: "#6e6455",
        weight: 0.4,
        ground: "#efe6d2"
      }),
      inner: line("single", 3, "#1f1d1b"),
      title: title("notched", ["#efe6d2", "#1f1d1b", "single", 3], ["Forum", 24, 4], { case: "uppercase", shift: 24 })
    }
  ),
  vine: frame(
    { ...sheet(0, "#f2e2bb"), spacing: 0 },
    {
      outer: line("thickThin", 6, "#b98a2a"),
      band: pattern("vine", 26, 1, {
        fill: "#24508f",
        accent: "#d9a52f",
        line: "#4a2413",
        weight: 0.8,
        ground: "#f2e2bb"
      }),
      inner: line("thinThick", 6, "#b98a2a"),
      title: title(
        "scroll",
        ["#f6ebcc", "#4a2413", "single", 1.5],
        ["UnifrakturMaguntia", 34],
        { padding: 5, shift: 29 },
        "#b3201a"
      )
    }
  ),
  fans: frame(
    { ...sheet(0, "#0f1010"), spacing: 2 },
    {
      outer: line("thickThin", 6, "#d8b25a"),
      band: pattern("fans", 20, 1.1, { fill: "#d8b25a", accent: "#2f8f80", ground: "#0f1010" }),
      inner: line("single", 1.5, "#d8b25a"),
      title: title(
        "hexagon",
        ["#0f1010", "#d8b25a", "double", 5],
        ["Cagliostro", 25, 6],
        { case: "uppercase", padding: 9, shift: 26 },
        "#f4d58a"
      )
    }
  ),
  carpet: frame(
    { ...sheet(0, "#efdfba"), spacing: 0 },
    {
      outer: line("single", 3, "#1f2c55"),
      trim: pattern("triangles", 6, 1.2, { fill: "#efdfba", ground: "#1f2c55" }),
      band: pattern("framedDiamonds", 20, 1.3, {
        fill: "#e3b04b",
        accent: "#efdfba",
        line: "#1f2c55",
        ground: "#8c1d26"
      }),
      inner: line("single", 3, "#1f2c55"),
      title: title(
        "hexagon",
        ["#1f2c55", "#e3b04b", "double", 4],
        ["Almendra SC", 26, 2],
        { padding: 7, shift: 29 },
        "#f6ead0"
      )
    }
  ),
  crossStitch: frame(
    { ...sheet(0, "#f0e6d0") },
    {
      outer: line("single", 1.4, "#b8322f", "4 2.5"),
      band: pattern("crosses", 15, 1, { fill: "#b8322f", ground: "#f0e6d0" }),
      inner: line("single", 1.4, "#b8322f", "4 2.5"),
      title: title("ribbon", ["#b8322f", "#7e1d1c", "single", 1.5], ["Dancing Script", 28], { shift: 22 }, "#fbf5e6")
    }
  ),
  porcelain: frame(sheet(0, "#fdfefe"), {
    outer: line("thickThin", 5, "#1d3f9c"),
    band: pattern("lace", 16, 1.3, { fill: "#1d3f9c", ground: "#fdfefe" }),
    inner: line("double", 4, "#1d3f9c"),
    title: title("scalloped", ["#fdfefe", "#1d3f9c", "double", 4], ["Macondo", 27, 1], { padding: 8, shift: 26 })
  }),
  redSeal: frame(sheet(10, "#f3e8cf"), {
    outer: line("single", 2.5, "#182a40"),
    corners: ornament("weave", 2.2, { fill: "#f8f0dc", line: "#c43a25", ground: "#c43a25" }, "square"),
    title: title(
      "square",
      ["#c43a25", "#f3e8cf", "single", 2],
      ["Kaushan Script", 26],
      { position: "top-right", padding: 8, shift: 13 },
      "#f8f0dc"
    )
  }),
  runestone: frame(
    { ...sheet(0, "#9b9994"), spacing: 0 },
    {
      outer: line("single", 3, "#1a1b1d"),
      band: pattern("runes", 22, 1, { fill: "#a12313", line: "#a12313", weight: 1.5, ground: "#b9b6b0" }),
      inner: line("single", 3, "#1a1b1d"),
      title: title(
        "chamfered",
        ["#b9b6b0", "#1a1b1d", "single", 3],
        ["Kelly Slab", 28, 4],
        { case: "uppercase", padding: 8, shift: 24 },
        "#8f1a0c"
      )
    }
  )
};
