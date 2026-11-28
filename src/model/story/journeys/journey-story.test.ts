import { beforeEach, describe, expect, it } from "vitest";
import { JOURNEY_ARCHETYPES } from "@/data/journey-lore";
import type { TransportDomain } from "@/model/story/journeys/transports-generator";
import type { JourneyPoint } from "@/types/journey";
import { generateStoryJourney, type JourneyPathfinder } from "./journey-story";
import "@/model/story/journeys/transports-generator";
import { Transports } from "@/model/story/journeys/transports-generator";

/**
 * A 10×10 land grid, 100px apart, with eight burgs scattered over two states.
 * Cell id = row * 10 + col; cells 0-99 are all land so any pair is reachable.
 */
const GRID = 10;
const STEP = 100;

const cellPoint = (cellId: number): [number, number] => [(cellId % GRID) * STEP, Math.floor(cellId / GRID) * STEP];

const BURG_CELLS = [0, 7, 23, 35, 48, 62, 79, 94];

/** Straight-line path with enough intermediate points that camp splitting is reachable. */
const straightPath = (from: number, to: number): JourneyPoint[] => {
  const [x1, y1] = cellPoint(from);
  const [x2, y2] = cellPoint(to);
  const steps = 12;
  const points: JourneyPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const x = x1 + ((x2 - x1) * i) / steps;
    const y = y1 + ((y2 - y1) * i) / steps;
    const cellId =
      i === 0 ? from : i === steps ? to : Math.min(99, Math.max(0, Math.round(y / STEP) * GRID + Math.round(x / STEP)));
    points.push([x, y, cellId]);
  }
  return points;
};

const pathfinder: JourneyPathfinder = {
  findPath: (from: number, to: number) => {
    const points = straightPath(from, to);
    return { points, distance: pathfinder.getPathLength(points) };
  },
  isValidPath: () => true,
  getPathLength: points => {
    let total = 0;
    for (let i = 1; i < points.length; i++)
      total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    return total;
  }
};

describe("generateStoryJourney", () => {
  beforeEach(() => {
    const cells = {
      i: Array.from({ length: GRID * GRID }, (_, i) => i),
      p: Array.from({ length: GRID * GRID }, (_, i) => cellPoint(i)),
      h: new Uint8Array(GRID * GRID).fill(30),
      biome: new Uint8Array(GRID * GRID).fill(6),
      f: new Uint8Array(GRID * GRID).fill(1),
      burg: new Uint16Array(GRID * GRID),
      c: Array.from({ length: GRID * GRID }, () => [] as number[])
    };

    const burgs: any[] = [0];
    BURG_CELLS.forEach((cell, index) => {
      const i = index + 1;
      const [x, y] = cellPoint(cell);
      burgs.push({
        i,
        cell,
        x,
        y,
        name: `Burg${i}`,
        state: index < 4 ? 1 : 2,
        capital: index % 4 === 0 ? 1 : 0,
        port: index % 2 === 0 ? 1 : 0,
        population: 10 - index
      });
      cells.burg[cell] = i;
    });

    (globalThis as any).pack = {
      cells,
      burgs,
      states: [0, { i: 1, name: "Alderia" }, { i: 2, name: "Brennmark" }],
      biomes: [
        { i: 0, name: "Marine" },
        ...Array.from({ length: 12 }, (_, i) => ({ i: i + 1, name: "Temperate deciduous forest" }))
      ],
      features: [0, { i: 1, type: "ocean", subtype: "sea", name: "" }]
    };

    options.map.transports = Transports.getDefaults();
    options.map.graph = { width: GRID * STEP, height: GRID * STEP, points: 10000, sampling: "square", jitter: 0.9 };
  });

  it("returns null when the map has fewer than two burgs", () => {
    (globalThis as any).pack.burgs = [0, { i: 1, cell: 0, x: 0, y: 0 }];
    expect(generateStoryJourney(pathfinder)).toBeNull();
  });

  it("plots a named journey", () => {
    const journey = generateStoryJourney(pathfinder)!;
    expect(journey).not.toBeNull();
    expect(journey.name).toBeTruthy();
    expect(journey.type).toBeTruthy(); // the party's kind of travel, shown in the overview
    expect(journey.segments.length).toBeGreaterThan(0);
    expect(journey.visible).not.toBe(false);
  });

  it("holds its invariants across many rolls", () => {
    for (let run = 0; run < 100; run++) {
      const { segments } = generateStoryJourney(pathfinder)!;
      segments.forEach((segment, index) => {
        expect(segment.i).toBe(index);
        expect(segment.name).toBeTruthy();
      });
      // continuous, from a burg to a burg
      for (let i = 1; i < segments.length; i++) expect(segments[i].from).toBe(segments[i - 1].to);
      expect(BURG_CELLS).toContain(segments[0].from);
      expect(BURG_CELLS).toContain(segments.at(-1)!.to);

      for (const segment of segments) {
        if (segment.speed === 0) {
          expect(transportDomain(segment.transport)).toBe("stay");
          expect(segment.duration).toBeGreaterThan(0);
          expect(segment.distance).toBe(0);
          expect(segment.from).toBe(segment.to);
        } else {
          expect(segment.points.length).toBeGreaterThan(1);
          expect(segment.distance).toBeGreaterThan(0);
          expect(segment.speed).toBe(Transports.get(segment.transport)?.speed);
          expect(segment.points[0][2]).toBe(segment.from);
          expect(segment.points.at(-1)![2]).toBe(segment.to);
        }
      }
    }
  });
});

describe("archetype transport preferences", () => {
  beforeEach(() => {
    options.map.transports = Transports.getDefaults();
    options.map.graph = { width: GRID * STEP, height: GRID * STEP, points: 10000, sampling: "square", jitter: 0.9 };
  });

  // A preference is matched by name against the configured types, so a renamed default
  // silently degrades every party of that archetype to the slowest type of the domain
  it("names a transport type that exists in the right domain", () => {
    for (const [key, archetype] of Object.entries(JOURNEY_ARCHETYPES)) {
      for (const [domain, weights] of Object.entries(archetype.transports)) {
        for (const name of Object.keys(weights)) {
          expect(`${key}: ${name} (${transportDomain(name)})`).toBe(`${key}: ${name} (${domain})`);
        }
      }
    }
  });

  // the two maps describe the same journey from different sides: a domain the party travels
  // with nothing to travel it in, or transports for a domain it never enters, is a config slip
  it("declares transports for exactly the domains it travels", () => {
    for (const [key, archetype] of Object.entries(JOURNEY_ARCHETYPES)) {
      expect(`${key}: ${Object.keys(archetype.transports).sort()}`).toBe(
        `${key}: ${Object.keys(archetype.domains).sort()}`
      );
      for (const [domain, weight] of Object.entries(archetype.domains)) {
        expect(`${key}.${domain}: ${weight > 0}`).toBe(`${key}.${domain}: true`);
      }
    }
  });
});

const transportDomain = (name: string): TransportDomain => Transports.getDomain(name);
