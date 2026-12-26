// The biomes definition set a Map starts with: see docs/architecture/configuration.md#the-definition-sets
import type { ReliefPool } from "@/model/physical/relief-generator";
import type { KoppenClass } from "./koppen";

/** what a biome is to what depends on it: water is given to cells under the sea level, the rest say what covers the land */
export const BIOME_TYPES = ["water", "desert", "forest", "wetland", "ice", "nomadic"] as const;
export type BiomeType = (typeof BIOME_TYPES)[number];

/** the water a rule may ask a cell to touch */
export const BIOME_WATERS = ["ocean", "lake", "river"] as const;
export type BiomeWater = (typeof BIOME_WATERS)[number];

export interface Biome {
  i: number;
  name: string;
  color: string;
  habitability: number;
  development: number; // what the land adds to its people's development, in points: harsh lands hold them back
  iconsDensity: number;
  icons: ReliefPool;
  cost: number;
  types?: BiomeType[]; // absent: plain land
  removed?: boolean;
  note?: string;
  rules?: BiomeRule[]; // the land it is given at generation; absent: it is only painted
}

type Range = [min: number | null, max: number | null]; // null: an open bound

/** one way a biome is given land: all a rule names must hold. Land takes the biome of the rule that names the most, the later one of equals */
export interface BiomeRule {
  koppen?: KoppenClass[];
  height?: Range; // 20, the sea level, to 100
  temp?: Range; // °C of the year
  prec?: Range; // mm a year
  water?: BiomeWater[]; // the cell touches any of these: an ocean or a lake beside it, a river through it
}

const pool = (weights: Record<string, number>): ReliefPool =>
  Object.fromEntries(Object.entries(weights).map(([entry, weight]) => [entry, { weight }]));

/** the biomes a Map starts with; a biome's id is its place in the list, and nothing reads it: what depends on a biome asks its types. A Köppen class alone gives the forest, grass or desert of its climate;
 * the rain of the year parts the dry and the wet end of a class, at more rain the warmer the class; wetland is the lowest wet ground */
export function getDefaultBiomes(): Biome[] {
  return [
    {
      i: 0,
      name: "Marine",
      color: "#466eab",
      habitability: 0,
      development: 0,
      iconsDensity: 0,
      icons: {},
      cost: 10,
      types: ["water"]
    },
    {
      i: 1,
      name: "Hot desert",
      color: "#fbe79f",
      habitability: 4,
      development: -4,
      iconsDensity: 27,
      icons: pool({ dune: 3, cactus: 6, deadTree: 1 }),
      cost: 200,
      types: ["desert", "nomadic"],
      rules: [{ koppen: ["BWh"] }]
    },
    {
      i: 2,
      name: "Cold desert",
      color: "#b5b887",
      habitability: 10,
      development: -5,
      iconsDensity: 20,
      icons: pool({ dune: 9, deadTree: 1 }),
      cost: 150,
      types: ["desert", "nomadic"],
      rules: [{ koppen: ["BWk"] }]
    },
    {
      i: 3,
      name: "Savanna",
      color: "#dbcf70",
      habitability: 22,
      development: -1,
      iconsDensity: 120,
      icons: pool({ acacia: 1, grass: 9 }),
      cost: 60,
      rules: [{ koppen: ["BSh"] }, { koppen: ["Aw"], prec: [null, 1300] }, { koppen: ["Cwa"], prec: [null, 1000] }]
    },
    {
      i: 4,
      name: "Grassland",
      color: "#c8d68f",
      habitability: 30,
      development: 0,
      iconsDensity: 120,
      icons: pool({ grass: 1 }),
      cost: 50,
      types: ["nomadic"],
      rules: [
        { koppen: ["BSk"] },
        { koppen: ["Dfb", "Dsb", "Dwb"], prec: [null, 450] },
        { koppen: ["Cfb", "Csb", "Cwb", "Dfa", "Dsa", "Dwa"], prec: [null, 600] },
        { koppen: ["Cfa", "Csa"], prec: [null, 800] }
      ]
    },
    {
      i: 5,
      name: "Tropical seasonal forest",
      color: "#b6d95d",
      habitability: 50,
      development: -1,
      iconsDensity: 120,
      icons: pool({ acacia: 8, palm: 1 }),
      cost: 70,
      types: ["forest"],
      rules: [{ koppen: ["Af", "Am", "Aw", "Cwa"] }]
    },
    {
      i: 6,
      name: "Temperate deciduous forest",
      color: "#29bc56",
      habitability: 100,
      development: 2,
      iconsDensity: 120,
      icons: pool({ deciduous: 2, conifer: 1 }),
      cost: 70,
      types: ["forest"],
      rules: [{ koppen: ["Cfa", "Cfb", "Csa", "Csb", "Cwb", "Dfa", "Dfb", "Dsa", "Dsb", "Dwa", "Dwb"] }]
    },
    {
      i: 7,
      name: "Tropical rainforest",
      color: "#7dcb35",
      habitability: 80,
      development: -3,
      iconsDensity: 150,
      icons: pool({ acacia: 5, palm: 3, deciduous: 1, swamp: 1 }),
      cost: 80,
      types: ["forest"],
      rules: [
        { koppen: ["Af"], prec: [2000, null] },
        { koppen: ["Am"], prec: [2500, null] }
      ]
    },
    {
      i: 8,
      name: "Temperate rainforest",
      color: "#409c43",
      habitability: 90,
      development: 0,
      iconsDensity: 150,
      icons: pool({ deciduous: 6, conifer: 1, swamp: 1 }),
      cost: 90,
      types: ["forest"],
      rules: [
        { koppen: ["Cfb", "Cfc", "Csb", "Cwb", "Cwc"], prec: [1500, null] },
        { koppen: ["Cfa"], prec: [2000, null] }
      ]
    },
    {
      i: 9,
      name: "Taiga",
      color: "#4b6b32",
      habitability: 12,
      development: -3,
      iconsDensity: 100,
      icons: pool({ coniferSnow: 1 }),
      cost: 200,
      types: ["forest"],
      rules: [
        { koppen: ["Cfc", "Csc", "Cwc", "Dfc", "Dfd", "Dsc", "Dsd", "Dwc", "Dwd"] },
        { koppen: ["Dfb", "Dsb", "Dwb"], temp: [null, 3] }
      ]
    },
    {
      i: 10,
      name: "Tundra",
      color: "#96784b",
      habitability: 4,
      development: -5,
      iconsDensity: 39,
      icons: pool({ grass: 1 }),
      cost: 1000,
      rules: [{ koppen: ["ET"] }]
    },
    {
      i: 11,
      name: "Glacier",
      color: "#d5e7eb",
      habitability: 0,
      development: -8,
      iconsDensity: 0,
      icons: {},
      cost: 5000,
      types: ["ice"],
      rules: [{ koppen: ["EF"] }]
    },
    {
      i: 12,
      name: "Wetland",
      color: "#0b9131",
      habitability: 12,
      development: -2,
      iconsDensity: 250,
      icons: pool({ swamp: 1 }),
      cost: 150,
      types: ["wetland"],
      rules: [
        { height: [null, 21], temp: [0, 6], prec: [700, null] },
        { height: [null, 21], temp: [6, 18], prec: [1500, null] },
        { height: [null, 21], temp: [18, null], prec: [2500, null] }
      ]
    }
  ];
}
