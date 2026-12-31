// Tectonic heightmap: drifting plates carry continents of crust blocks, their borders raise ranges, arcs and
// rifts, and rivers cut the land. A pure function of the graph, the seed and the settings
import Alea from "alea";
import type { MapData, TectonicSettings } from "@/model/options/options-schema";
import type { GridGraph } from "@/types/grid-graph";
import { SEA_LEVEL } from "@/utils/height-utils";
import { ease, minmax, rn } from "@/utils/number-utils";
import { getBorderRelief, getMovement } from "./border-relief";
import {
  type CrustSample,
  createFrame,
  type Frame,
  findPlate,
  type Hotspot,
  layBlocks,
  layHotspots,
  type PlateBody,
  sampleCrust
} from "./crust";
import { erode } from "./erosion";
import { bell, createNoise, type Noise } from "./noise";
import { mergeScraps } from "./plate-borders";
import { createPlates, getOpenSides, getVelocity, type Plate, type PlateMap } from "./plates";

/** the heightmap id the generator is chosen by */
export const TECTONICS_ID = "tectonics";

const LOWEST_SEA = 0.42; // crust the sea never drops below, or the ocean floor would show as speckled islands
const BORDER_REACH = 26; // map units from a border its relief is looked for

interface TectonicWorld extends PlateMap {
  plates: Plate[];
  heights: Uint8Array;
  closing: Float32Array; // cells along plate borders: how fast the plates close in, NaN off the borders
}

/** what a point gets from the borders of its plate */
interface BorderRelief {
  uplift: number;
  crust: number;
  closing: number;
  isBorder: boolean;
}

type Size = Pick<MapData["graph"], "width" | "height">;

class TectonicsModule {
  /** the settings a seed gives by itself */
  rollSettings(seed: string): TectonicSettings {
    const random = Alea(`${seed}-settings`);
    // the mean of two rolls: middle values come up more often
    const roll = (min: number, max: number, step: number) =>
      rn(Math.round((min + ((max - min) * (random() + random())) / 2) / step) * step, 2);

    return {
      plates: roll(5, 15, 1),
      continental: roll(0.25, 0.8, 0.05),
      land: roll(0.2, 0.55, 0.01),
      mountains: roll(0.7, 1.6, 0.1),
      roughness: roll(0.2, 0.9, 0.05),
      age: roll(0, 0.7, 0.05),
      layout: "auto",
      edges: "auto"
    };
  }

  generate(graph: GridGraph, seed: string, settings: TectonicSettings | null, size: Size): TectonicWorld {
    return new WorldBuilder(graph, seed, settings ?? this.rollSettings(seed), size).build();
  }
}

/** one run of the generator. Lengths are in map units: 1% of the square root of the map area */
class WorldBuilder {
  private readonly unit: number;
  private readonly plates: Plate[];
  private readonly bodies: PlateBody[];
  private readonly hotspots: Hotspot[];
  private readonly frame: Frame;
  private readonly plateNoise: Noise;
  private readonly coastNoise: Noise;
  private readonly reliefNoise: Noise;

  // by cell
  private readonly plateOf: Uint8Array;
  private readonly closing: Float32Array;
  private readonly level: Float64Array; // crust with a ragged coast
  private readonly floor: Float64Array; // the same with an even sea floor
  private readonly uplift: Float64Array;

  // of the point at hand
  private readonly powers: Float64Array; // against every plate
  private readonly own: CrustSample = { crust: 0, lift: 0, toJoin: 0 };
  private readonly other: CrustSample = { crust: 0, lift: 0, toJoin: 0 };

