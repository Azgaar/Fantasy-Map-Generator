// The land of the plates: continents grown block by block, shelves, stray islands and hot spot chains
import Alea from "alea";
import type { OpenSides, Plate } from "./plates";

/** a plate in map units, which are 1% of the square root of the map area */
export interface PlateBody {
  plate: Plate;
  x: number;
  y: number;
  vx: number; // drift
  vy: number;
  bias: number; // widens or narrows the plate's area
  blocks: Block[];
}

/** a piece of crust; the land takes its shape from the blocks, not from noise */
interface Block {
  x: number;
  y: number;
  crust: number; // 0 ocean floor, 0.4 shelf, 1 continent
  lift: number; // slow rise inside a continent
  half: 0 | 1 | 2; // the half of a continent once joined from two, 0 for none
}

export interface Hotspot {
  x: number;
  y: number;
  radius: number;
  crust: number;
}

export interface Frame {
  width: number; // map size in map units
  height: number;
  plateSize: number; // typical plate width
  distanceToEdge: (x: number, y: number) => number; // sides open to land do not count
}

export function createFrame(width: number, height: number, plates: number, open: OpenSides): Frame {
  return {
    width,
    height,
    plateSize: Math.sqrt((width * height) / plates),
    distanceToEdge: (x, y) =>
      Math.min(
        open.left ? Infinity : x,
        open.right ? Infinity : width - x,
        open.top ? Infinity : y,
        open.bottom ? Infinity : height - y
      )
  };
}

/**
 * the plate a point belongs to: a power diagram, so plates differ in size and share straight borders.
 * `powers` takes the point's power against every plate
 */
export function findPlate(bodies: PlateBody[], x: number, y: number, powers?: Float64Array): number {
  let nearest = 0;
  let min = Infinity;
  for (let i = 0; i < bodies.length; i++) {
    const power = (x - bodies[i].x) ** 2 + (y - bodies[i].y) ** 2 - bodies[i].bias;
    if (powers) powers[i] = power;
    if (power >= min) continue;
    min = power;
    nearest = i;
  }
  return nearest;
}

interface Slot {
  block: Block;
  rolls: [number, number, number];
}

interface Continent {
  body: PlateBody;
  spacing: number; // small blocks give an intricate continent, large ones a massive one
  slots: Slot[];
  axis: number; // the direction it stretches along
  stretch: number;
  share: number; // how much land it gets against the others
  join: number; // direction across the old join of its halves
}

/** give every plate its blocks and turn some of them into land */
export function layBlocks(seed: string, bodies: PlateBody[], land: number, frame: Frame): void {
  const plans = bodies.map((_, index) => planBlocks(seed, bodies, index, frame));
  for (const { body, slots } of plans) body.blocks = slots.map(({ block }) => block);

  const continents = plans.filter(({ body, slots }) => body.plate.continental && slots.length);
  const counts = shareLand(continents, land * frame.width * frame.height, frame);
  continents.forEach((continent, i) => {
    growContinent(continent, Math.max(1, Math.round(counts[i])), frame);
  });

  // splinters of land far from any continent
  for (const { body, slots } of plans) {
    if (body.plate.continental) continue;
    for (const { block, rolls } of slots) if (rolls[0] < 0.07) Object.assign(block, { crust: 0.8, lift: 0.15 });
  }
}

// blocks are placed around the plate's centre from its own random stream, so they move with it
function planBlocks(seed: string, bodies: PlateBody[], index: number, frame: Frame): Continent {
  const CANDIDATES = 3; // few, for blocks of uneven size
  const body = bodies[index];
  const random = Alea(`${seed}-blocks-${body.plate.id}`);
  const spacing = 5.5 + random() * 6;
  const radius = frame.plateSize * 1.25;
  const count = Math.round((Math.PI * radius * radius) / spacing ** 2);

  const blocks: Block[] = [];
  for (let i = 0; i < count; i++) {
    let best: Block | null = null;
    let bestDistance = -1;
    for (let j = 0; j < CANDIDATES; j++) {
      const r = radius * Math.sqrt(random());
      const angle = random() * 2 * Math.PI;
      const block: Block = {
        x: body.x + Math.cos(angle) * r,
        y: body.y + Math.sin(angle) * r,
        crust: 0,
        lift: 0,
        half: 0
      };
      let distance = Infinity;
      for (const other of blocks) distance = Math.min(distance, distanceBetween(other, block));
      if (distance <= bestDistance) continue;
      best = block;
      bestDistance = distance;
    }
    blocks.push(best!);
  }

  const slots = blocks.map((block): Slot => ({ block, rolls: [random(), random(), random()] }));
  return {
    body,
    spacing,
    slots: slots.filter(({ block }) => findPlate(bodies, block.x, block.y) === index),
    axis: random() * Math.PI,
    stretch: 1 + random() ** 1.5 * 2.6,
    share: 0.2 + random() ** 1.5 * 1.3,
    join: random() * Math.PI
  };
}

// some blocks keep farther from the map side than others, so that they do not line up along it
const isAtEdge = ({ block, rolls }: Slot, spacing: number, frame: Frame) =>
  frame.distanceToEdge(block.x, block.y) < spacing * (0.7 + rolls[2] * 1.1);

/** blocks each continent gets; what does not fit one of them goes to the others */
function shareLand(continents: Continent[], area: number, frame: Frame): number[] {
  const room = continents.map(
    ({ slots, spacing }) => slots.filter(slot => !isAtEdge(slot, spacing, frame)).length * 0.95
  );
  const counts = continents.map(() => 0);

  let left = area * 0.97;
  for (let pass = 0; pass < 6 && left > 1; pass++) {
    const weights = continents.map(({ share, slots, spacing }, i) =>
      counts[i] < room[i] ? share * slots.length * spacing ** 2 : 0
    );
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    if (!total) break;

    const toShare = left;
    continents.forEach(({ spacing }, i) => {
      const added = Math.min(room[i] - counts[i], (toShare * weights[i]) / total / spacing ** 2);
      if (added <= 0) return;
      counts[i] += added;
      left -= added * spacing ** 2;
    });
  }
  return counts;
}

