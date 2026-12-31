// The Winds and Currents layers: live trails, or still arrows by choice, for reduced motion and in exports.
// Under the currents the sea can be shaded by what they bring: warmer or colder than its latitude
import { type ContourMultiPolygon, contours, interpolateRgb, mean, range, rollup } from "d3";
import { BEAUFORT_COLORS } from "@/data/beaufort";
import { Climate } from "@/model/physical/climate/climate";
import { Winds } from "@/model/physical/climate/winds";
import type { Feature } from "@/model/physical/features-generator";
import { CALM, ClimateDisplay, STORMY } from "@/renderers/climate-display";
import type { Layer } from "@/renderers/layers/layer";
import type { Raster } from "@/types/climate";
import { ensureEl, findEl } from "@/utils/node-utils";
import { rn } from "@/utils/number-utils";
import { FlowAnimation, type FlowLook } from "./flow/flow-animation";
import { FlowField } from "./flow/flow-field";

type FlowLayer = "winds" | "currents";

const WARMER = 3; // °C a current brings for the full tone; under a third of it the water is neither warm nor cold
const BRISK = 6; // the wind force whose trails run at the full pace
const WET = 0.45; // of the water the air can hold: a wind with less is a dry one
const LINE_GAP = 30; // Map px between streamlines at density 1
const LINE_REACH = 60; // Map px a streamline runs at length 1
const HEAD = 3.2; // Map px, arrowhead
const SHADES = range(1, 10.5, 0.5); // °C off its latitude: the sea is a shade deeper at each
const SHADING = 0.8; // opacity of the deepest shade
const LIGHTER = 0.65; // how far the trails of warm and cold water go towards white over the shading
const STORM_SHADES = range(6).map(step => 1 + step / 6); // of the storms that begin to be shaded, up to the most there are
const STORM_SHADING = 0.7; // opacity of the deepest of them
const CALM_SHADES = range(5).map(step => CALM + step / 10); // of the calm of the sea
const CALM_SHADING = 0.6;

export function drawFlow(layer: Layer): void {
  const id = layer.id as FlowLayer;
  const isStill = styles[id].options.display === "arrows";
  const shores = getShores();
  ensureEl("sea").innerHTML = getSeaMask(shores);
  if (isStill || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    FlowAnimation.stop(id);
    layer.getEl().innerHTML = getShading(id) + getLines(id);
    return;
  }
  layer.getEl().innerHTML = getShading(id);
  FlowAnimation.start(id, getField(id), getLook(id), id === "currents" ? getLand(shores) : undefined);
}

export function removeFlow(layer: Layer): void {
  FlowAnimation.stop(layer.id);
  layer.getEl().replaceChildren();
}

/** the arrows of the flow layers that are animated, drawn into a clone of the Map */
export function drawFlowLines(root: ParentNode, layers: Layer[]): void {
  for (const layer of layers) {
    const group = layer.find(root);
    if (group && FlowAnimation.isOn(layer.id)) group.insertAdjacentHTML("beforeend", getLines(layer.id as FlowLayer));
  }
}

function getField(id: FlowLayer): FlowField {
  if (id === "winds") {
    const { raster, wind, windSpeed, humidity } = Climate.at(ClimateDisplay.getDay());
    const force = windSpeed.map(Winds.getForce);
    // along the prevailing wind, as fast as it blows with its storms
    const blow = (part: Float32Array) =>
      part.map((speed, k) => (speed * force[k]) / (Math.hypot(wind.east[k], wind.south[k]) || 1));
    const tone = styles.winds.options.colorBy === "force" ? force : humidity.map(share => share - WET);
    return new FlowField(raster, { east: blow(wind.east), south: blow(wind.south) }, { tone, pace: BRISK });
  }
  const { raster, current } = Climate.at(ClimateDisplay.getDay());
  const { warmth } = Climate.at(null); // warm and cold are told for the year
  return new FlowField(raster, current, { seaOnly: true, tone: warmth.map(degrees => degrees / WARMER) });
}

function getLook(id: FlowLayer): FlowLook {
  const { attrs } = styles[id];
  const { density, length, speed, width } = styles[id].options;
  const { cold, warm, neutral, shading } = styles.currents.options;
  const overShade = (color: string) => (shading ? interpolateRgb(color, "#ffffff")(LIGHTER) : color); // or the shade of its own colour hides it
  const colors = id === "winds" ? getWindColors() : [overShade(cold), neutral, overShade(warm)];
  return { colors, opacity: attrs.opacity ?? 1, density, length, speed, width };
}

function getWindColors(): readonly string[] {
  const { colorBy, dry, wet } = styles.winds.options;
  return colorBy === "force" ? BEAUFORT_COLORS : [dry, wet];
}

function getShading(id: FlowLayer): string {
  if (!styles[id].options.shading) return "";
  return id === "winds" ? getStormShading() + getCalmShading() : getSeaShading();
}

/** the sea the currents warm and cool: areas over one another, each a shade on top of the last */
function getSeaShading(): string {
  const { warm, cold } = styles.currents.options;
  const { raster, warmth } = Climate.at(null);
  const warmer = ClimateDisplay.overSea(raster, warmth);

  const colder = warmer.map(value => -value);
  return `<g class="warmthShading" mask="url(#sea)" ${getShadeAttrs(SHADES, SHADING)}>${getShades(raster, warmer, SHADES, warm)}${getShades(raster, colder, SHADES, cold)}</g>`;
}

