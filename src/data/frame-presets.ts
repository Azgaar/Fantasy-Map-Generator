// Ready-made frames, each a set of changes to the default style's frame. They go by the name of their motif or ornament
import type { StylesData } from "@/types/styles";

type DeepPartial<T> = T extends object ? { [K in keyof T]?: DeepPartial<T[K]> } : T;
type FramePreset = DeepPartial<StylesData["frame"]>;

const NO_PATTERN = { options: { motif: "none" } } as const;
const NO_LINE = { options: { type: "none" } } as const;

export const FRAME_PRESETS: Record<string, FramePreset> = {
  bars: {},
  plain: {
    options: { margin: 18, spacing: 0, paperOpacity: 0, matOpacity: 0.7 },
    groups: {
      outer: { attrs: { stroke: "#2b2b2b" }, options: { type: "thickThin", width: 9 } },
      band: NO_PATTERN,
      inner: NO_LINE,
      title: {
        options: { shape: "square", line: "none", padding: 4 },
        attrs: { "font-size": "28px", "letter-spacing": 6 }
      }
    }
  },
  ticks: {
    options: { margin: 10, spacing: 2, paper: "#fbf8ee", mat: "#fbf8ee" },
    groups: {
      outer: { options: { type: "single", width: 1 } },
      trim: {
        attrs: { fill: "#222222", stroke: "#222222", "stroke-width": 0.8 },
        options: { motif: "ticks", width: 11, length: 1, sides: "inner", groundOpacity: 0 }
      },
      band: { attrs: { fill: "#222222" }, options: { motif: "checks", width: 9, length: 1.6 } },
      inner: { options: { type: "single", width: 1 } },
      title: { options: { shape: "square", line: "single", lineWidth: 1, position: "top-left", shift: 60 } }
    }
  },
  key: {
    options: { margin: 0, spacing: 3, paper: "#e9d5ac", paperOpacity: 1 },
    groups: {
      outer: { attrs: { stroke: "#4a2c17" }, options: { type: "thickThin", width: 8 } },
      band: {
        attrs: { fill: "#7d3b22", stroke: null, "stroke-width": 0 },
        options: { motif: "key", width: 20, length: 1, ground: "#e9d5ac", groundOpacity: 0 }
      },
      inner: { attrs: { stroke: "#4a2c17" }, options: { type: "thinThick", width: 8 } },
      corners: {
        attrs: { fill: "#7d3b22", stroke: "#4a2c17", "stroke-width": 1 },
        options: { ornament: "flower", size: 1, plate: "square", ground: "#e9d5ac" }
      },
      title: {
        options: { shape: "notched", background: "#e9d5ac", lineColor: "#4a2c17", line: "thickThin", lineWidth: 5 },
        attrs: { "font-family": "Cinzel", fill: "#4a2c17", "letter-spacing": 3 }
      }
    }
  },
  braid: {
    options: { margin: 0, spacing: 3, paper: "#f1e6cb" },
    groups: {
      outer: { attrs: { stroke: "#23402f" }, options: { type: "single", width: 5 } },
      band: {
        attrs: { fill: "#d9a441", stroke: "#2a2013", "stroke-width": 1.2 },
        options: { motif: "braid", width: 26, length: 1.1, ground: "#23402f", groundOpacity: 1 }
      },
      inner: { attrs: { stroke: "#23402f" }, options: { type: "single", width: 3 } },
      corners: {
        attrs: { fill: "#d9a441", stroke: "#2a2013", "stroke-width": 1.2 },
        options: { ornament: "knot", size: 1.35, plate: "square", ground: "#23402f" }
      },
      title: {
        options: { shape: "round", background: "#23402f", lineColor: "#d9a441", line: "double", lineWidth: 6 },
        attrs: { "font-family": "Uncial Antiqua", fill: "#f1e6cb" }
      }
    }
  },
  laurel: {
    options: { margin: 8, spacing: 4, corners: "scalloped", cornerSize: 46, paper: "#fbf6e6", mat: "#fbf6e6" },
    groups: {
      outer: { attrs: { stroke: "#8a6d1f" }, options: { type: "double", width: 5 } },
      band: {
        attrs: { fill: "#5f7d3a", stroke: "#33471c", "stroke-width": 0.6 },
        options: { motif: "laurel", width: 18, length: 1, groundOpacity: 0 }
      },
      inner: { attrs: { stroke: "#8a6d1f" }, options: { type: "single", width: 1.5 } },
      corners: {
        attrs: { fill: "#c9a227", stroke: "#8a6d1f", "stroke-width": 1 },
        options: { ornament: "flower", size: 0.95, plate: "none" }
      },
      title: {
        options: { shape: "ribbon", background: "#fbf6e6", lineColor: "#8a6d1f", line: "single", lineWidth: 1.5 },
        attrs: { "font-family": "Great Vibes", fill: "#33471c", "font-size": "32px" }
      }
    }
  },
  scroll: {
    options: { margin: 0, spacing: 0, corners: "notched", cornerSize: 62, paper: "#f4efe2", mat: "#17395c" },
    groups: {
      outer: NO_LINE,
      trim: {
        attrs: { fill: "#d8b67a", stroke: "#5b3d1c", "stroke-width": 1 },
        options: { motif: "rope", width: 8, length: 1.3, sides: "both", groundOpacity: 0 }
      },
      band: {
        attrs: { fill: "#2f6f9f", stroke: null, "stroke-width": 0 },
        options: { motif: "scroll", width: 22, length: 1.1, ground: "#f4efe2", groundOpacity: 1 }
      },
      inner: NO_LINE,
      corners: {
        attrs: { fill: "#d8b67a", stroke: "#f4efe2", "stroke-width": 1 },
        options: { ornament: "star", size: 1.35, plate: "none" }
      },
      title: {
        options: { shape: "ribbon", background: "#f4efe2", lineColor: "#17395c", line: "single", lineWidth: 2 },
        attrs: { "font-family": "Pirata One", fill: "#17395c", "font-size": "32px" }
      }
    }
  },
  diamonds: {
    attrs: { filter: "url(#dropShadow05)" },
    options: { margin: 0, spacing: 0, paper: "#5c1a1b", mat: "#5c1a1b" },
    groups: {
      outer: { attrs: { stroke: "#d4af37" }, options: { type: "thickThin", width: 10 } },
      trim: {
        attrs: { fill: "#d4af37", stroke: "#6b4e0e", "stroke-width": 0.8 },
        options: { motif: "beads", width: 8, length: 1, sides: "both", ground: "#3a0f10", groundOpacity: 1 }
      },
      band: {
        attrs: { fill: "#d4af37", stroke: "#6b4e0e", "stroke-width": 1 },
        options: { motif: "diamonds", width: 22, length: 1.2, ground: "#5c1a1b", groundOpacity: 1 }
      },
      inner: { attrs: { stroke: "#d4af37" }, options: { type: "single", width: 3 } },
      corners: {
        attrs: { fill: "#d4af37", stroke: "#6b4e0e", "stroke-width": 1.2 },
        options: { ornament: "cross", size: 1.25, plate: "square", ground: "#5c1a1b" }
      },
      title: {
        options: { shape: "scalloped", background: "#5c1a1b", lineColor: "#d4af37", line: "thickThin", lineWidth: 6 },
        attrs: { "font-family": "Almendra SC", fill: "#f2dc94", "font-size": "28px" }
      }
    }
  },
  stars: {
    options: { margin: 10, spacing: 2, corners: "round", cornerSize: 90, paper: "#141a3a", mat: "#0b0f26" },
    groups: {
      outer: { attrs: { stroke: "#c9b36a" }, options: { type: "double", width: 5 } },
      band: {
        attrs: { fill: "#e8d48b", stroke: null, "stroke-width": 0 },
        options: { motif: "stars", width: 16, length: 2, ground: "#141a3a", groundOpacity: 1 }
      },
      inner: { attrs: { stroke: "#c9b36a" }, options: { type: "single", width: 1.5 } },
      corners: {
        attrs: { fill: "#e8d48b", stroke: "#141a3a", "stroke-width": 1 },
        options: { ornament: "sun", size: 1.5, plate: "disc", ground: "#141a3a" }
      },
      title: {
        options: { shape: "round", background: "#141a3a", lineColor: "#c9b36a", line: "double", lineWidth: 5 },
        attrs: { "font-family": "Metamorphous", fill: "#e8d48b", "font-size": "22px" }
      }
    }
  },
  runes: {
    options: { margin: 0, spacing: 0, corners: "chamfered", cornerSize: 60, paper: "#4b4a47", mat: "#2d2c2a" },
    groups: {
      outer: { attrs: { stroke: "#1f1e1d" }, options: { type: "single", width: 4 } },
      trim: {
        attrs: { fill: "#8d8a83", stroke: "#1f1e1d", "stroke-width": 1 },
        options: { motif: "triangles", width: 7, length: 1.6, sides: "both", ground: "#33322f", groundOpacity: 1 }
      },
      band: {
        attrs: { fill: "#e7d9b0", stroke: "#e7d9b0", "stroke-width": 1.8 },
        options: { motif: "runes", width: 24, length: 1, ground: "#4b4a47", groundOpacity: 1 }
      },
      inner: { attrs: { stroke: "#1f1e1d" }, options: { type: "single", width: 4 } },
      corners: {
        attrs: { fill: "#e7d9b0", stroke: "#1f1e1d", "stroke-width": 1 },
        options: { ornament: "knot", size: 0.7, plate: "none" }
      },
      title: {
        options: { shape: "chamfered", background: "#4b4a47", lineColor: "#1f1e1d", line: "single", lineWidth: 4 },
        attrs: { "font-family": "Metal Mania", fill: "#e7d9b0", "font-size": "30px" }
      }
    }
  },
  flowers: {
    options: { margin: 0, spacing: 0, paperOpacity: 0, matOpacity: 0 },
    groups: {
      outer: { attrs: { stroke: "#7b2d43" }, options: { type: "single", width: 8 } },
      trim: {
        attrs: { fill: "#fff8f4", stroke: "#7b2d43", "stroke-width": 1 },
        options: { motif: "scallops", width: 11, length: 1, sides: "inner", groundOpacity: 0 }
      },
      band: {
        attrs: { fill: "#c4607d", stroke: "#7b2d43", "stroke-width": 0.8 },
        options: { motif: "flowers", width: 18, length: 1, ground: "#fff8f4", groundOpacity: 1 }
      },
      inner: NO_LINE,
      title: {
        options: { shape: "scalloped", background: "#fff8f4", lineColor: "#7b2d43", line: "double", lineWidth: 5 },
        attrs: { "font-family": "Satisfy", fill: "#7b2d43", "font-size": "28px" }
      }
    }
  },
  flourish: {
    options: { margin: 16, spacing: 4, paperOpacity: 0, matOpacity: 0 },
    groups: {
      outer: { attrs: { stroke: "#3b2a1a" }, options: { type: "single", width: 2.5 } },
      band: NO_PATTERN,
      inner: { attrs: { stroke: "#3b2a1a" }, options: { type: "single", width: 1 } },
      corners: {
        attrs: { fill: null, stroke: "#3b2a1a", "stroke-width": 2 },
        options: { ornament: "flourish", size: 10 }
      },
      title: {
        options: { shape: "none", shift: 44 },
        attrs: { "font-family": "Great Vibes", "font-size": "46px", fill: "#3b2a1a" }
      }
    }
  },
  chevrons: {
    options: { margin: 12, spacing: 5, corners: "chamfered", cornerSize: 46, paperOpacity: 0, mat: "#05070f" },
    groups: {
      outer: { attrs: { stroke: "#19e3ff" }, options: { type: "single", width: 1.5 } },
      trim: {
        attrs: { fill: "#ff2bd6", stroke: "#ff2bd6", "stroke-width": 1 },
        options: { motif: "ticks", width: 6, length: 3, sides: "inner", groundOpacity: 0 }
      },
      band: {
        attrs: { fill: "#19e3ff", stroke: null, "stroke-width": 0 },
        options: { motif: "chevrons", width: 8, length: 1.4, ground: "#05070f", groundOpacity: 0.8 }
      },
      inner: NO_LINE,
      title: {
        options: { shape: "chamfered", background: "#05070f", lineColor: "#19e3ff", line: "single", lineWidth: 1.5 },
        attrs: { "font-family": "Orbitron", fill: "#19e3ff", "font-size": "20px", "letter-spacing": 4 }
      }
    }
  }
};
