// How a label group draws its letters, and what is made of it so far
import { max } from "d3";
import { applyTextTransform } from "@/renderers/layers/labels/fit-state-label";
import type { LabelData } from "@/renderers/layers/labels/labels";
import { viewport, zoomFontSize } from "@/renderers/viewport/viewport";
import type { Box } from "@/renderers/viewport/viewport-renderer";
import type { Point } from "@/types/global";
import type { FrameBudget } from "./frame-budget";
import type { InkStyle, Paint } from "./ink-style";
import { LabelSetting } from "./label-setting";
import { type LetterAtlas, PAGE_SIDE, type Sprite } from "./letter-atlas";

/** A letter and its pictures */
export interface Letter {
  text: string;
  sprites: Map<number, Sprite>; // by size and outline
  last: Sprite | undefined; // shown while there is no better one
}

type Rect = [x: number, y: number, width: number, height: number];

const SIZE_STEP = Math.log(1.15); // what a size may be off by
const MEASURE_SIZE = 200; // px
const SHEET_HEIGHT = 512; // px, half a page: a letter takes two pictures of it at most
const UNDERLINE = { top: 0.05, height: 0.1 }; // em, from the baseline; as Chrome has it
export const JOINED_SCRIPTS = /[\u0590-\u109f\u1780-\u18af\ufb1d-\ufdff\ufe70-\ufefc]/; // a letter alone does not look as it does in a word

const askedFonts = new Set<string>(); // with the texts they were asked for

export class LabelInk {
  private static sheet: OffscreenCanvasRenderingContext2D; // the letters are measured and drawn on
  private readonly letters = new Map<string, Letter>();
  private readonly settings = new WeakMap<LabelData, LabelSetting>();
  private readonly bleed: number; // css px of the shadows around a letter
  readonly display: (text: string) => string;

  constructor(private readonly style: InkStyle) {
    LabelInk.sheet ??= new OffscreenCanvas(PAGE_SIDE, SHEET_HEIGHT).getContext("2d", { willReadFrequently: true })!;
    this.display = applyTextTransform(style.css);
    this.bleed = max(style.shadows, ({ x, y, blur }) => blur + Math.max(Math.abs(x), Math.abs(y))) ?? 0;
  }

  get opacity(): number {
    return this.style.opacity;
  }

  get spacing(): number {
    return this.style.spacing;
  }

  get isUnderlined(): boolean {
    return this.style.isUnderlined;
  }

  /** The px of the screen in a map unit */
  get zoom(): number {
    return viewport.scale * this.style.ratio;
  }

  /** The font size of a label at the current zoom, map units */
  getSize({ fontSize = 100 }: LabelData): number {
    return (this.getGroupSize() * fontSize) / 100;
  }

  /** How far the group is moved at the current zoom, map units */
  getShift(): Point {
    const [x, y] = this.style.shift;
    const size = this.getGroupSize();
    return [x * size, y * size];
  }

  /** Where the letters of a label go; nothing can be measured before the font is there */
  getSetting(label: LabelData, budget: FrameBudget): LabelSetting | undefined {
    const known = this.settings.get(label);
    if (known || !budget.allows() || !this.hasFont(label.text)) return known;
    const setting = new LabelSetting(label, this);
    this.settings.set(label, setting);
    return setting;
  }

  /** The part of the map a label takes, once it is set */
  getBox(label: LabelData): Box | undefined {
    return this.settings.get(label)?.getBox(this.getSize(label), this.getShift());
  }

  /** The width of a text, em */
  measure(text: string): number {
    return this.usePen(MEASURE_SIZE).measureText(text).width / MEASURE_SIZE;
  }

  /** From the baseline to the middle of a line, em */
  getCenterLine(): number {
    const { fontBoundingBoxAscent, fontBoundingBoxDescent } = this.usePen(MEASURE_SIZE).measureText("x");
    return (fontBoundingBoxAscent - fontBoundingBoxDescent) / 2 / MEASURE_SIZE;
  }

  getLetter(text: string): Letter {
    const letter = this.letters.get(text) ?? { text, sprites: new Map(), last: undefined };
    this.letters.set(text, letter);
    return letter;
  }

  /** The picture of a letter of a font size, px, `detail` to one of the screen; the last one shown when there is no time or room to draw it */
  getSprite(letter: Letter, size: number, detail: number, atlas: LetterAtlas, budget: FrameBudget): Sprite | undefined {
    const outline = roundSize(this.style.outline.width * this.zoom * detail);
    const key = Math.round(size * 10) * 10_000 + Math.round(outline * 10);
    let sprite = letter.sprites.get(key);
    if (!atlas.holds(sprite) && !atlas.isFull && budget.allows()) {
      for (const [key, sprite] of letter.sprites) if (!atlas.holds(sprite)) letter.sprites.delete(key);
      sprite = this.draw(letter.text, size, detail, outline, atlas);
      if (sprite) letter.sprites.set(key, sprite);
    }
    if (!atlas.holds(sprite)) sprite = letter.last;
    if (!atlas.holds(sprite)) return undefined;
    atlas.keep(sprite);
    letter.last = sprite;
    return sprite;
  }

