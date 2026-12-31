// Tectonic plates: where they sit, how they drift and which of them carry land
import Alea from "alea";
import type { TectonicSettings } from "@/model/options/options-schema";
import { ease, minmax } from "@/utils/number-utils";

export const TECTONIC_LAYOUTS = ["scattered", "gathered", "ring", "sides", "free"] as const;
export type TectonicLayout = (typeof TECTONIC_LAYOUTS)[number];

/** what a map keeps of a plate: the rest follows from its cells */
export interface PlateDrift {
  angle: number; // drift direction, radians
  speed: number; // drift speed, 0-1
}

/** the plates under a grid */
export interface PlateMap {
  plateOf: Uint8Array; // grid cell → index in `plates`
  plates: PlateDrift[];
}

/** a plate the Tectonics heightmap is built from */
export interface Plate extends PlateDrift {
  id: number; // names the plate's random streams: its land moves with it
  x: number; // share of the map width
  y: number; // share of the map height
  weight: number; // size bias, 0-1
  continental: boolean;
}

export interface OpenSides {
  left: boolean;
  right: boolean;
  top: boolean;
  bottom: boolean;
}

export const getVelocity = ({ angle, speed }: PlateDrift) => ({
  x: Math.cos(angle) * speed,
  y: Math.sin(angle) * speed
});

/** map sides the land may run off */
export function getOpenSides(seed: string, edges: TectonicSettings["edges"]): OpenSides {
  const random = Alea(`${seed}-edges`);
  const roll = random();
  let count = 0;
  if (edges === "open") count = 2 + Math.floor(random() * 2);
  else if (edges === "auto") count = roll < 0.45 ? 0 : roll < 0.8 ? 1 : 2;

  const ranks = [0, 1, 2, 3].map(side => ({ side, rank: random() })).sort((a, b) => a.rank - b.rank);
  const [left, right, top, bottom] = [0, 1, 2, 3].map(side => ranks.findIndex(r => r.side === side) < count);
  return { left, right, top, bottom };
}

export function createPlates(seed: string, settings: TectonicSettings, open: OpenSides, aspect: number): Plate[] {
  if (settings.customPlates) return structuredClone(settings.customPlates);

  const plates: Plate[] = [];
  for (let id = 0; id < settings.plates; id++) plates.push(createPlate(seed, id, plates, aspect));

  const { layout, continental, land } = settings;
  const ranked = rankForLand(seed, plates, layout, open, aspect);
  const count = Math.round(plates.length * Math.max(continental, land * 1.45)); // much land needs room
  for (const plate of ranked.slice(0, minmax(count, 1, plates.length))) plate.continental = true;
  return plates;
}

// every plate has its own random stream: one more plate leaves the others as they are
function createPlate(seed: string, id: number, placed: Plate[], aspect: number): Plate {
  const CANDIDATES = 4; // few, for plates of uneven size
  const random = Alea(`${seed}-plate-${id}`);

  let best = { x: 0.5, y: 0.5 };
  let bestDistance = -1;
  for (let i = 0; i < CANDIDATES; i++) {
    const x = random();
    const y = random();
    const distance = Math.min(...placed.map(plate => Math.hypot((plate.x - x) * aspect, plate.y - y)));
    if (distance <= bestDistance) continue;
    best = { x, y };
    bestDistance = distance;
  }

  const angle = random() * 2 * Math.PI;
  const speed = 0.12 + random() * 0.88;
  return { id, ...best, angle, speed, weight: random(), continental: false };
}

/** plates in the order they get land; the layout also turns their drift towards or away from its centre */
function rankForLand(
  seed: string,
  plates: Plate[],
  layoutSetting: TectonicSettings["layout"],
  open: OpenSides,
  aspect: number
): Plate[] {
  const layout =
    layoutSetting === "auto"
      ? TECTONIC_LAYOUTS[Math.floor(Alea(`${seed}-layout`)() * TECTONIC_LAYOUTS.length)]
      : layoutSetting;
  const random = Alea(`${seed}-types`);
  const centreX = 0.3 + random() * 0.4;
  const centreY = 0.3 + random() * 0.4;
  const upright = random() < 0.3;
  const drift = { scattered: 0.8, gathered: -0.9, ring: 0.5, sides: 0, free: 0 }[layout]; // positive is outwards

  const ranked = plates.map(plate => {
    const dx = (plate.x - centreX) * aspect;
    const dy = plate.y - centreY;
    const distance = Math.hypot(dx, dy);

    let rank = random() * 0.35 - plate.weight * 0.1;
    if (layout === "gathered") rank += distance;
    else if (layout === "ring") rank += Math.abs(distance - 0.55);
    else if (layout === "sides") rank += 1 - 2 * Math.abs((upright ? plate.y : plate.x) - 0.5);

    const toEdge = Math.min(
      open.left ? 1 : plate.x,
      open.right ? 1 : 1 - plate.x,
      open.top ? 1 : plate.y,
      open.bottom ? 1 : 1 - plate.y
    );
    rank += 0.5 * ease(toEdge, 0.15, 0); // little room for land there

    if (drift && distance > 0.01) {
      const x = Math.cos(plate.angle) + (drift * dx) / distance;
      const y = Math.sin(plate.angle) + (drift * dy) / distance;
      plate.angle = Math.atan2(y, x);
    }
    return { plate, rank };
  });

  ranked.sort((a, b) => a.rank - b.rank);
  if (layout !== "scattered") return ranked.map(({ plate }) => plate);

  // each next continent is the plate farthest from those already chosen
  const chosen = [ranked.shift()!.plate];
  while (ranked.length) {
    const scores = ranked.map(({ plate, rank }) => {
      return Math.min(...chosen.map(other => Math.hypot((other.x - plate.x) * aspect, other.y - plate.y))) - rank;
    });
    chosen.push(ranked.splice(scores.indexOf(Math.max(...scores)), 1)[0].plate);
  }
  return chosen;
}