  constructor(
    private readonly graph: GridGraph,
    seed: string,
    private readonly settings: TectonicSettings,
    size: Size
  ) {
    this.unit = Math.sqrt(size.width * size.height) / 100;
    const width = size.width / this.unit;
    const height = size.height / this.unit;
    const open = getOpenSides(seed, settings.edges);
    this.plates = createPlates(seed, settings, open, size.width / size.height);
    this.frame = createFrame(width, height, this.plates.length, open);
    this.bodies = this.plates.map(plate => {
      const { x: vx, y: vy } = getVelocity(plate);
      return {
        plate,
        x: plate.x * width + plate.id * 1e-9, // plates dragged to one point still have a border
        y: plate.y * height,
        vx,
        vy,
        bias: (plate.weight - 0.5) * this.frame.plateSize * this.frame.plateSize * 0.9,
        blocks: []
      };
    });
    layBlocks(seed, this.bodies, settings.land, this.frame);
    this.hotspots = layHotspots(seed, this.bodies, this.frame);

    this.plateNoise = createNoise(`${seed}-warp`);
    this.coastNoise = createNoise(`${seed}-coast`);
    this.reliefNoise = createNoise(`${seed}-relief`);

    const count = graph.points.length;
    this.plateOf = new Uint8Array(count);
    this.closing = new Float32Array(count).fill(Number.NaN);
    this.level = new Float64Array(count);
    this.floor = new Float64Array(count);
    this.uplift = new Float64Array(count);
    this.powers = new Float64Array(this.bodies.length);
  }

  build(): TectonicWorld {
    for (let cell = 0; cell < this.plateOf.length; cell++) this.shapeCell(cell);
    // bent borders cut off scraps of plates: every plate is made whole
    for (const cell of mergeScraps(this.graph, this.plateOf)) this.closing[cell] = Number.NaN;
    const { plates, plateOf, closing } = this;
    return { plates, plateOf, closing, heights: this.getHeights() };
  }

  private shapeCell(cell: number): void {
    const { coastNoise, reliefNoise, plateNoise } = this;
    const { mountains, roughness } = this.settings;
    const [pointX, pointY] = this.graph.points[cell];
    const px = pointX / this.unit;
    const py = pointY / this.unit;

    // bend the plane before looking up plates and blocks, so their straight borders come out ragged
    const bend = 4 + roughness * 26;
    const fineX = coastNoise.fbm(px / 10, py / 10, 4) * 7;
    const fineY = coastNoise.fbm(px / 10 + 40, py / 10 + 40, 4) * 7;
    const x = px + plateNoise.fbm(px / 34, py / 34, 4) * bend + fineX * 0.6;
    const y = py + plateNoise.fbm(px / 34 + 50, py / 34 + 50, 4) * bend + fineY * 0.6;
    const blockX = x + fineX * 0.4;
    const blockY = y + fineY * 0.4;

    const plate = findPlate(this.bodies, x, y, this.powers);
    this.plateOf[cell] = plate;

    const own = sampleCrust(this.bodies[plate].blocks, blockX, blockY, this.own);
    const gaps = ease(reliefNoise.fbm(px / 14 + 20, py / 14, 2) + 0.08, -0.25, 0.25);
    const oldRange = 0.42 * bell(own.toJoin, 0, 2) * gaps * ease(own.crust, 0.5, 0.9);
    let crust = own.crust;
    let raise = own.lift + oldRange;

    const border = this.getBorderRelief(plate, blockX, blockY, px, py);
    if (border) {
      crust += border.crust;
      raise += border.uplift;
      if (border.isBorder) this.closing[cell] = border.closing;
    }

    for (const hotspot of this.hotspots) {
      const distance = Math.hypot(px - hotspot.x + fineX * 0.2, py - hotspot.y + fineY * 0.2) / hotspot.radius;
      if (distance >= 2) continue;
      crust += hotspot.crust * bell(distance, 0, 0.8);
      raise += 0.5 * bell(distance, 0, 0.7);
    }

    // ragged in some places, plain in others
    const raggedness = 0.35 + 0.65 * ease(reliefNoise.fbm(px / 26 + 70, py / 26, 2), -0.2, 0.25);
    const rough = coastNoise.fbm(px / 8 + 15, py / 8, 4) * 0.8 * raggedness;
    this.floor[cell] = crust + rough * 0.3;
    this.level[cell] = crust + rough - this.getEdgeDrop(px, py);
    // broad uplands and plains inside continents
    const upland = ease(reliefNoise.fbm(px / 24 + 110, py / 24, 3), -0.2, 0.3) * ease(own.crust, 0.6, 1);
    this.uplift[cell] = raise * mountains + (0.02 + 0.13 * upland) * (0.5 + 0.5 * mountains);
  }

