import type { IconSetId } from "@/model/icon-sets";
import { Icons } from "@/model/icons";
import { Relief, type ReliefIcon } from "@/model/physical/relief-generator";
import type { Layer } from "@/renderers/layer";
import { escapeHtml } from "@/utils/string-utils";
import { type Art, IconArt } from "./icon-art";
import { IconLayer } from "./icon-layer";
import type { Sprite } from "./icon-painter";

/** `id` is the index of the icon in `pack.relief`, the point its top left corner */
interface ReliefSprite extends Sprite {
  id: number;
}

const ART_SIZE = 100;

class ReliefLayer extends IconLayer<ReliefSprite> {
  getIconSets(): IconSetId[] {
    return Relief.requiredIconSets(pack.relief ?? [], styles.relief.options.set);
  }

  async draw(layer: Layer): Promise<void> {
    if (!pack.relief?.length) Relief.generate();
    await super.draw(layer);
  }

  /** the icon a drawn one stands for, by its `data-id` */
  getIcon(id: string): ReliefIcon | undefined {
    return pack.relief?.[Number(id)];
  }

  protected getStyle() {
    return styles.relief.attrs;
  }

  protected collect(): ReliefSprite[] {
    const { set, size } = styles.relief.options; // size is a render multiplier: the stored size stays as it is
    const arts = new Map<string, Art>(); // a map draws a handful of symbols thousands of times

    return (pack.relief ?? []).map((icon, id) => {
      const drawn = icon.s * size;
      const shift = (drawn - icon.s) / 2; // scale around the icon's centre, so it stays on its cell point
      const symbol = Relief.symbolId(icon, set);
      let art = arts.get(symbol);
      if (!art) {
        Icons.href(symbol); // makes a glyph's symbol
        art = IconArt.ofSymbol(symbol, [0, 0, ART_SIZE, ART_SIZE]);
        arts.set(symbol, art);
      }
      return { id, x: icon.x - shift, y: icon.y - shift, scale: drawn / ART_SIZE, art };
    });
  }

  protected toSvg(icons: ReliefSprite[]): string {
    return icons
      .map(({ id, x, y, scale, art }) => {
        const size = scale * ART_SIZE;
        return `<use href="#${escapeHtml(art.symbol)}" data-id="${id}" x="${x}" y="${y}" width="${size}" height="${size}"/>`;
      })
      .join("");
  }
}

export const ReliefIcons = new ReliefLayer("relief");
