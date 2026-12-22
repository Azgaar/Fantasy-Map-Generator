import { type IconSetId, IconSets } from "@/model/icon-sets";
import { Icons } from "@/model/icons";
import type { Burg } from "@/model/political/burgs-generator";
import { viewport, zoomFontSize } from "@/renderers/viewport/viewport";
import type { Box } from "@/renderers/viewport/viewport-renderer";
import type { StylesData } from "@/types/styles";
import { rn } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";
import { type Art, IconArt } from "./icon-art";
import { IconLayer } from "./icon-layer";
import type { Sprite } from "./icon-painter";

type BurgPart = "icons" | "anchors";
type PartStyle = StylesData["burgIcons"]["groups"][string]["groups"][BurgPart];

/** The icons or the anchors of a burg group: they share the art */
interface Row {
  group: string;
  part: BurgPart;
  attributes: string; // the paint
  icon: string;
  size: number; // the icon em, in % of the layer font
  box: [x: number, y: number, width: number, height: number]; // around the burg, in em
  art: Art;
}

interface BurgSprite extends Sprite {
  burg: number;
  row: string; // group/part
  box: Row["box"]; // around the burg, in % of the layer font
}

const scaleBox = ([x, y, width, height]: Row["box"], scale: number): Row["box"] => [
  x * scale,
  y * scale,
  width * scale,
  height * scale
];

const ELEMENT_IDS: Record<BurgPart, string> = { icons: "burg", anchors: "anchor" };

class BurgIconsLayer extends IconLayer<BurgSprite> {
  /** only those the group styles reference */
  getIconSets(): IconSetId[] {
    const icons = Object.values(styles.burgIcons.groups).flatMap(({ groups }) => [
      groups.icons.options.icon,
      groups.anchors.options.icon
    ]);
    return [...new Set(icons.map(icon => icon && IconSets.setForId(icon)).filter(set => !!set))];
  }

  /** The parts of the map the icons and anchors take, as the burgs are now; none while the layer is off */
  getBoxes(): { burg: number; box: Box }[] {
    if (!this.isOn) return [];
    const em = this.getSize(viewport.scale);
    return this.collect().map(({ burg, x, y, box: [left, top, width, height] }) => {
      const [x0, y0] = [x + left * em, y + top * em];
      return { burg, box: { x0, y0, x1: x0 + width * em, y1: y0 + height * em } };
    });
  }

  protected getSize(scale: number): number {
    return zoomFontSize("burgIcons", scale) / 100;
  }

  protected collect(): BurgSprite[] {
    const burgs = new Map<string, Burg[]>();
    for (const burg of pack.burgs) {
      if (!burg.i || burg.removed || !burg.group) continue;
      const group = burgs.get(burg.group);
      if (group) group.push(burg);
      else burgs.set(burg.group, [burg]);
    }

    return this.getRows().flatMap(({ group, part, icon, size, box: emBox, art }) => {
      const box = scaleBox(emBox, size);
      const shown = icon ? (burgs.get(group) ?? []).filter(burg => part === "icons" || burg.port) : [];
      return shown.map(({ i, x, y }) => ({
        id: `${ELEMENT_IDS[part]}${i}`,
        burg: i,
        row: `${group}/${part}`,
        x,
        y,
        scale: 1,
        box,
        art
      }));
    });
  }

  protected toSvg(icons: BurgSprite[]): string {
    const uses = new Map<string, BurgSprite[]>();
    for (const icon of icons) {
      const row = uses.get(icon.row);
      if (row) row.push(icon);
      else uses.set(icon.row, [icon]);
    }

    const parts = this.getRows().map(({ group, part, attributes, icon, size, box }) => {
      // in icon em, so the box stays true to the icon as the zoom resizes it; the font is in % of the layer's
      const [x, y, width, height] = box.map(value => rn(value, 4));
      const shift = x || y ? ` style="transform: translate(${x}em, ${y}em)"` : "";
      const href = escapeHtml(Icons.href(icon));
      const markup = (uses.get(`${group}/${part}`) ?? []).map(
        ({ id, burg, x, y }) =>
          `<use id="${id}" data-id="${burg}" href="${href}" x="${x}" y="${y}" width="${width}em" height="${height}em"/>`
      );
      const row = `<g data-group="${part}" data-icon="${escapeHtml(icon)}"${attributes}${shift} font-size="${size}%">${markup.join("")}</g>`;
      return part === "icons" ? `<g data-group="${escapeHtml(group)}">${row}` : `${row}</g>`;
    });
    return parts.join("");
  }

  private getRows(): Row[] {
    const { groups } = styles.burgIcons;
    const fallback = groups.town ?? Object.values(groups)[0];
    return [...options.map.burgs.groups]
      .sort((a, b) => a.order - b.order)
      .flatMap(({ name }) => {
        const parts = (groups[name] ?? fallback)?.groups;
        return parts ? [this.getRow(name, "icons", parts.icons), this.getRow(name, "anchors", parts.anchors)] : [];
      });
  }

  private getRow(group: string, part: BurgPart, { attrs, options }: PartStyle): Row {
    const { icon, size = 1 } = options;
    const [shiftX, shiftY] = "dx" in options || "dy" in options ? [options.dx ?? 0, options.dy ?? 0] : [0, 0];
    // anchored art stands on the burg by its own frame; any other icon is a 1em box centred on it
    const [x, y, width, height] = Icons.anchoredBox(icon) ?? [-0.5, -0.5, 1, 1];
    const box: Row["box"] = [shiftX + x, shiftY + y, width, height];
    const attributes = Object.entries(attrs)
      .filter(([, value]) => value !== null && value !== undefined)
      .map(([name, value]) => ` ${name}="${escapeHtml(String(value))}"`)
      .join("");
    return { group, part, attributes, icon, size, box, art: IconArt.ofSymbol(icon, scaleBox(box, size), attributes) };
  }
}

export const BurgIcons = new BurgIconsLayer("burgIcons");