  /** flood the lowest crust, let rivers cut the rest */
  private getHeights(): Uint8Array {
    const { graph, unit, level, floor, uplift, reliefNoise: noise } = this;
    const { land: landShare, age } = this.settings;
    const count = level.length;
    const sorted = level.slice().sort();
    const sea = Math.max(LOWEST_SEA, sorted[minmax(Math.floor(count * (1 - landShare)), 0, count - 1)]);
    const land = level.map(value => value - sea);
    const relief = erode({ graph, unit, land, uplift, age, noise });

    return Uint8Array.from(land, (elevation, cell) => {
      if (elevation >= 0) {
        return Math.min(100, SEA_LEVEL + (100 - SEA_LEVEL) * (1 - Math.exp(-(relief[cell] ** 0.95) / 2.35)));
      }
      const depth = Math.max(0, Math.min(-elevation, sea - floor[cell])) / sea;
      return Math.max(0, SEA_LEVEL - 1 - 15 * depth ** 0.8);
    });
  }

  /** what the plate's borders do to a point, null when they are too far. Weights keep junctions seamless */
  private getBorderRelief(index: number, blockX: number, blockY: number, px: number, py: number): BorderRelief | null {
    const { bodies, powers, reliefNoise } = this;
    const body = bodies[index];
    const distanceTo = (k: number) =>
      (powers[k] - powers[index]) / (2 * Math.hypot(bodies[k].x - body.x, bodies[k].y - body.y));

    let nearest = Infinity;
    for (let k = 0; k < bodies.length; k++) if (k !== index) nearest = Math.min(nearest, distanceTo(k));
    if (nearest >= BORDER_REACH) return null;

    const strength = minmax(0.95 + 0.9 * reliefNoise.fbm(px / 15 + 80, py / 15, 2), 0.35, 1.4); // along the border
    const sway = reliefNoise.fbm(px / 11, py / 11 + 30, 2) * 3; // ranges swing nearer and farther
    const relief: BorderRelief = { uplift: 0, crust: 0, closing: 0, isBorder: nearest < 0.9 };
    let total = 0;

    for (let k = 0; k < bodies.length; k++) {
      if (k === index) continue;
      const distance = distanceTo(k);
      const weight = Math.exp(-(distance - nearest) / 2);
      if (weight < 0.02) continue;
      this.addBorder(relief, body, bodies[k], { distance, weight, strength, sway, blockX, blockY });
      total += weight;
    }

    relief.uplift = (relief.uplift / total) * strength;
    relief.crust /= total;
    relief.closing /= total;
    return relief;
  }

  /** add the relief of one border: ranges where plates close in, rifts where they part */
  private addBorder(
    relief: BorderRelief,
    body: PlateBody,
    other: PlateBody,
    at: { distance: number; weight: number; strength: number; sway: number; blockX: number; blockY: number }
  ): void {
    const { distance, weight, strength, sway, blockX, blockY } = at;
    const between = Math.hypot(other.x - body.x, other.y - body.y);
    const nx = (other.x - body.x) / between;
    const ny = (other.y - body.y) / between;
    const vx = body.vx - other.vx;
    const vy = body.vy - other.vy;
    const closing = vx * nx + vy * ny;
    relief.closing += closing * weight;

    const movement = getMovement(closing, Math.abs(vy * nx - vx * ny));
    if (!movement) return;

    // crust on both sides of the border point next to the cell
    const landAt = (side: PlateBody, d: number) =>
      ease(sampleCrust(side.blocks, blockX + nx * d, blockY + ny * d, this.other).crust, 0.35, 0.75);
    const { uplift, crust } = getBorderRelief(movement, {
      distance,
      here: landAt(body, distance - 2),
      there: landAt(other, distance + 2),
      isOnTop: body.plate.id < other.plate.id,
      strength,
      sway,
      wide: 1 + this.settings.age * 0.5
    });
    relief.uplift += uplift * weight;
    relief.crust += crust * weight;
  }

  private getEdgeDrop(x: number, y: number): number {
    const distance = this.frame.distanceToEdge(x, y);
    if (distance === Infinity) return 0;
    // the margin swings wide, or the coast would run along the map side in a line
    const { fbm } = this.coastNoise;
    const ragged = distance + fbm(x / 9, y / 9 + 90, 3) * 5 + (fbm(x / 20 + 60, y / 20, 2) - 0.15) * 14;
    return 0.9 * ease(ragged, 6, 0) + ease(distance, 2.5, 0);
  }
}

export const Tectonics = new TectonicsModule();
