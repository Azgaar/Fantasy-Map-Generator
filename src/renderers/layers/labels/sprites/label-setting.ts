// Where the letters of a label go, as the browser lays svg text out

import { getTextRuns } from "@/renderers/layers/labels/label-markup";
import type { LabelData } from "@/renderers/layers/labels/labels";
import type { Box } from "@/renderers/viewport/viewport-renderer";
import type { Point } from "@/types/global";
import { JOINED_SCRIPTS, type LabelInk, type Letter } from "./label-ink";
import type { Place } from "./letter-painter";

/** A line of text around its middle, em */
interface Line {
  y: number;
  width: number;
  count: number; // of its characters, spaces included
  letters: { letter: Letter; middle: number; index: number }[];
}

/** A straight piece of the way the text follows, map units */
interface Run extends Place {
  from: number; // on the whole way
  to: number;
}

const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/; // without the emoji selector, \ufe0f
const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const LEVEL_RUN = 1e4; // map units to each side of a label without a path

/** Good for any font size */
export class LabelSetting {
  private readonly lines: Line[];
  private readonly runs: Run[];
  private readonly middle: number; // of the text on the way
  private readonly spacing: number; // map units

  constructor(label: LabelData, ink: LabelInk) {
    const isPath = !!label.pathPoints?.length;
    const isOnBaseline = label.type === "burg" && !isPath; // as index.css has it
    this.lines = setLines(label.text, ink, isOnBaseline ? 0 : ink.getCenterLine());
    this.runs = getRuns(label, isPath ? getTextRuns(label) : getLevelRun(label));
    this.middle = ((this.runs.at(-1)?.to ?? 0) * (isPath ? (label.startOffset ?? 50) : 50)) / 100;
    this.spacing = label.letterSpacing ?? ink.spacing;
  }

  /** Show the letters at a font size, all of them shifted, map units; one that is off the way is not shown */
  place(size: number, [shiftX, shiftY]: Point, show: (letter: Letter, place: Place) => void): void {
    const { runs, spacing } = this;
    if (!runs.length) return;

    for (const { y, width, count, letters } of this.lines) {
      const start = this.middle - (width * size + count * spacing) / 2;
      const across = y * size;
      let i = 0;
      for (const { letter, middle, index } of letters) {
        const along = start + middle * size + index * spacing;
        while (i < runs.length - 1 && along > runs[i].to) i++;
        const { x, y, cos, sin, from, to } = runs[i];
        if (along < 0 || along > to) continue;
        const reach = along - from;
        show(letter, {
          x: shiftX + x + reach * cos - across * sin,
          y: shiftY + y + reach * sin + across * cos,
          cos,
          sin
        });
      }
    }
  }

  /** The part of the map the letters take at a font size, with some room around */
  getBox(size: number, shift: Point): Box {
    const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    this.place(size, shift, ({ text }, { x, y }) => {
      const reach = size * (1 + text.length / 2);
      box.x0 = Math.min(box.x0, x - reach);
      box.y0 = Math.min(box.y0, y - reach);
      box.x1 = Math.max(box.x1, x + reach);
      box.y1 = Math.max(box.y1, y + reach);
    });
    return box;
  }
}

function setLines(text: string, ink: LabelInk, baseline: number): Line[] {
  return ink
    .display(text)
    .split("|")
    .map((line, i, { length }) => {
      const characters = splitLine(line);
      if (RIGHT_TO_LEFT.test(line)) characters.reverse();
      let read = "";
      let width = 0;
      const letters = characters.flatMap((character, index) => {
        read += character;
        const end = ink.measure(read); // kerning included
        const middle = (width + end) / 2;
        width = end;
        return character.trim() || ink.isUnderlined ? { letter: ink.getLetter(character), middle, index } : [];
      });
      return { y: i - (length - 1) / 2 + baseline, width, count: characters.length, letters };
    });
}

/** Words of a joined script, else characters with their accents and whole emoji */
function splitLine(line: string): string[] {
  if (JOINED_SCRIPTS.test(line)) return line.match(/\S+|\s+/g) ?? [];
  return Array.from(GRAPHEMES.segment(line), ({ segment }) => segment);
}

function getLevelRun({ anchor: [x, y] }: LabelData): Point[] {
  return [
    [x - LEVEL_RUN, y],
    [x + LEVEL_RUN, y]
  ];
}

function getRuns({ dx = 0, dy = 0 }: LabelData, points: Point[]): Run[] {
  let from = 0;
  return points.slice(1).map(([toX, toY], i) => {
    const [x, y] = points[i];
    const angle = Math.atan2(toY - y, toX - x);
    const to = from + Math.hypot(toX - x, toY - y);
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const run = { x: x + dx, y: y + dy, cos, sin, from, to };
    from = to;
    return run;
  });
}
