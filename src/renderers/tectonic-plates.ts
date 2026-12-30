// Picture of a tectonic world: sea and land in calm colours, plate borders by what they do, drift arrows on top
import { Grid } from "@/model/graph/grid-generator";
import { type BorderType, getBorderType } from "@/model/physical/tectonics/plate-borders";
import type { PlateDrift, PlateMap } from "@/model/physical/tectonics/plates";
import type { Point } from "@/types/global";
import type { GridGraph } from "@/types/grid-graph";
import { SEA_LEVEL } from "@/utils/height-utils";
import { minmax } from "@/utils/number-utils";
import { getBlends } from "@/utils/raster-utils";

type RGB = readonly [number, number, number];

const SEAS: RGB[] = [
  [176, 200, 217],
  [187, 209, 224],
  [167, 192, 211],
  [181, 206, 215]
];
const LOWLAND: RGB = [226, 217, 190];
const HIGHLAND: RGB = [141, 112, 84];
const HIGHEST = 75; // height drawn in the full highland colour

export const PLATE_BORDERS = {
  colliding: [192, 80, 77],
  parting: [63, 111, 168],
  sliding: [138, 138, 138]
} as const satisfies Record<BorderType, RGB>;

export const DEFAULT_WIDTH = 450; // of a canvas not on screen

interface Size {
  width: number;
  height: number;
}

/** a tectonic world and the graph it lies on */
export interface PlatesView extends PlateMap {
  graph: GridGraph;
  size: Size;
  heights: Uint8Array;
  closing: Float32Array; // as in TectonicWorld
  middles: number[]; // by plate: the cell its arrow starts from, -1 for none
}

export function drawTectonicPlates(
  canvas: HTMLCanvasElement,
  view: PlatesView,
  density = window.devicePixelRatio || 1
): void {
  const { width, height } = view.size;
  canvas.width = Math.round((canvas.clientWidth || DEFAULT_WIDTH) * density);
  canvas.height = Math.round((canvas.width * height) / width);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.putImageData(paintWorld(view, canvas.width, canvas.height, Math.ceil(density)), 0, 0);
  for (let plate = 0; plate < view.plates.length; plate++) drawDrift(ctx, view, plate, density);
}

// pixels blend the four cells around them, so coasts and borders come out as lines and not as steps of cells
function paintWorld(
  { graph, size, plateOf, heights, closing }: PlatesView,
  width: number,
  height: number,
  borderWidth: number
): ImageData {
  const raster = Grid.getRaster(graph, size.width, size.height);
  const image = new ImageData(width, height);
  const plates = new Uint8Array(width * height);
  const speeds = new Float32Array(width * height);
  const columns = getBlends(width, raster.width);
  const cells = [0, 0, 0, 0];
  const weights = [0, 0, 0, 0];

  let pixel = 0;
  for (const { from: top, to: bottom, share: down } of getBlends(height, raster.height)) {
    for (const { from: left, to: right, share: across } of columns) {
      cells[0] = raster.cells[top * raster.width + left];
      cells[1] = raster.cells[top * raster.width + right];
      cells[2] = raster.cells[bottom * raster.width + left];
      cells[3] = raster.cells[bottom * raster.width + right];
      weights[0] = (1 - across) * (1 - down);
      weights[1] = across * (1 - down);
      weights[2] = (1 - across) * down;
      weights[3] = across * down;

      let elevation = 0;
      let speed = 0;
      let speedWeight = 0;
      let most = 0;
      for (let i = 0; i < 4; i++) {
        elevation += heights[cells[i]] * weights[i];
        if (!Number.isNaN(closing[cells[i]])) {
          speed += closing[cells[i]] * (weights[i] + 0.01);
          speedWeight += weights[i] + 0.01;
        }
        let share = 0;
        for (let j = 0; j < 4; j++) if (plateOf[cells[j]] === plateOf[cells[i]]) share += weights[j];
        if (share <= most) continue;
        most = share;
        plates[pixel] = plateOf[cells[i]];
      }
      speeds[pixel] = speedWeight ? speed / speedWeight : 0;
      setPixel(image, pixel, getGroundColor(elevation, plates[pixel]));
      pixel++;
    }
  }

  for (let y = 0, pixel = 0; y < height; y++) {
    for (let x = 0; x < width; x++, pixel++) {
      const plate = plates[pixel];
      const isBorder =
        plates[y * width + Math.max(x - borderWidth, 0)] !== plate ||
        plates[y * width + Math.min(x + borderWidth, width - 1)] !== plate ||
        plates[Math.max(y - borderWidth, 0) * width + x] !== plate ||
        plates[Math.min(y + borderWidth, height - 1) * width + x] !== plate;
      if (isBorder) setPixel(image, pixel, getBorderColor(speeds[pixel]));
    }
  }
  return image;
}

