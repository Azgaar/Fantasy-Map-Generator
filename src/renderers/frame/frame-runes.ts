// A frame band spelling a text in the elder futhark
import { rn } from "@/utils/number-utils";
import { mapPathPoints } from "@/utils/path-utils";
import type { Cell, Motif } from "./frame-motifs";

// on a 0.6 × 1 box: a stave and its twigs
const RUNES: Record<string, string> = {
  a: "M.2 0L.2 1M.2 0L.55 .25M.2 .3L.55 .55",
  b: "M.1 0L.1 1M.1 0L.5 .25L.1 .5L.5 .75L.1 1",
  d: "M.05 0L.05 1M.55 0L.55 1M.05 0L.55 1M.55 0L.05 1",
  e: "M.05 1L.05 0L.3 .3L.55 0L.55 1",
  f: "M.15 0L.15 1M.15 .35L.5 0M.15 .65L.5 .3",
  g: "M.05 0L.55 1M.55 0L.05 1",
  h: "M.05 0L.05 1M.55 0L.55 1M.05 .35L.55 .65",
  i: "M.3 0L.3 1",
  j: "M.3 0L.05 .3L.3 .55M.3 .45L.55 .7L.3 1",
  k: "M.45 .15L.1 .5L.45 .85",
  l: "M.2 1L.2 0L.5 .3",
  m: "M.05 1L.05 0L.55 .45M.55 1L.55 0L.05 .45",
  n: "M.3 0L.3 1M.1 .35L.5 .65",
  o: "M.05 1L.55 .4L.3 0L.05 .4L.55 1",
  p: "M.5 0L.35 .2L.1 0L.1 1L.35 .8L.5 1",
  r: "M.1 1L.1 0L.5 .25L.1 .5L.5 1",
  s: "M.45 0L.15 .35L.45 .6L.15 1",
  t: "M.3 0L.3 1M.05 .3L.3 0L.55 .3",
  u: "M.1 1L.1 0L.5 .35L.5 1",
  w: "M.15 1L.15 0L.5 .25L.15 .5",
  z: "M.3 0L.3 1M.05 0L.3 .4L.55 0"
};
const RUNES_FOR: Record<string, string> = { c: "k", q: "k", v: "w", x: "ks", y: "i" };
const WORD_BREAK = "M.3 .28L.3 .32M.3 .68L.3 .72"; // two dots

/** The motif whose cells spell the text, with a break before every word */
export function getRuneMotif(text: string): Motif {
  const signs = getWords(text).flatMap(word => [WORD_BREAK, ...Array.from(word, letter => RUNES[letter])]);
  return { length: 0.85, cells: signs.map(toCell), isRigid: true };
}

function getWords(text: string): string[] {
  const letters = text
    .normalize("NFD")
    .toLowerCase()
    .replace(/[a-z]/g, letter => RUNES_FOR[letter] ?? letter)
    .replace(/[^a-z\s]/g, "");
  return (letters.trim() || "futhark").split(/\s+/); // a name in another script has no runes
}

function toCell(sign: string): Cell {
  return { line: mapPathPoints(sign, ([x, y]) => [rn(x + 0.125, 3), rn(0.08 + y * 0.84, 3)]) };
}
