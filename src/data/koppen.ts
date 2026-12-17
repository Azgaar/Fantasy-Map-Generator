// The Köppen–Geiger climate classes, in the order and colours of the maps of Beck et al. (2023),
// https://www.gloh2o.org/koppen/. A standard: no class is the user's to change
export const KOPPEN_CLASSES = {
  Af: { name: "Tropical rainforest", color: "#0000ff" },
  Am: { name: "Tropical monsoon", color: "#0078ff" },
  Aw: { name: "Tropical savanna", color: "#46aafa" },
  BWh: { name: "Hot desert", color: "#ff0000" },
  BWk: { name: "Cold desert", color: "#ff9696" },
  BSh: { name: "Hot semi-arid", color: "#f5a500" },
  BSk: { name: "Cold semi-arid", color: "#ffdc64" },
  Csa: { name: "Hot-summer Mediterranean", color: "#ffff00" },
  Csb: { name: "Warm-summer Mediterranean", color: "#c8c800" },
  Csc: { name: "Cold-summer Mediterranean", color: "#969600" },
  Cwa: { name: "Monsoon-influenced humid subtropical", color: "#96ff96" },
  Cwb: { name: "Subtropical highland", color: "#64c864" },
  Cwc: { name: "Cold subtropical highland", color: "#329632" },
  Cfa: { name: "Humid subtropical", color: "#c8ff50" },
  Cfb: { name: "Temperate oceanic", color: "#64ff50" },
  Cfc: { name: "Subpolar oceanic", color: "#32c800" },
  Dsa: { name: "Hot dry-summer continental", color: "#ff00ff" },
  Dsb: { name: "Warm dry-summer continental", color: "#c800c8" },
  Dsc: { name: "Dry-summer subarctic", color: "#963296" },
  Dsd: { name: "Very cold dry-summer subarctic", color: "#966496" },
  Dwa: { name: "Monsoon-influenced hot-summer continental", color: "#aaafff" },
  Dwb: { name: "Monsoon-influenced warm-summer continental", color: "#5a78dc" },
  Dwc: { name: "Monsoon-influenced subarctic", color: "#4b50b4" },
  Dwd: { name: "Monsoon-influenced very cold subarctic", color: "#320087" },
  Dfa: { name: "Hot-summer humid continental", color: "#00ffff" },
  Dfb: { name: "Warm-summer humid continental", color: "#37c8ff" },
  Dfc: { name: "Subarctic", color: "#007d7d" },
  Dfd: { name: "Very cold subarctic", color: "#00465f" },
  ET: { name: "Tundra", color: "#b2b2b2" },
  EF: { name: "Ice cap", color: "#666666" }
} as const;

export type KoppenClass = keyof typeof KOPPEN_CLASSES;

export const KOPPEN_CODES = Object.keys(KOPPEN_CLASSES) as KoppenClass[];
