// The picture of an icon: its svg with everything that refers to, drawn by the browser once
import { Icons } from "@/model/icons";
import { loadSvgPicture } from "@/renderers/svg-picture";
import { log } from "@/utils/logger";
import { createEl, findEl } from "@/utils/node-utils";
import { escapeHtml } from "@/utils/string-utils";

type Box = readonly [x: number, y: number, width: number, height: number];

/** What an icon looks like: svg in units of its own, and the square of them a picture shows */
export interface Art {
  symbol: string; // the definition it draws: the art is out of date once the page has another one
  markup: string;
  left: number;
  top: number;
  side: number;
}

/** Room for what falls outside an icon, of its longer side, on each side: a glyph is as wide as its text */
export const BLEED = 0.25;

class IconArtist {
  /** The art of a symbol in a box; `attributes` are its paint, as they stand on an svg element */
  ofSymbol(symbol: string, [x, y, width, height]: Box, attributes = ""): Art {
    const href = escapeHtml(Icons.href(symbol)); // makes a glyph's symbol
    const markup = `<g${attributes}><use href="${href}" x="${x}" y="${y}" width="${width}" height="${height}"/></g>`;
    const isLoose = findEl(symbol)?.getAttribute("overflow") === "visible" || attributes.includes(" filter=");
    const side = Math.max(width, height) * (isLoose ? 1 + BLEED * 2 : 1);
    return { symbol, markup, left: x + (width - side) / 2, top: y + (height - side) / 2, side };
  }

  /** The art as a vector picture, `size` px large; null when the browser cannot draw it */
  async load({ symbol, markup, left, top, side }: Art, ink: string, size: number): Promise<HTMLImageElement | null> {
    const svg = createEl<SVGSVGElement>("svg", "", { viewBox: `${left} ${top} ${side} ${side}`, style: ink });
    svg.innerHTML = markup;
    try {
      return await loadSvgPicture(svg, size, size);
    } catch (error) {
      log.error(`Cannot draw icon ${symbol}`, error);
      return null;
    }
  }
}

export const IconArt = new IconArtist();