/** the sea where sailing ships lie becalmed: the calmer, the deeper */
function getCalmShading(): string {
  const { raster } = Climate.at(ClimateDisplay.getDay());
  const shades = getShades(raster, ClimateDisplay.getCalm(), CALM_SHADES, styles.winds.options.calms);
  return `<g class="calmShading" mask="url(#sea)" ${getShadeAttrs(CALM_SHADES, CALM_SHADING)}>${shades}</g>`;
}

/** where the storms of the middle latitudes and the hurricanes are at their worst, on land and sea alike */
function getStormShading(): string {
  const { storms, hurricanes } = styles.winds.options;
  const climate = Climate.at(ClimateDisplay.getDay());
  const { raster } = climate;
  const { nx, ox, oy, cols, rows } = raster;
  const getShare = (speeds: Float32Array, stormy: number) =>
    Float32Array.from(
      { length: cols * rows },
      (_, n) => speeds[(Math.floor(n / cols) + oy) * nx + (n % cols) + ox] / stormy
    );
  const fronts = getShades(raster, getShare(climate.fronts, STORMY.fronts), STORM_SHADES, storms);
  const cyclones = getShades(raster, getShare(climate.hurricanes, STORMY.hurricanes), STORM_SHADES, hurricanes);
  return `<g class="stormShading" ${getShadeAttrs(STORM_SHADES, STORM_SHADING)}>${fronts}${cyclones}</g>`;
}

/** the areas where the values, one per sample of the Map's part of the raster, reach each of the levels */
function getShades(
  { cols, rows, stepX, stepY }: Raster,
  values: Float32Array,
  levels: number[],
  color: string
): string {
  const toPath = ({ coordinates }: ContourMultiPolygon) =>
    coordinates
      .flat()
      .map(ring => `M${ring.map(([x, y]) => `${rn(x * stepX, 1)} ${rn(y * stepY, 1)}`).join("L")}Z`)
      .join("");
  const areas = contours().size([cols, rows]).thresholds(levels)([...values]);
  const paths = areas.map(toPath).filter(Boolean);
  return `<g fill="${color}">${paths.map(path => `<path d="${path}"/>`).join("")}</g>`;
}

/** all the shades together make the deepest one */
function getShadeAttrs(levels: number[], deepest: number): string {
  return `fill-rule="evenodd" fill-opacity="${rn(1 - (1 - deepest) ** (1 / levels.length), 4)}"`;
}

/** the shores of the water that has currents: the islands, and the giant lakes among them */
function getShores(): Feature[] {
  const { lakes, nx, ox, oy, stepX, stepY } = Climate.at(null).raster;
  const { i: cells, f, p } = pack.cells;
  const inGiant = rollup(
    cells,
    v => mean(v, i => (lakes[(Math.floor(p[i][1] / stepY) + oy) * nx + Math.floor(p[i][0] / stepX) + ox] ? 1 : 0))!,
    i => f[i]
  );
  return pack.features.filter(
    feature => feature && (feature.type === "island" || (feature.type === "lake" && inGiant.get(feature.i)! >= 0.5))
  );
}

function getSeaMask(shores: Feature[]): string {
  const uses = shores.map(({ i, type }) => `<use href="#feature_${i}" fill="${type === "lake" ? "white" : "black"}"/>`);
  return `<rect width="100%" height="100%" fill="white"/>${uses.join("")}`;
}

/** the land the live currents are wiped off, of the shared feature paths: an even-odd fill leaves the giant lakes open */
function getLand(shores: Feature[]): Path2D {
  return new Path2D(shores.map(({ i }) => findEl(`feature_${i}`)?.getAttribute("d") ?? "").join(""));
}

/** tells the water that has currents from the land, to a Map pixel */
function getOpenSea(): (x: number, y: number) => boolean {
  const { width, height } = options.map.graph;
  const context = new OffscreenCanvas(width, height).getContext("2d")!;
  context.fill(getLand(getShores()), "evenodd");
  const { data } = context.getImageData(0, 0, width, height);
  return (x, y) => data[(Math.floor(y) * width + Math.floor(x)) * 4 + 3] < 128;
}

function getLines(id: FlowLayer): string {
  const { colors, density, length, width } = getLook(id);
  const isOpen = id === "currents" ? getOpenSea() : undefined; // a current ends at the shore, with its head
  const lines = getField(id).trace(LINE_GAP / Math.sqrt(density), LINE_REACH * length, isOpen);
  const paths = lines
    .map(({ points, speed, tone }) => {
      const [[fromX, fromY], [x, y]] = points.slice(-2);
      const angle = Math.atan2(y - fromY, x - fromX);
      const barb = (turn: number) =>
        `${rn(x - HEAD * Math.cos(angle + turn), 1)} ${rn(y - HEAD * Math.sin(angle + turn), 1)}`;
      const path = `M${points.map(([px, py]) => `${rn(px, 1)} ${rn(py, 1)}`).join("L")}M${barb(0.5)}L${rn(x, 1)} ${rn(y, 1)}L${barb(-0.5)}`;
      const color = colors[FlowField.getShade(tone, colors.length)];
      return `<path d="${path}" stroke="${color}" stroke-width="${rn(width * (0.7 + 0.3 * speed), 2)}" stroke-opacity="${rn(0.6 + 0.4 * speed, 2)}"/>`;
    })
    .join("");
  return id === "currents" ? `<g class="flowLines" mask="url(#sea)">${paths}</g>` : paths;
}