function setPixel(image: ImageData, pixel: number, [r, g, b]: RGB): void {
  image.data[pixel * 4] = r;
  image.data[pixel * 4 + 1] = g;
  image.data[pixel * 4 + 2] = b;
  image.data[pixel * 4 + 3] = 255;
}

function getGroundColor(elevation: number, plate: number): RGB {
  if (elevation < SEA_LEVEL - 0.5) return SEAS[plate % SEAS.length];
  const t = minmax((elevation - SEA_LEVEL) / (HIGHEST - SEA_LEVEL), 0, 1);
  const mix = (channel: 0 | 1 | 2) => LOWLAND[channel] + (HIGHLAND[channel] - LOWLAND[channel]) * t;
  return [mix(0), mix(1), mix(2)];
}

function getBorderColor(speed: number): RGB {
  return PLATE_BORDERS[getBorderType(speed)];
}

const ARROW_LENGTH = { still: 8, fastest: 58 }; // px
export const ARROW_HEAD = 6;
export const MIN_SPEED = 0.05;

/** arrows shrink on a small canvas */
export const getArrowScale = (canvas: HTMLCanvasElement) =>
  minmax((canvas.clientWidth || DEFAULT_WIDTH) / DEFAULT_WIDTH, 0.6, 1);

/** an arrow from a point of an area, kept whole by the edges of the area; longer for a faster plate */
export function layArrow([startX, startY]: Point, { angle, speed }: PlateDrift, size: Size, scale: number) {
  const length = (ARROW_LENGTH.still + (ARROW_LENGTH.fastest - ARROW_LENGTH.still) * speed) * scale;
  const dx = Math.cos(angle) * length;
  const dy = Math.sin(angle) * length;
  const keepIn = (start: number, reach: number, max: number) =>
    minmax(start, ARROW_HEAD * scale - Math.min(reach, 0), max - ARROW_HEAD * scale - Math.max(reach, 0));
  const x = keepIn(startX, dx, size.width);
  const y = keepIn(startY, dy, size.height);
  return { x, y, tipX: x + dx, tipY: y + dy };
}

/** a plate's drift arrow in CSS pixels of the canvas; null for a plate with no cells */
export function getDriftArrow(canvas: HTMLCanvasElement, { graph, plates, middles, size }: PlatesView, plate: number) {
  if (middles[plate] < 0) return null;
  const [x, y] = graph.points[middles[plate]];
  const width = canvas.clientWidth || DEFAULT_WIDTH;
  const height = (width * size.height) / size.width;
  const start: Point = [(x / size.width) * width, (y / size.height) * height];
  return layArrow(start, plates[plate], { width, height }, getArrowScale(canvas));
}

/** the drift that puts the tip of an arrow at a point */
export function getDrift(arrow: { x: number; y: number }, tipX: number, tipY: number, scale: number): PlateDrift {
  const length = Math.hypot(tipX - arrow.x, tipY - arrow.y) / scale;
  const speed = (length - ARROW_LENGTH.still) / (ARROW_LENGTH.fastest - ARROW_LENGTH.still);
  return { angle: Math.atan2(tipY - arrow.y, tipX - arrow.x), speed: minmax(speed, MIN_SPEED, 1) };
}

function drawDrift(ctx: CanvasRenderingContext2D, view: PlatesView, plate: number, density: number): void {
  const arrow = getDriftArrow(ctx.canvas, view, plate);
  if (!arrow) return;
  const { x, y, tipX, tipY } = arrow;
  const scale = getArrowScale(ctx.canvas);

  ctx.save();
  ctx.scale(density, density);
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(tipY - y, tipX - x));
  ctx.scale(scale, scale);
  ctx.lineCap = ctx.lineJoin = "round";
  const length = Math.hypot(tipX - x, tipY - y) / scale;
  for (const [color, lineWidth, radius] of [
    ["rgba(255, 255, 255, 0.85)", 4.5, 4.4],
    ["#3d3d3d", 1.8, 3]
  ] as const) {
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(length, 0);
    ctx.moveTo(length - ARROW_HEAD, -ARROW_HEAD * 0.65);
    ctx.lineTo(length, 0);
    ctx.lineTo(length - ARROW_HEAD, ARROW_HEAD * 0.65);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.restore();
}
