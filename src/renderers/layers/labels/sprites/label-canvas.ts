// The labels in view as letters on a canvas, drawn the same whether the map moves or rests: a stop changes nothing

import { FrameTask, RestTask } from "@/renderers/canvas/timing";
import type { LabelData } from "@/renderers/layers/labels/labels";
import { viewport } from "@/renderers/viewport/viewport";
import { type Box, boundsIntersect } from "@/renderers/viewport/viewport-renderer";
import type { Point } from "@/types/global";
import { FrameBudget } from "./frame-budget";
import { readInkStyle } from "./ink-style";
import { LabelInk, roundSize } from "./label-ink";
import type { LetterAtlas } from "./letter-atlas";
import { LetterPainter } from "./letter-painter";

/** The groups of the labels layer, the lowest first, with what each shows */
export type LabelGroups = ReadonlyMap<SVGGElement, LabelData[]>;

const REST_DELAY = 30; // ms after the last frame of a move
const MOVING_TIME = 4; // ms of a frame for new letters
const RESTING_TIME = 10;
const MAX_INKS = 50; // each style an editor passes through leaves one
const DETAIL = 1.5; // px of a picture to one of the screen: letters shrunk a little are sharp at any size and angle
const COARSER = 0.7; // half the px
const MIN_DETAIL = 0.05;

export class LabelCanvas {
  private readonly painter: LetterPainter;
  private readonly inks = new Map<string, LabelInk>(); // by style
  private readonly styles = new MutationObserver(() => this.restyle());
  private groups: LabelGroups = new Map();
  private shown: { labels: LabelData[]; ink: LabelInk }[] = [];
  private isOutdated = false; // some letters are not as they should be
  private composedScale = 0;
  private detail = DETAIL; // less when the letters are too large for the atlas
  private ratio = 0; // of the screen the letters are for
  private readonly finishing = new FrameTask(() => this.finish());
  private readonly resting = new RestTask(() => this.finishing.request(), REST_DELAY); // after a move that leaves letters to draw

  constructor(canvas: HTMLCanvasElement) {
    this.painter = new LetterPainter(canvas, () => this.startAnew());
    document.fonts.addEventListener("loadingdone", () => this.startAnew());
  }

  /** Show these labels and no others */
  show(groups: LabelGroups): void {
    this.groups = groups;
    this.shown = Array.from(groups, ([group, labels]) => ({ labels, ink: this.getInk(group) }));
    this.ratio = viewport.ratio;
    this.detail = DETAIL;
    this.isOutdated = true;
    if (!this.resting.isPending) this.finishing.request(); // or the camera draws them
  }

  /** Follow the css of these groups: a style edit writes to them */
  watch(groups: SVGGElement[]): void {
    this.styles.disconnect();
    for (const group of groups) this.styles.observe(group, { attributes: true });
  }

  /** One frame of a move, or all there is of a print */
  paint(): void {
    const { scale, ratio, isPrinting } = viewport;
    if (this.ratio !== ratio) this.restyle();
    if (this.isOutdated || this.composedScale !== scale)
      this.compose(new FrameBudget(isPrinting ? Infinity : MOVING_TIME));
    this.painter.paint();
    if (this.isOutdated) this.resting.request();
    else this.resting.cancel();
  }

  /** The labels that may be at a map point */
  getLabelsAt([x, y]: Point): LabelData[] {
    const spot: Box = { x0: x, y0: y, x1: x, y1: y };
    const isThere = (box?: Box) => !!box && boundsIntersect(box, spot);
    return this.shown.flatMap(({ labels, ink }) => labels.filter(label => isThere(ink.getBox(label))));
  }

  private restyle(): void {
    this.show(this.groups);
  }

  /** What is drawn so far is lost, or in another font */
  private startAnew(): void {
    this.inks.clear();
    this.restyle();
  }

  private getInk(group: SVGGElement): LabelInk {
    const style = readInkStyle(group);
    const key = JSON.stringify(style);
    const ink = this.inks.get(key) ?? new LabelInk(style);
    if (this.inks.size > MAX_INKS) this.inks.clear();
    this.inks.set(key, ink);
    return ink;
  }

  /** Draw the letters there was no time for, over as many frames as it takes */
  private finish(): void {
    if (this.resting.isPending || !this.isOutdated) return; // the camera draws them, or has
    this.compose(new FrameBudget(RESTING_TIME));
    this.painter.paint();
    if (this.isOutdated) this.finishing.request();
  }

  private compose(budget: FrameBudget): void {
    const { atlas } = this.painter;
    if (atlas) this.addLetters(atlas, budget);
    for (let tries = 0; atlas?.isFull && this.detail > MIN_DETAIL; tries++) {
      if (tries) this.detail *= COARSER; // they do not fit even alone
      atlas.empty();
      this.addLetters(atlas, new FrameBudget(Infinity)); // or some would be missing until the next frame
    }
    this.composedScale = viewport.scale;
    this.isOutdated = budget.isShort;
  }

  private addLetters(atlas: LetterAtlas, budget: FrameBudget): void {
    const { painter, detail } = this;
    painter.clear();
    atlas.startFrame();
    for (const { labels, ink } of this.shown) {
      const { zoom } = ink;
      const shift = ink.getShift();
      painter.startGroup(ink.opacity);
      for (const label of labels) {
        const size = ink.getSize(label);
        const px = roundSize(size * zoom * detail);
        ink.getSetting(label, budget)?.place(size, shift, (letter, place) => {
          const sprite = ink.getSprite(letter, px, detail, atlas, budget);
          if (sprite) painter.add(sprite, place, size / sprite.size);
        });
        painter.endLabel();
      }
    }
  }
}
