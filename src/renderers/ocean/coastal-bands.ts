import type { StylesData } from "@/types/styles";

type CoastalBands = StylesData["ocean"]["options"]["bands"];

export function getCoastalBandReach(bands: CoastalBands): number {
  return bands.render && bands.opacity > 0 ? bandRadius(bands, bands.count) : 0;
}

function bandRadius(bands: CoastalBands, index: number): number {
  return bands.spacing * (index + 0.15 * index * (index - 1));
}

export function getCoastalBands(): string {
  const { bands } = styles.ocean.options;
  if (!bands.render) return "";

  const { width, height } = options.map.graph;
  const land = pack.features.filter(feature => feature?.land);
  const coasts = land.filter(feature => feature.subtype !== "lake_island");
  const uses = coasts.map(feature => `<use href="#feature_${feature.i}"/>`).join("");
  const strokes: string[] = [];
  const shades: string[] = [];
  // Draw each width across all islands before the next, so bands merge in narrow straits.
  for (let i = bands.count; i >= 1; i--) {
    const radius = bandRadius(bands, i);
    // the dark line is the band's outer edge, so it cannot be wider than the band itself
    const edge = Math.min(bands.width, radius);
    strokes.push(
      `<g stroke="white" stroke-width="${2 * radius}">${uses}</g>`,
      `<g stroke="black" stroke-width="${2 * Math.max(radius - edge, 0)}">${uses}</g>`
    );
    const lightness = Math.round(255 * (1 - (i - 1) / bands.count));
    shades.push(`<g stroke="rgb(${lightness},${lightness},${lightness})" stroke-width="${2 * radius}">${uses}</g>`);
  }

  const size = `width="${width}" height="${height}"`;
  const mask = (name: string, content: string) =>
    `<mask id="coastal-bands-${name}" maskUnits="userSpaceOnUse" x="0" y="0" ${size}>${content}</mask>`;
  const lines = (paths: string[]) =>
    `<g fill="none" stroke-linejoin="round" stroke-linecap="round">${paths.join("")}</g>`;
  const islands = land.map(feature => `<use href="#feature_${feature.i}" fill="black"/>`).join("");
  return /* html */ `${mask("mask", `<rect ${size} fill="white"/>${islands}`)}
    ${mask("lines", lines(strokes))}
    ${mask("shade", lines(shades))}
    <g id="oceanBands" data-group="oceanBands" mask="url(#coastal-bands-mask)" opacity="${bands.opacity}">
      <rect ${size} data-band="shade" fill="${bands.shore}" fill-opacity="${bands.shade}" mask="url(#coastal-bands-shade)"/>
      <rect ${size} fill="${bands.color}" mask="url(#coastal-bands-lines)"/>
    </g>`;
}
