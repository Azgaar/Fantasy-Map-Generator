import { color, easeSinInOut, select } from "d3";
import { Icons } from "@/model/icons";
import type { Regiment } from "@/model/political/military-generator";
import { Military } from "@/model/political/military-generator";
import type { Layer } from "@/renderers/layers/layer";
import { Layers } from "@/renderers/layers/layers";
import { viewport, zoomFontSize } from "@/renderers/viewport/viewport";
import { log } from "@/utils/logger";
import { findEl } from "@/utils/node-utils";
import { lerp, rn } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";

/** the icon box inside the square left of a regiment box at x1, y1 of height h */
export const regimentIconBox = (x1: number, y1: number, h: number, icon: string) => {
  const inset = Icons.kind(icon) === "glyph" ? h * 0.1 : 0;
  return { x: rn(x1 - h + inset, 2), y: rn(y1 + inset, 2), size: rn(h - 2 * inset, 2) };
};

/** Map units from a regiment's center to the next one stacked below it, as drawn at the current zoom */
export function getRegimentStep(): number {
  const { boxSize, showNames } = styles.military.options;
  return rn((boxSize * (showNames ? 4 : 2.6) * zoomFontSize("military", viewport.scale)) / 100, 2);
}

export function getRegimentWidth(regiment: Regiment): number {
  const size = styles.military.options.boxSize;
  return regiment.n ? size * 4 : size * 6;
}

export const regimentTransform = ({ x, y, angle }: Regiment): string =>
  `translate(${x} ${y})${angle ? ` rotate(${angle})` : ""}`;

export function updateRegimentIcon(use: SVGUseElement, regiment: Regiment): void {
  const size = styles.military.options.boxSize;
  const icon = regiment.icon ?? "";
  const box = regimentIconBox(-getRegimentWidth(regiment) / 2, -size, size * 2, icon);
  use.setAttribute("href", Icons.href(icon));
  for (const [name, value] of Object.entries({ x: box.x, y: box.y, width: box.size, height: box.size }))
    use.setAttribute(name, String(value));
}

/**
 * The regiment around its center, drawn at its scale 1 size into a viewport sized in em of the layer font:
 * the zoom resizes it whole, stroke and text included
 */
export function regimentContent(regiment: Regiment): string {
  const size = styles.military.options.boxSize;
  const w = getRegimentWidth(regiment);
  const h = size * 2;
  const x0 = -w / 2 - h; // the icon square is left of the box
  const em = (value: number) => `${rn(value / 100, 4)}em`; // the layer font is 100 at scale 1
  const icon = regiment.icon ?? "";
  const box = regimentIconBox(-w / 2, -size, h, icon);
  const name = styles.military.options.showNames
    ? `<text class="regimentName" x="${-size}" y="${rn(size * 2.3, 2)}" font-size="${rn(size * 1.6, 2)}" text-rendering="optimizeSpeed">${escapeHtml(regiment.name)}</text>`
    : "";
  return (
    `<svg x="${em(x0)}" y="${em(-size)}" width="${em(w + h)}" height="${em(h)}" viewBox="${x0} ${-size} ${w + h} ${h}" overflow="visible">` +
    `<rect x="${-w / 2}" y="${-size}" width="${w}" height="${h}"/>` +
    `<text class="regimentTotal" font-size="${h}" text-rendering="optimizeSpeed">${Military.getTotal(regiment)}</text>` +
    `<rect fill="currentColor" x="${x0}" y="${-size}" width="${h}" height="${h}"/>` +
    `<use class="regimentIcon" href="${escapeHtml(Icons.href(icon))}" x="${box.x}" y="${box.y}" width="${box.size}" height="${box.size}"/>` +
    name +
    "</svg>"
  );
}

export const drawMilitary = (layer: Layer): void => {
  log.time("drawMilitary");

  const markup: string[] = [];
  for (const state of pack.states) {
    if (!state.i || state.removed) continue;
    const visible = (state.military || []).filter(regiment => !regiment.hidden);
    if (visible.length) markup.push(armyMarkup(state.i, visible));
  }
  layer.getEl().innerHTML = markup.join("");

  log.timeEnd("drawMilitary");
};

/** Draw one regiment anew, or remove it if hidden */
export const drawRegiment = (reg: Regiment, stateId: number): void => {
  findEl(`regiment${stateId}-${reg.i}`)?.remove();
  if (reg.hidden) return;

  const army = findEl(`army${stateId}`);
  if (army) army.insertAdjacentHTML("beforeend", regimentMarkup(reg, stateId));
  else
    Layers.get("military")
      .find()
      ?.insertAdjacentHTML("beforeend", armyMarkup(stateId, [reg]));
};

function armyMarkup(stateId: number, regiments: Regiment[]): string {
  const stateColor = pack.states[stateId]?.color;
  const fill = stateColor?.[0] === "#" ? stateColor : "#999";
  const shade = color(fill)!.darker().formatHex();
  const content = regiments.map(regiment => regimentMarkup(regiment, stateId)).join("");
  return `<g id="army${stateId}" fill="${fill}" color="${shade}">${content}</g>`;
}

function regimentMarkup(reg: Regiment, stateId: number): string {
  const attrs = `id="regiment${stateId}-${reg.i}" data-name="${escapeHtml(reg.name)}" data-state="${stateId}" data-id="${reg.i}"`;
  return `<g ${attrs} transform="${regimentTransform(reg)}">${regimentContent(reg)}</g>`;
}

// move one regiment to another
export const moveRegiment = (reg: Regiment, x: number, y: number): void => {
  const el = findEl(`regiment${reg.state}-${reg.i}`);
  if (!el) return;

  const duration = Math.hypot(reg.x - x, reg.y - y) * 8;
  const from = { ...reg };
  reg.x = x;
  reg.y = y;
  select(el)
    .transition()
    .duration(duration)
    .ease(easeSinInOut)
    .attrTween(
      "transform",
      () => t => regimentTransform({ ...reg, x: rn(lerp(from.x, x, t), 2), y: rn(lerp(from.y, y, t), 2) })
    );
};