/** add blocks next to the land already there, the cheapest first, so continents stretch and leave bays */
function growContinent(continent: Continent, count: number, frame: Frame): void {
  const EDGE_COST = 3;
  const { body, spacing, slots, axis, stretch, join } = continent;
  const axisX = Math.cos(axis);
  const axisY = Math.sin(axis);
  const centreX = body.x + body.vx * frame.plateSize * 0.25; // land rides near the leading edge
  const centreY = body.y + body.vy * frame.plateSize * 0.25;

  const free = slots.map(slot => {
    const dx = slot.block.x - centreX;
    const dy = slot.block.y - centreY;
    const distance = Math.hypot(dx * axisX + dy * axisY, (dy * axisX - dx * axisY) * stretch) / frame.plateSize;
    const cost = distance + slot.rolls[0] * 0.8 + (isAtEdge(slot, spacing, frame) ? EDGE_COST : 0);
    return { ...slot, cost };
  });
  free.sort((a, b) => a.cost - b.cost);

  const isNear = (block: Block, others: Slot[], reach: number) =>
    others.some(other => distanceBetween(other.block, block) < spacing * reach);

  const grown = [free.shift()!];
  while (grown.length < count && free.length) {
    const next = Math.max(
      0,
      free.findIndex(({ block }) => isNear(block, grown, 1.35))
    );
    if (free[next].cost > EDGE_COST) break;
    grown.push(...free.splice(next, 1));
  }

  const middleX = grown.reduce((sum, { block }) => sum + block.x, 0) / grown.length;
  const middleY = grown.reduce((sum, { block }) => sum + block.y, 0) / grown.length;
  for (const { block, rolls } of grown) {
    const isInlandSea = rolls[1] < 0.1 && grown.length > 5;
    const isTableland = rolls[1] > 0.86;
    block.crust = isInlandSea ? 0.42 : 0.9 + rolls[2] * 0.2;
    block.lift = isTableland ? 0.3 : 0.045 + rolls[2] ** 2 * 0.15;
    if (grown.length <= 4) continue;
    block.half = (block.x - middleX) * Math.cos(join) + (block.y - middleY) * Math.sin(join) > 0 ? 1 : 2;
  }

  // drowned blocks by the coast: shallow seas with islands
  for (const { block, rolls } of free) if (rolls[1] < 0.35 && isNear(block, grown, 1.4)) block.crust = 0.4;
}

/** volcanic islands left by hot spots: a chain along the drift of an ocean plate, the farther the smaller */
export function layHotspots(seed: string, bodies: PlateBody[], { width, height }: Frame): Hotspot[] {
  const random = Alea(`${seed}-hotspots`);
  const chains = Math.floor(random() * 3.4);

  const hotspots: Hotspot[] = [];
  for (let chain = 0; chain < chains; chain++) {
    let x = (0.1 + random() * 0.8) * width;
    let y = (0.1 + random() * 0.8) * height;
    const { plate, vx, vy } = bodies[findPlate(bodies, x, y)];
    const length = 3 + Math.floor(random() * 5);
    if (plate.continental) continue;

    const speed = Math.hypot(vx, vy);
    for (let i = 0; i < length; i++) {
      const age = i / length;
      hotspots.push({ x, y, radius: (1.5 + random() * 1.7) * (1 - age * 0.5), crust: 1 - age * 0.35 });
      const gap = 3 + random() * 3;
      x += (vx / speed) * gap + (random() - 0.5) * 2;
      y += (vy / speed) * gap + (random() - 0.5) * 2;
    }
  }
  return hotspots;
}

export interface CrustSample {
  crust: number;
  lift: number;
  toJoin: number; // distance to the old join of the continent's halves
}

const BLEND = 0.8; // map units the crust of neighboring blocks is mixed over
const BLEND_REACH = BLEND * 5;

/** the crust at a point: that of the nearest block, blended over a narrow band so nothing steps */
export function sampleCrust(blocks: Block[], x: number, y: number, sample: CrustSample): CrustSample {
  // the hottest loop of the generator: squared distances, the roots only of the few that count
  let nearest = Infinity;
  let first = Infinity;
  let second = Infinity;
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const dx = x - block.x;
    const dy = y - block.y;
    const distance = dx * dx + dy * dy;
    if (distance < nearest) nearest = distance;
    if (block.half === 1 && distance < first) first = distance;
    else if (block.half === 2 && distance < second) second = distance;
  }

  const closest = Math.sqrt(nearest);
  const reach = (closest + BLEND_REACH) ** 2;
  let crust = 0;
  let lift = 0;
  let total = 0;
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const dx = x - block.x;
    const dy = y - block.y;
    const distance = dx * dx + dy * dy;
    if (distance > reach) continue;
    const weight = Math.exp((closest - Math.sqrt(distance)) / BLEND);
    crust += block.crust * weight;
    lift += block.lift * weight;
    total += weight;
  }

  sample.crust = total ? crust / total : 0;
  sample.lift = total ? lift / total : 0;
  sample.toJoin = first < Infinity && second < Infinity ? Math.abs(Math.sqrt(first) - Math.sqrt(second)) / 2 : Infinity;
  return sample;
}

const distanceBetween = (a: Block, b: Block) => Math.hypot(a.x - b.x, a.y - b.y);
