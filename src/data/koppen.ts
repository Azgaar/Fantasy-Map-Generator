// The Köppen–Geiger climate classes, in the order and colours of the maps of Beck et al. (2023),
// https://www.gloh2o.org/koppen/. A standard: no class is the user's to change.
// `satellite` is the land's colour from above and `vegetation` its plant cover, 0–1, both for the satellite texture
export const KOPPEN_CLASSES = {
  Af: { name: "Tropical rainforest", color: "#0000ff", satellite: "#256324", vegetation: 0.96 },
  Am: { name: "Tropical monsoon", color: "#0078ff", satellite: "#2e6b28", vegetation: 0.93 },
  Aw: { name: "Tropical savanna", color: "#46aafa", satellite: "#6f8b42", vegetation: 0.6 },
  BWh: { name: "Hot desert", color: "#ff0000", satellite: "#e3c791", vegetation: 0.02 },
  BWk: { name: "Cold desert", color: "#ff9696", satellite: "#bfad8a", vegetation: 0.05 },
  BSh: { name: "Hot semi-arid", color: "#f5a500", satellite: "#9e9c57", vegetation: 0.35 },
  BSk: { name: "Cold semi-arid", color: "#ffdc64", satellite: "#739640", vegetation: 0.45 },
  Csa: { name: "Hot-summer Mediterranean", color: "#ffff00", satellite: "#4f7e33", vegetation: 0.68 },
  Csb: { name: "Warm-summer Mediterranean", color: "#c8c800", satellite: "#43762f", vegetation: 0.75 },
  Csc: { name: "Cold-summer Mediterranean", color: "#969600", satellite: "#264c2e", vegetation: 0.85 },
  Cwa: { name: "Monsoon-influenced humid subtropical", color: "#96ff96", satellite: "#5f853b", vegetation: 0.68 },
  Cwb: { name: "Subtropical highland", color: "#64c864", satellite: "#3d722d", vegetation: 0.79 },
  Cwc: { name: "Cold subtropical highland", color: "#329632", satellite: "#264c2e", vegetation: 0.85 },
  Cfa: { name: "Humid subtropical", color: "#c8ff50", satellite: "#3d722d", vegetation: 0.79 },
  Cfb: { name: "Temperate oceanic", color: "#64ff50", satellite: "#296526", vegetation: 0.93 },
  Cfc: { name: "Subpolar oceanic", color: "#32c800", satellite: "#264c2e", vegetation: 0.85 },
  Dsa: { name: "Hot dry-summer continental", color: "#ff00ff", satellite: "#4f7e33", vegetation: 0.68 },
  Dsb: { name: "Warm dry-summer continental", color: "#c800c8", satellite: "#43762f", vegetation: 0.75 },
  Dsc: { name: "Dry-summer subarctic", color: "#963296", satellite: "#264c2e", vegetation: 0.85 },
  Dsd: { name: "Very cold dry-summer subarctic", color: "#966496", satellite: "#264c2e", vegetation: 0.85 },
  Dwa: { name: "Monsoon-influenced hot-summer continental", color: "#aaafff", satellite: "#43762f", vegetation: 0.75 },
  Dwb: { name: "Monsoon-influenced warm-summer continental", color: "#5a78dc", satellite: "#43762f", vegetation: 0.75 },
  Dwc: { name: "Monsoon-influenced subarctic", color: "#4b50b4", satellite: "#264c2e", vegetation: 0.85 },
  Dwd: { name: "Monsoon-influenced very cold subarctic", color: "#320087", satellite: "#264c2e", vegetation: 0.85 },
  Dfa: { name: "Hot-summer humid continental", color: "#00ffff", satellite: "#3d722d", vegetation: 0.79 },
  Dfb: { name: "Warm-summer humid continental", color: "#37c8ff", satellite: "#3d722d", vegetation: 0.79 },
  Dfc: { name: "Subarctic", color: "#007d7d", satellite: "#264c2e", vegetation: 0.85 },
  Dfd: { name: "Very cold subarctic", color: "#00465f", satellite: "#264c2e", vegetation: 0.85 },
  ET: { name: "Tundra", color: "#b2b2b2", satellite: "#999175", vegetation: 0.12 },
  EF: { name: "Ice cap", color: "#666666", satellite: "#edf2f7", vegetation: 0 }
} as const;

export type KoppenClass = keyof typeof KOPPEN_CLASSES;

export const KOPPEN_CODES = Object.keys(KOPPEN_CLASSES) as KoppenClass[];

/** the classes of short cool summers: the subpolar and subarctic ends of the temperate and continental groups */
export const SUBARCTIC_CODES = KOPPEN_CODES.filter(code => /^[CD].[cd]$/.test(code));

/** the groups classes are named by, widest first: a group's code is the start of its classes' codes */
export const KOPPEN_GROUPS: Record<string, string> = {
  A: "Tropical",
  B: "Arid",
  C: "Temperate",
  D: "Continental",
  E: "Polar",
  BW: "Desert",
  BS: "Semi-arid",
  Cs: "Mediterranean",
  Cw: "Dry-winter temperate",
  Cf: "Humid temperate",
  Ds: "Dry-summer continental",
  Dw: "Dry-winter continental",
  Df: "Humid continental"
};

/** the classes of the codes and groups named */
export function expandKoppen(names: readonly string[]): KoppenClass[] {
  return KOPPEN_CODES.filter(code => names.some(name => code.startsWith(name)));
}

/** the shortest naming of the classes: a whole group by its code */
export function compressKoppen(codes: readonly KoppenClass[]): string[] {
  const left = new Set(codes);
  const names: string[] = [];
  for (const group of Object.keys(KOPPEN_GROUPS)) {
    const classes = expandKoppen([group]);
    if (!classes.every(code => left.has(code))) continue;
    names.push(group);
    for (const code of classes) left.delete(code);
  }
  return [...names, ...KOPPEN_CODES.filter(code => left.has(code))];
}