  /** Whether the font is there for a text, or is not to be had. If neither yet, it is asked for */
  private hasFont(text: string): boolean {
    const font = this.getFont(MEASURE_SIZE);
    if (document.fonts.check(font, text)) return true;
    const request = `${font} ${text}`;
    if (askedFonts.has(request)) return document.fonts.status === "loaded";
    askedFonts.add(request);
    void document.fonts.load(font, text).catch(() => undefined);
    return false;
  }

  private getGroupSize(): number {
    return this.style.size * zoomFontSize("labels", viewport.scale);
  }

  /** Two pictures side by side: what goes under all the letters of a label, and the letter itself */
  private draw(text: string, px: number, detail: number, outlineWidth: number, atlas: LetterAtlas) {
    const { fill, outline, shadows } = this.style;
    const margin = outlineWidth + this.bleed * this.style.ratio * detail;
    const shrink = Math.min(1, (SHEET_HEIGHT * 0.7) / (px * Math.max(this.measure(text), 1) + 2 * margin));
    const [size, zoom, ratio] = [px * shrink, this.zoom * detail * shrink, this.style.ratio * detail * shrink];
    const pen = this.usePen(size);
    const line = this.isUnderlined ? this.getUnderline(text, size, zoom) : null;
    const frame = getFrame(pen.measureText(text), line, Math.ceil(margin * shrink) + 1);
    const { left, top, width, height } = frame;

    const write = (way: "fill" | "stroke", { color, opacity }: Paint, x: number) => {
      pen.setTransform(1, 0, 0, 1, x - left, -top);
      pen[`${way}Style`] = color;
      pen.globalAlpha = opacity;
      pen[`${way}Text`](text, 0, 0);
      if (line) pen[`${way}Rect`](...line);
    };
    const castShadows = (way: "fill" | "stroke", paint: Paint) => {
      for (const { color, x, y, blur } of shadows) {
        pen.shadowColor = color;
        pen.shadowBlur = blur * ratio;
        pen.shadowOffsetX = x * ratio + PAGE_SIDE;
        pen.shadowOffsetY = y * ratio;
        write(way, paint, -PAGE_SIDE); // the letter itself is off the sheet
      }
      pen.shadowColor = "transparent";
    };

    pen.resetTransform();
    pen.clearRect(0, 0, width, height);
    if (outline.opacity) {
      pen.lineWidth = outlineWidth * shrink;
      pen.lineJoin = outline.join;
      pen.lineCap = outline.cap;
      pen.setLineDash(outline.dash.map(length => length * zoom));
      castShadows("stroke", outline);
      write("stroke", outline, 0);
    }
    castShadows("fill", fill);
    pen.resetTransform();
    pen.clearRect(width, 0, width, height); // the shadows may reach into it
    write("fill", fill, width);
    return atlas.add(pen.canvas, { ...frame, size });
  }

  /** The line under a letter, up to where the next one starts */
  private getUnderline(text: string, size: number, zoom: number): Rect {
    const length = this.measure(text) * size + this.spacing * zoom + 1;
    this.usePen(size);
    return [-length / 2, size * UNDERLINE.top, length, size * UNDERLINE.height];
  }

  private usePen(size: number): OffscreenCanvasRenderingContext2D {
    const { sheet } = LabelInk;
    sheet.font = this.getFont(size);
    sheet.fontVariantCaps = this.style.caps;
    sheet.textAlign = "center";
    return sheet;
  }

  private getFont(size: number): string {
    const [style, weight, family] = this.style.font;
    return `${style} ${weight} ${size}px ${family}`;
  }
}

/** The whole px a letter takes, with a margin */
function getFrame(ink: TextMetrics, line: Rect | null, margin: number) {
  const [x, y, width, height] = line ?? [0, 0, 0, 0];
  const left = Math.floor(Math.min(-ink.actualBoundingBoxLeft, x)) - margin;
  const top = Math.floor(Math.min(-ink.actualBoundingBoxAscent, y)) - margin;
  const right = Math.ceil(Math.max(ink.actualBoundingBoxRight, x + width)) + margin;
  const bottom = Math.ceil(Math.max(ink.actualBoundingBoxDescent, y + height)) + margin;
  return { left, top, width: right - left, height: bottom - top };
}

/** The nearest of the sizes a letter is drawn at; the GPU does the rest */
export function roundSize(px: number): number {
  return px && Math.exp(Math.round(Math.log(px) / SIZE_STEP) * SIZE_STEP);
}
