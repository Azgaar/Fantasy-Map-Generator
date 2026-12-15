// The Winds and Currents layers: live trails, or still arrows by choice, for reduced motion and in exports.
// Under the currents the sea can be shaded by what they bring: warmer or colder than its latitude
import { blur2, type ContourMultiPolygon, contours, interpolateRgb, mean, range, rollup } from "d3";
import { BEAUFORT_COLORS } from "@/data/beaufort";
import { Climate } from "@/model/physical/climate/climate";
import { Winds } from "@/model/physical/climate/winds";
import type { Layer } from "@/renderers/layer";
import type { Raster } from "@/types/climate";
import { ensureEl } from "@/utils/node-utils";
import { rn } from "@/utils/number-utils";
import { ClimateDisplay } from "./climate-display";
import { FlowAnimation, type FlowLook } from "./flow/flow-animation";
import { FlowField } from "./flow/flow-field";

type FlowLayer = "winds" | "currents";

const WARMER = 3; // °C a current brings for the full tone; under a third of it the water is neither warm nor cold
const WET = 0.45; // of the water the air can hold: a wind with less is a dry one
const LINE_GAP = 30; // Map px between streamlines at density 1
const LINE_REACH = 60; // Map px a streamline runs at length 1
const HEAD = 3.2; // Map px, arrowhead
const SHADES = range(1, 10.5, 0.5); // °C off its latitude: the sea is a shade deeper at each
const SHADING = 0.8; // opacity of the deepest shade
const LIGHTER = 0.65; // how far the trails of warm and cold water go towards white over the shading
const SMOOTH = 1; // raster samples the sea is blurred over, enough to reach the coast

export function drawFlow(layer: Layer): void {
  const id = layer.id as FlowLayer;
  const isStill = styles[id].options.display === "arrows";
  if (isStill || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    FlowAnimation.stop(id);
    layer.getEl().innerHTML = getShading(id) + getLines(id);
    return;
  }
  layer.getEl().innerHTML = getShading(id);
  FlowAnimation.start(id, getField(id), getLook(id));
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
    const isForce = styles.winds.options.colorBy === "force";
    const tone = isForce ? windSpeed.map(Winds.getForce) : humidity.map(share => share - WET);
    return new FlowField(raster, wind, { tone });
  }
  const { raster, current, warmth } = Climate.at(null);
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

/** the sea the currents warm and cool: areas over one another, each a shade on top of the last */
function getShading(id: FlowLayer): string {
  const { warm, cold, shading } = styles.currents.options;
  if (id !== "currents" || !shading) return "";
  const { raster, warmth } = Climate.at(null);
  const { nx, ox, oy, cols, rows, stepX, stepY } = raster;

  // blurred over the sea alone, so it runs on under the coast, where the mask cuts it
  const degrees = new Float32Array(cols * rows);
  const sea = new Float32Array(cols * rows);
  for (let j = 0, n = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++, n++) {
      const k = (j + oy) * nx + i + ox;
      sea[n] = raster.sea[k];
      degrees[n] = raster.sea[k] ? warmth[k] : 0;
    }
  }
  blur2({ data: degrees, width: cols, height: rows }, SMOOTH);
  blur2({ data: sea, width: cols, height: rows }, SMOOTH);
  const warmer = degrees.map((sum, n) => (sea[n] > 0.01 ? sum / sea[n] : 0));

  const toPath = ({ coordinates }: ContourMultiPolygon) =>
    coordinates
      .flat()
      .map(ring => `M${ring.map(([x, y]) => `${rn(x * stepX, 1)} ${rn(y * stepY, 1)}`).join("L")}Z`)
      .join("");
  const shade = (values: Float32Array, color: string) => {
    const areas = contours().size([cols, rows]).thresholds(SHADES)([...values]);
    const paths = areas.map(toPath).filter(Boolean);
    return `<g fill="${color}">${paths.map(path => `<path d="${path}"/>`).join("")}</g>`;
  };
  ensureEl("sea").innerHTML = getSeaMask(raster);
  const opacity = rn(1 - (1 - SHADING) ** (1 / SHADES.length), 4); // all of them together make the shading
  return `<g mask="url(#sea)" fill-rule="evenodd" fill-opacity="${opacity}">${shade(warmer, warm)}${shade(
    warmer.map(value => -value),
    cold
  )}</g>`;
}

/** the water that has currents: the sea and the giant lakes */
function getSeaMask({ lakes, nx, ox, oy, stepX, stepY }: Raster): string {
  const { i: cells, f, p } = pack.cells;
  const inGiant = rollup(
    cells,
    v => mean(v, i => (lakes[(Math.floor(p[i][1] / stepY) + oy) * nx + Math.floor(p[i][0] / stepX) + ox] ? 1 : 0))!,
    i => f[i]
  );
  const uses = pack.features.map(feature => {
    if (!feature || feature.type === "ocean") return "";
    if (feature.type === "lake" && inGiant.get(feature.i)! < 0.5) return "";
    return `<use href="#feature_${feature.i}" fill="${feature.type === "lake" ? "white" : "black"}"/>`;
  });
  return `<rect width="100%" height="100%" fill="white"/>${uses.join("")}`;
}

function getLines(id: FlowLayer): string {
  const { colors, density, length, width } = getLook(id);
  const lines = getField(id).trace(LINE_GAP / Math.sqrt(density), LINE_REACH * length);
  return lines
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
}
