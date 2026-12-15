import { HATCH_FILL } from "@/utils/color-utils";
import { findEl } from "@/utils/node-utils";

// Derived hatchings: a base pattern from #defs-hatching recolored, put on a background, rotated and scaled on demand.
// The fill names it whole, "url(#hatch47-c0392b-f2e6d0-r30-s150)": base, ink, background, angle in °, tile size in %
const BASE_ID = /^hatch\d+$/;
const BLACK = "#000000";
const DEFAULT_SIZE = 100;
const DEFAULT_ANGLE = 0;
const SVG_NS = "http://www.w3.org/2000/svg";

/** A hatching fill: base pattern id, HEX ink, HEX background ("" for none), rotation in ° and tile size in % */
type Hatching = { hatch: string; color: string; background: string; angle: number; size: number };
type Look = Pick<Hatching, "color"> & Partial<Hatching>;

class HatchPatterns {
  /** The fill for a hatching; black ink with no background, unrotated at 100% is the base pattern itself */
  fill({
    hatch,
    color = BLACK,
    background = "",
    angle = DEFAULT_ANGLE,
    size = DEFAULT_SIZE
  }: Partial<Hatching> & { hatch: string }): string {
    const colors = background ? [color, background] : color === BLACK ? [] : [color];
    const colorsId = colors.map(hex => `-${hex.slice(1)}`).join("");
    const angleId = angle === DEFAULT_ANGLE ? "" : `-r${angle}`;
    const sizeId = size === DEFAULT_SIZE ? "" : `-s${size}`;
    return `url(#${hatch}${colorsId}${angleId}${sizeId})`;
  }

  /** The base patterns, without the derived copies appended next to them */
  bases(): SVGPatternElement[] {
    return this.#patterns().filter(({ id }) => BASE_ID.test(id));
  }

  /** Split a hatching fill into its parts; null for any other fill */
  parse(fill: string): Hatching | null {
    const match = fill.match(HATCH_FILL);
    if (!match) return null;
    const [, hatch, color, background, angle, size] = match;
    return {
      hatch,
      color: color ? `#${color}` : BLACK,
      background: background ? `#${background}` : "",
      angle: angle ? +angle : DEFAULT_ANGLE,
      size: size ? +size : DEFAULT_SIZE
    };
  }

  /** Copy a base pattern drawing with `color` over `background`, its tile turned by `angle` and scaled to `size` % */
  recolor(
    base: SVGPatternElement,
    id: string,
    { color, background = "", angle = DEFAULT_ANGLE, size = DEFAULT_SIZE }: Look
  ): SVGPatternElement {
    const pattern = base.cloneNode(true) as SVGPatternElement;
    pattern.id = id;
    for (const element of pattern.querySelectorAll<SVGElement>("*")) {
      if (element.style.stroke) element.style.stroke = color;
      if (element.style.fill) element.style.fill = color;
    }
    if (background) {
      const rect = document.createElementNS(SVG_NS, "rect");
      for (const side of ["width", "height"]) rect.setAttribute(side, base.getAttribute(side)!);
      rect.setAttribute("fill", background);
      pattern.prepend(rect);
    }
    const transforms = [
      angle !== DEFAULT_ANGLE && `rotate(${angle})`,
      base.getAttribute("patternTransform"),
      size !== DEFAULT_SIZE && `scale(${size / DEFAULT_SIZE})`
    ].filter(Boolean);
    if (transforms.length) pattern.setAttribute("patternTransform", transforms.join(" "));
    return pattern;
  }

  /** Create the pattern a derived hatching fill refers to, if it is missing */
  ensure(fill: string): void {
    const parsed = this.parse(fill);
    if (!parsed) return;
    const id = fill.slice(5, -1);
    const base = findEl<SVGPatternElement>(parsed.hatch);
    if (!base || findEl(id)) return;
    base.parentElement!.append(this.recolor(base, id, parsed));
  }

  /** Create the derived patterns the map data uses and remove the ones it no longer does */
  sync(): void {
    const used = new Set(getMapFills());
    for (const fill of used) this.ensure(fill);
    for (const pattern of this.#patterns()) {
      if (!BASE_ID.test(pattern.id) && !used.has(`url(#${pattern.id})`)) pattern.remove();
    }
  }

  #patterns(): SVGPatternElement[] {
    return Array.from(document.querySelectorAll<SVGPatternElement>("#defs-hatching > pattern"));
  }
}

export const Hatches = new HatchPatterns();

// read from data, not the svg: hidden layers draw no paths
function getMapFills(): string[] {
  const { cultures, states, religions, provinces, zones, markets, legends } = pack;
  const biomes = options.map.biomes.list;
  const entities = [biomes, cultures, states, religions, provinces, zones, markets].flat();
  const colors = [
    ...entities.map(entity => entity?.color),
    ...legends.flatMap(({ items }) => items.map(item => item[1]))
  ];
  return colors.filter((color): color is string => typeof color === "string");
}
