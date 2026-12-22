import { type IconSetId, IconSets } from "@/model/icon-sets";
import { Icons } from "@/model/icons";
import type { Marker } from "@/model/story/markers-generator";
import { zoomFontSize } from "@/renderers/viewport/viewport";
import { rn } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";
import type { Art } from "./icon-art";
import { IconLayer } from "./icon-layer";
import type { Sprite } from "./icon-painter";

interface MarkerSprite extends Sprite {
  size: number; // in % of the layer font
  isEdited: boolean;
}

const BOX = 30; // the side of a pin, in units of its own; the tip is in the middle of the bottom
const GLYPH_BLEED = 0.25; // a glyph is as wide as its text

const PINS: Record<string, (fill: string, stroke: string) => string> = {
  bubble: (fill: string, stroke: string) =>
    `<path d="M6,19 l9,10 L24,19" fill="${stroke}" stroke="none" /><circle cx="15" cy="15" r="10" fill="${fill}" stroke="${stroke}"/>`,
  pin: (fill: string, stroke: string) =>
    `<path d="m 15,3 c -5.5,0 -9.7,4.09 -9.7,9.3 0,6.8 9.7,17 9.7,17 0,0 9.7,-10.2 9.7,-17 C 24.7,7.09 20.5,3 15,3 Z" fill="${fill}" stroke="${stroke}"/>`,
  square: (fill: string, stroke: string) =>
    `<path d="m 20,25 -5,4 -5,-4 z" fill="${stroke}"/><path d="M 5,5 H 25 V 25 H 5 Z" fill="${fill}" stroke="${stroke}"/>`,
  squarish: (fill: string, stroke: string) =>
    `<path d="m 5,5 h 20 v 20 h -6 l -4,4 -4,-4 H 5 Z" fill="${fill}" stroke="${stroke}" />`,
  diamond: (fill: string, stroke: string) => `<path d="M 2,15 15,1 28,15 15,29 Z" fill="${fill}" stroke="${stroke}" />`,
  hex: (fill: string, stroke: string) =>
    `<path d="M 15,29 4.61,21 V 9 L 15,3 25.4,9 v 12 z" fill="${fill}" stroke="${stroke}" />`,
  hexy: (fill: string, stroke: string) =>
    `<path d="M 15,29 6,21 5,8 15,4 25,8 24,21 Z" fill="${fill}" stroke="${stroke}" />`,
  shieldy: (fill: string, stroke: string) =>
    `<path d="M 15,29 6,21 5,7 c 0,0 5,-3 10,-3 5,0 10,3 10,3 l -1,14 z" fill="${fill}" stroke="${stroke}" />`,
  shield: (fill: string, stroke: string) =>
    `<path d="M 4.6,5.2 H 25 v 6.7 A 20.3,20.4 0 0 1 15,29 20.3,20.4 0 0 1 4.6,11.9 Z" fill="${fill}" stroke="${stroke}" />`,
  pentagon: (fill: string, stroke: string) =>
    `<path d="M 4,16 9,4 h 12 l 5,12 -11,13 z" fill="${fill}" stroke="${stroke}" />`,
  heptagon: (fill: string, stroke: string) =>
    `<path d="M 15,29 6,22 4,12 10,4 h 10 l 6,8 -2,10 z" fill="${fill}" stroke="${stroke}" />`,
  circle: (fill: string, stroke: string) => `<circle cx="15" cy="15" r="11" fill="${fill}" stroke="${stroke}" />`,
  no: () => ""
};

class MarkerIconsLayer extends IconLayer<MarkerSprite> {
  private edited: Marker | null = null;
  private filter: Set<number> | null = null;

  getIconSets(): IconSetId[] {
    return [...new Set(pack.markers.map(({ icon }) => IconSets.setForId(icon)).filter(set => !!set))];
  }

  /** Show this marker above the others, whatever they are filtered by */
  setEdited(marker: Marker | null): void {
    this.edited = marker;
    this.redraw();
  }

  /** Show these markers only, or all of them */
  setFilter(ids: number[] | null): void {
    this.filter = ids && new Set(ids);
    this.redraw();
  }

  protected getStyle() {
    return styles.markers.attrs;
  }

  protected getSize(scale: number): number {
    return zoomFontSize("markers", scale) / 100;
  }

  protected collect(): MarkerSprite[] {
    const anyPinned = pack.markers.some(({ pinned }) => pinned);
    const isShown = ({ i, pinned }: Marker) => (pinned || !anyPinned) && (!this.filter || this.filter.has(i));
    const shown = pack.markers.filter(marker => !marker.hidden && marker !== this.edited && isShown(marker));
    if (this.edited && !this.edited.hidden && pack.markers.includes(this.edited)) shown.push(this.edited);

    const arts = new Map<string, Art>(); // markers of a type share their look
    return shown.map(marker => {
      const { i, x, y, size = 30 } = marker;
      const art = this.getArt(marker);
      if (!arts.has(art.markup)) arts.set(art.markup, art);
      const isEdited = marker === this.edited;
      return { id: `marker${i}`, x, y, size, scale: size / BOX, art: arts.get(art.markup)!, isEdited };
    });
  }

  protected toSvg(icons: MarkerSprite[]): string {
    return icons
      .map(({ id, x, y, size, art, isEdited }) => {
        const side = `${size / 100}em`;
        return `<svg id="${id}"${isEdited ? ' class="draggable"' : ""} viewBox="0 0 ${BOX} ${BOX}" width="${side}" height="${side}" x="${x}" y="${y}" overflow="visible">${art.markup}</svg>`;
      })
      .join("");
  }

  private getArt({ icon, dx = 50, dy = 50, px = 12, pin, fill = "#fff", stroke = "#000", ...own }: Marker): Art {
    const [x, y] = [(dx * BOX) / 100, (dy * BOX) / 100]; // the middle of the icon, in the box of the pin
    const [left, top] = [rn(x - px / 2, 2), rn(y - px / 2, 2)];
    const paint = Icons.paintAttributes(icon, { fill: own.iconFill, stroke: own.iconStroke });
    const use = icon
      ? `<use href="${escapeHtml(Icons.href(icon))}" x="${left}" y="${top}" width="${px}" height="${px}"${paint}/>`
      : "";
    const shape = (PINS[pin ?? "bubble"] ?? PINS.bubble)(fill, stroke);
    const markup = `<g transform="translate(${-BOX / 2} ${-BOX})">${shape}${use}</g>`; // the tip is the marker's point

    const middle = BOX / 2;
    const shift = Math.max(Math.abs(x - middle), Math.abs(y - middle));
    const reach = Math.max(middle, shift + px * (0.5 + GLYPH_BLEED));
    return { symbol: icon, markup, left: -reach, top: -middle - reach, side: reach * 2 };
  }
}

export const MarkerIcons = new MarkerIconsLayer("markers");
