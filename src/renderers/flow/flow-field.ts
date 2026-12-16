// A flow over the Map: winds or currents as a field of the climate raster, and the lines traced along it
import type { Point } from "@/model/graph/voronoi";
import { ClimateRaster } from "@/model/physical/climate/raster";
import type { Flow, Raster } from "@/types/climate";

interface FlowFieldOptions {
  seaOnly?: boolean; // currents live on the sea
  pace?: number; // the speed a fast flow has; told from the Map's own flow if not given
  tone?: Float32Array; // per sample: below zero cold or dry, above it warm or wet; or a wind's force
}

interface Streamline {
  points: Point[];
  speed: number; // mean, 0 to 1 of the pace
  tone: number;
}

const FAST = 0.9; // share of the Map's samples the pace is faster than
const STILL = 0.05; // of the pace: a flow this slow draws nothing
const SHORTEST = 0.4; // of the reach: the line of the slowest flow that is drawn
const PLAIN = 1 / 3; // a tone this near zero is neither low nor high

export class FlowField {
  readonly width: number; // of the Map
  readonly height: number;
  private readonly pace: number; // the speed a fast flow has: speeds are told against it
  private readonly seaOnly: boolean;
  private readonly tone: Float32Array | undefined;

  constructor(
    private readonly raster: Raster,
    private readonly flow: Flow,
    { seaOnly = false, tone, pace }: FlowFieldOptions = {}
  ) {
    this.width = raster.cols * raster.stepX;
    this.height = raster.rows * raster.stepY;
    this.pace = pace ?? this.getPace();
    this.seaOnly = seaOnly;
    this.tone = tone;
  }

  /** the flow at a Map point, in shares of the pace; null where nothing flows */
  at(x: number, y: number): [number, number] | null {
    if (x < 0 || y < 0 || x > this.width || y > this.height) return null;
    if (this.seaOnly && !this.isSea(x, y)) return null;
    const east = ClimateRaster.sample(this.flow.east, this.raster, x, y) / this.pace;
    const south = ClimateRaster.sample(this.flow.south, this.raster, x, y) / this.pace;
    return east || south ? [east, south] : null;
  }

  toneAt(x: number, y: number): number {
    return this.tone ? ClimateRaster.sample(this.tone, this.raster, x, y) : 0;
  }

  /** which of `shades` colours a tone takes: of two its sign decides, of three the middle one is for a tone near zero */
  static getShade(tone: number, shades: number): number {
    if (shades > 3) return Math.max(0, Math.min(shades - 1, Math.round(tone))); // a colour for each whole tone
    if (shades < 3) return shades > 1 && tone > 0 ? 1 : 0;
    return tone > PLAIN ? 2 : tone < -PLAIN ? 0 : 1;
  }

  /** evenly spread lines along the flow, each a `reach` long at the pace, none closer to another than `gap` */
  trace(gap: number, reach: number): Streamline[] {
    const { width, height } = this;
    const cell = gap / 2;
    const cols = Math.ceil(width / cell) + 1;
    const taken = new Uint8Array(cols * (Math.ceil(height / cell) + 1));
    const slot = (x: number, y: number) => Math.floor(y / cell) * cols + Math.floor(x / cell);
    const step = Math.max(1, gap / 5);
    const lines: Streamline[] = [];

    for (let y = gap / 2, row = 0; y < height; y += gap, row++) {
      for (let x = row % 2 ? gap : gap / 2; x < width; x += gap) {
        if (taken[slot(x, y)]) continue;
        const points: Point[] = [[x, y]];
        const own = new Set<number>([slot(x, y)]);
        let [px, py] = [x, y];
        let speeds = 0;
        // slow flows draw shorter lines
        for (let length = 0; length < reach; ) {
          const flow = this.at(px, py);
          if (!flow) break;
          const speed = Math.hypot(flow[0], flow[1]);
          if (speed < STILL) break;
          px += (flow[0] / speed) * step;
          py += (flow[1] / speed) * step;
          const at = slot(px, py);
          if (px < 0 || py < 0 || px > width || py > height || (taken[at] && !own.has(at))) break;
          own.add(at);
          points.push([px, py]);
          speeds += speed;
          length += step / Math.max(SHORTEST, Math.min(1, speed));
        }
        if (points.length < 4) continue;
        for (const at of own) taken[at] = 1;
        const [mx, my] = points[points.length >> 1];
        lines.push({ points, speed: Math.min(1, speeds / (points.length - 1)), tone: this.toneAt(mx, my) });
      }
    }
    return lines;
  }

  private getPace(): number {
    const { raster } = this;
    const { east, south } = this.flow;
    const speeds: number[] = [];
    for (let j = raster.oy; j < raster.oy + raster.rows; j++) {
      for (let i = raster.ox, k = j * raster.nx + i; i < raster.ox + raster.cols; i++, k++) {
        const speed = Math.hypot(east[k], south[k]);
        if (speed) speeds.push(speed);
      }
    }
    speeds.sort((a, b) => a - b);
    return speeds[Math.floor(speeds.length * FAST)] || 1;
  }

  private isSea(x: number, y: number): boolean {
    const { raster } = this;
    const i = Math.max(0, Math.min(raster.nx - 1, Math.floor(x / raster.stepX) + raster.ox));
    const j = Math.max(0, Math.min(raster.ny - 1, Math.floor(y / raster.stepY) + raster.oy));
    return raster.sea[j * raster.nx + i] === 1;
  }
}
