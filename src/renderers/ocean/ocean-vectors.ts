// The ocean as svg: the canvas takes its pictures of it, and a copy of the map holds it as it is
import { curveBasisClosed, line } from "d3";
import { Grid } from "@/model/graph/grid-generator";
import { Ocean } from "@/model/physical/ocean-generator";
import { log } from "@/utils/logger";
import { rn } from "@/utils/number-utils";
import { round } from "@/utils/string-utils";
import { getCoastalBandReach, getCoastalBands } from "./coastal-bands";
import { getCoastalDistances, getCoastalWaves } from "./coastal-waves";

const attr = (name: string, value: string | number | null) => (value === null ? "" : ` ${name}="${value}"`);

/** The content of the layer's group, the lowest first; without the coast it is the sea of a map that has no land yet */
export function getOceanVectors({ hasCoast }: { hasCoast: boolean }): string {
  log.time("getOceanVectors");
  const { width, height } = options.map.graph;
  const { base, oceanLayers } = styles.ocean.groups;
  const parts = [
    /* html */ `<g id="oceanLayers" data-group="oceanLayers" fill-rule="evenodd"${attr("filter", oceanLayers.attrs.filter)}>
      <rect id="oceanBase" data-group="base" width="${width}" height="${height}"${attr("fill", base.attrs.fill)}/>
      ${hasCoast ? getRings() : ""}
    </g>`,
    getPattern()
  ];
  if (hasCoast) parts.push(getWaves(), getCoastalBands());
  log.timeEnd("getOceanVectors");
  return parts.join("");
}

/** The outline rings, stacked from the coast outwards so the overlap deepens the shade */
function getRings(): string {
  const limits = Ocean.getLimits(styles.ocean.groups.oceanLayers.options.outline);
  if (!limits.length) return "";

  const opacity = rn(0.4 / limits.length, 2);
  const lineGen = line().curve(curveBasisClosed);
  return Ocean.generate(limits)
    .map(({ rings }) => rings.map(ring => round(lineGen(ring) || "")).join(""))
    .filter(Boolean)
    .map(path => /* html */ `<path d="${path}" fill="#ecf2f9" fill-opacity="${opacity}"/>`)
    .join("");
}

function getPattern(): string {
  const { href, opacity } = styles.ocean.groups.pattern.attrs;
  if (!href) return "";
  const { width, height } = options.map.graph;
  return /* html */ `<g id="oceanPattern" data-group="oceanPattern">
    <pattern id="oceanic" width="100" height="100" patternUnits="userSpaceOnUse">
      <image id="oceanicPattern" data-group="pattern" width="100" height="100" href="${href}"${attr("opacity", opacity)}/>
    </pattern>
    <rect width="${width}" height="${height}" fill="url(#oceanic)"/>
  </g>`;
}

/** Sparse wave dashes clipped to the sea, with a clear gap along the coast */
function getWaves(): string {
  const { options: waves, attrs } = styles.ocean.groups.oceanWaves;
  if (!waves.render) return "";

  const { width, height } = options.map.graph;
  const { spacing, cells, features } = grid;
  const bandReach = getCoastalBandReach(styles.ocean.options.bands);
  const bandCells = bandReach / spacing;
  const distances = getCoastalDistances(cells.h, cells.c, waves.reach * 2 + bandCells);
  const distanceAt = (x: number, y: number): number => {
    const cell = Grid.findCell(x, y);
    if (cells.h[cell] >= 20 || features[cells.f[cell]]?.type === "lake") return 0;
    return distances[cell] ? Math.max(1, distances[cell] - bandCells) : Infinity;
  };

  const { type, density, length, reach } = waves;
  const { seed } = options.map;
  const path = getCoastalWaves({ width, height, spacing, distanceAt, type, density, length, reach, seed });
  if (!path) return "";

  const halo = rn((bandReach + waves.halo * spacing) * 2, 2);
  const land = pack.features
    .filter(feature => feature?.land)
    .map(feature => `<use href="#feature_${feature.i}" stroke-width="${halo}"/>`)
    .join("");
  const opacity = rn((attrs.opacity ?? 1) ** 2, 4); // it has always counted twice, and the styles are tuned to that
  return /* html */ `<mask id="waves-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}">
      <rect width="${width}" height="${height}" fill="white"/>
      <g fill="black" stroke="black" stroke-linejoin="round">${land}</g>
    </mask>
    <g id="oceanWaves" data-group="oceanWaves" opacity="${opacity}"${attr("filter", attrs.filter)}>
      <path d="${path}" fill="none" stroke="${attrs.stroke ?? "none"}" stroke-width="${attrs["stroke-width"] ?? 0.5}"${attr("stroke-dasharray", attrs["stroke-dasharray"])} stroke-linecap="round" mask="url(#waves-mask)"/>
    </g>`;
}
