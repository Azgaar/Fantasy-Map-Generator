// A flow over the Map: winds or currents as a field of the climate raster, and the lines traced along it
import type { Point } from "@/model/graph/voronoi";
import { ClimateRaster } from "@/model/physical/climate/raster";
import type { Flow, Raster } from "@/types/climate";

interface FlowFieldOptions {
  seaOnly?: boolean; // currents live on the sea: they run on under the coast, for a mask of the shores to cut them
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
const ASHORE = 1; // blur radius in samples a sea flow is carried under the coast with: the raster's coast is rougher than the Map's

export class FlowField {
  readonly width: number; // of the Map
  readonly height: number;
  private readonly pace: number; // the speed a fast flow has: speeds are told against it
  private readonly flow: Flow;
  private readonly tone: Float32Array | undefined;

  constructor(
    private readonly raster: Raster,
    flow: Flow,
    { seaOnly = false, tone, pace }: FlowFieldOptions = {}
  ) {
    this.width = raster.cols * raster.stepX;
    this.height = raster.rows * raster.stepY;
    this.flow = flow;
    this.pace = pace ?? this.getPace();
    this.tone = tone;
    if (!seaOnly) return;
    const ashore = this.getAshore();
    this.flow = { east: ashore(flow.east), south: ashore(flow.south) };
    this.tone = tone && ashore(tone);
  }

  /** the flow at a Map point, in shares of the pace; null where nothing flows */
  at(x: number, y: number): [number, number] | null {
    if (x < 0 || y < 0 || x > this.width || y > this.height) return null;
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

  /**
   * evenly spread lines along the flow, each a `reach` long at the pace, none closer to another than `gap`;
   * a line ends at the edge of what `isOpen` tells is open to the flow
   */
  trace(gap: number, reach: number, isOpen: (x: number, y: number) => boolean = () => true): Streamline[] {
    const { width, height } = this;
    const cell = gap / 2;
    const cols = Math.ceil(width / cell) + 1;
    const taken = new Uint8Array(cols * (Math.ceil(height / cell) + 1));
    const slot = (x: number, y: number) => Math.floor(y / cell) * cols + Math.floor(x / cell);
    const step = Math.max(1, gap / 5);
    const lines: Streamline[] = [];

    for (let y = gap / 2, row = 0; y < height; y += gap, row++) {
      for (let x = row % 2 ? gap : gap / 2; x < width; x += gap) {
        if (taken[slot(x, y)] || !isOpen(x, y)) continue;
        const points: Point[] = [[x, y]];
        const own = new Set<number>([slot(x, y)]);
        let [px, py] = [x, y];
        let speeds = 0;
        // slow flows draw shorter lines; a step cut by what is closed is the last
        for (let length = 0, ahead = step; length < reach && ahead === step; ) {
          const flow = this.at(px, py);
          if (!flow) break;
          const speed = Math.hypot(flow[0], flow[1]);
          if (speed < STILL) break;
          const [dx, dy] = [flow[0] / speed, flow[1] / speed];
          ahead = this.getOpenWay(px, py, dx, dy, step, isOpen);
          if (ahead < 1) break;
          px += dx * ahead;
          py += dy * ahead;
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

  /** how far of a step from a point the way is open, to half a Map pixel */
  private getOpenWay(
    x: number,
    y: number,
    dx: number,
    dy: number,
    step: number,
    isOpen: (x: number, y: number) => boolean
  ) {
    if (isOpen(x + dx * step, y + dy * step)) return step;
    let [open, closed] = [0, step];
    while (closed - open > 0.5) {
      const middle = (open + closed) / 2;
      if (isOpen(x + dx * middle, y + dy * middle)) open = middle;
      else closed = middle;
    }
    return open;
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

  /** carries a field of the sea on to the samples near it: each takes the mean of the sea around */
  private getAshore(): (field: Float32Array) => Float32Array {
    const { nx, ny, sea } = this.raster;
    const water = ClimateRaster.blur(Float32Array.from(sea), nx, ny, ASHORE);
    return field => {
      const around = ClimateRaster.blur(
        field.map((value, k) => (sea[k] ? value : 0)),
        nx,
        ny,
        ASHORE
      );
      return field.map((value, k) => (sea[k] ? value : water[k] > 0.01 ? around[k] / water[k] : 0));
    };
  }
}
