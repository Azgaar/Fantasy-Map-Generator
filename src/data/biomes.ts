// The biomes definition set a Map starts with: see docs/architecture/configuration.md#the-definition-sets
import type { ReliefPool } from "@/model/physical/relief-generator";

export interface Biome {
  i: number;
  name: string;
  color: string;
  habitability: number;
  development: number; // what the land adds to its people's development, in points: harsh lands hold them back
  iconsDensity: number;
  icons: ReliefPool;
  cost: number;
  removed?: boolean;
  note?: string;
}

const pool = (weights: Record<string, number>): ReliefPool =>
  Object.fromEntries(Object.entries(weights).map(([entry, weight]) => [entry, { weight }]));

/** the biomes a Map starts with; a biome's id is its place in the list */
export function getDefaultBiomes(): Biome[] {
  return [
    { i: 0, name: "Marine", color: "#466eab", habitability: 0, development: 0, iconsDensity: 0, icons: {}, cost: 10 },
    {
      i: 1,
      name: "Hot desert",
      color: "#fbe79f",
      habitability: 4,
      development: -4,
      iconsDensity: 27,
      icons: pool({ dune: 3, cactus: 6, deadTree: 1 }),
      cost: 200
    },
    {
      i: 2,
      name: "Cold desert",
      color: "#b5b887",
      habitability: 10,
      development: -5,
      iconsDensity: 20,
      icons: pool({ dune: 9, deadTree: 1 }),
      cost: 150
    },
    {
      i: 3,
      name: "Savanna",
      color: "#d2d082",
      habitability: 22,
      development: -1,
      iconsDensity: 120,
      icons: pool({ acacia: 1, grass: 9 }),
      cost: 60
    },
    {
      i: 4,
      name: "Grassland",
      color: "#c8d68f",
      habitability: 30,
      development: 0,
      iconsDensity: 120,
      icons: pool({ grass: 1 }),
      cost: 50
    },
    {
      i: 5,
      name: "Tropical seasonal forest",
      color: "#b6d95d",
      habitability: 50,
      development: -1,
      iconsDensity: 120,
      icons: pool({ acacia: 8, palm: 1 }),
      cost: 70
    },
    {
      i: 6,
      name: "Temperate deciduous forest",
      color: "#29bc56",
      habitability: 100,
      development: 2,
      iconsDensity: 120,
      icons: pool({ deciduous: 2, conifer: 1 }),
      cost: 70
    },
    {
      i: 7,
      name: "Tropical rainforest",
      color: "#7dcb35",
      habitability: 80,
      development: -3,
      iconsDensity: 150,
      icons: pool({ acacia: 5, palm: 3, deciduous: 1, swamp: 1 }),
      cost: 80
    },
    {
      i: 8,
      name: "Temperate rainforest",
      color: "#409c43",
      habitability: 90,
      development: 0,
      iconsDensity: 150,
      icons: pool({ deciduous: 6, conifer: 1, swamp: 1 }),
      cost: 90
    },
    {
      i: 9,
      name: "Taiga",
      color: "#4b6b32",
      habitability: 12,
      development: -3,
      iconsDensity: 100,
      icons: pool({ coniferSnow: 1 }),
      cost: 200
    },
    {
      i: 10,
      name: "Tundra",
      color: "#96784b",
      habitability: 4,
      development: -5,
      iconsDensity: 39,
      icons: pool({ grass: 1 }),
      cost: 1000
    },
    {
      i: 11,
      name: "Glacier",
      color: "#d5e7eb",
      habitability: 0,
      development: -8,
      iconsDensity: 0,
      icons: {},
      cost: 5000
    },
    {
      i: 12,
      name: "Wetland",
      color: "#0b9131",
      habitability: 12,
      development: -2,
      iconsDensity: 250,
      icons: pool({ swamp: 1 }),
      cost: 150
    }
  ];
}

// rows: moisture bands, dry to wet; columns: temperature bands, hot to cold [>19°C; <-4°C]
const DEFAULT_MATRIX = [
  [1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 10],
  [3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 9, 9, 9, 9, 10, 10, 10],
  [5, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 9, 9, 9, 9, 9, 10, 10, 10],
  [5, 6, 6, 6, 6, 6, 6, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 9, 9, 9, 9, 9, 9, 10, 10, 10],
  [7, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 9, 9, 9, 9, 9, 9, 9, 10, 10]
];

export const MOISTURE_BANDS = DEFAULT_MATRIX.length;
export const TEMPERATURE_BANDS = DEFAULT_MATRIX[0].length;

/** the biome of each moisture and temperature band a Map starts with */
export const getDefaultMatrix = (): number[][] => DEFAULT_MATRIX.map(row => [...row]);

/** the biomes and the matrix that places them */
export interface BiomeSet {
  list: Biome[];
  matrix: number[][];
}

export const getDefaultBiomeSet = (): BiomeSet => ({ list: getDefaultBiomes(), matrix: getDefaultMatrix() });
