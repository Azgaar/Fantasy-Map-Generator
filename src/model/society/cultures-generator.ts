import { max, quadtree, range } from "d3";
import { CULTURE_SETS } from "@/data/culture-sets";
import { CULTURE_TYPES, type CultureType, DEFAULT_CULTURE_TYPE } from "@/data/culture-types";
import { DEFAULT_DEVELOPMENT } from "@/data/development";
import { KOPPEN_CODES, SUBARCTIC_CODES } from "@/data/koppen";
import { Goods } from "@/model/economy/goods-generator";
import { Pack } from "@/model/graph/pack-generator";
import { Biomes, type BiomeType } from "@/model/physical/biomes-generator";
import { Koppen } from "@/model/physical/climate/koppen";
import { Emblems } from "@/model/political/emblems-generator";
import { NameBases } from "@/model/society/names/name-bases";
import type { Emblem } from "@/types/emblems";
import type { PackedGraph } from "@/types/packed-graph";
import { getColors, getRandomColor, requireColor } from "@/utils/color-utils";
import { FlatQueue } from "@/utils/flat-queue";
import { t } from "@/utils/i18n";
import { abbreviate } from "@/utils/language-utils";
import { log } from "@/utils/logger";
import { report } from "@/utils/notices";
import { minmax, rn } from "@/utils/number-utils";
import { biased, P, ra, rand, rw } from "@/utils/probability-utils";
import { requireCode, requireName, requireOneOf, requireOrigins } from "@/utils/validation-utils";
import { Names } from "./names/names-generator";
import { Population } from "./population-generator";

export interface Culture {
  name: string;
  i: number;
  base: string; // name base id
  shield: string;
  ancestry?: string;
  lock?: boolean;
  code?: string;
  center?: number;
  // transient coordinates cached by the heightmap editor across a re-graph
  x?: number;
  y?: number;
  sort?: (i: number) => number;
  odd?: number;
  color?: string;
  type: CultureType;
  expansionism?: number;
  development?: number; // technological development, 0–100, at its center
  origins?: (number | null)[];
  removed?: boolean;
  cells?: number;
  area?: number;
  rural?: number;
  urban?: number;
  note?: string;
  tags?: string[];
}

// the climates a culture is at home in, as Köppen classes and groups
const CLIMATES = {
  hotDesert: ["BWh"],
  coldDesert: ["BWk"],
  savanna: ["BSh", "Aw"],
  steppe: ["BSk"],
  monsoon: ["Am", "Aw", "Cwa"],
  rainforest: ["Af", "Am"],
  temperate: KOPPEN_CODES.filter(code => /^[CD]/.test(code) && !SUBARCTIC_CODES.includes(code)),
  taiga: SUBARCTIC_CODES,
  tundra: ["ET"],
  ice: ["EF"]
};

/** A random culture's level by name, 15–42: drawing a number would shift the random sequence */
function getNameDevelopment(name: string): number {
  let hash = 2166136261;
  for (let i = 0; i < name.length; i++) hash = Math.imul(hash ^ name.charCodeAt(i), 16777619);
  return 15 + ((hash >>> 0) % 28);
}

class CulturesGenerator {
  cells!: PackedGraph["cells"];
  private developmentByName: Map<string, number> | null = null;

  getRandomShield() {
    const type = rw(Emblems.shields.types);
    return rw(Emblems.shields[type]);
  }

  /** A predefined culture's development by name, for older maps; sets naming at random are skipped */
  getDefaultDevelopment(name: string): number | undefined {
    if (!this.developmentByName) {
      this.developmentByName = new Map();
      for (const set of Object.keys(CULTURE_SETS)) {
        if (set === "english" || set === "random") continue;
        for (const culture of this.getDefault(0, set))
          if (culture.development !== undefined) this.developmentByName.set(culture.name, culture.development);
      }
    }
    return this.developmentByName.get(name);
  }

  getDefault(count: number = 0, set = options.map.cultures.set): Omit<Culture, "i" | "type">[] {
    // sorting functions; they read the map only when called, so the list's data can be read without one
    const cells = pack.cells,
      s = cells.s,
      t = cells.t,
      h = cells.h;
    let sMax = 0;
    const n = (cell: number) => {
      sMax ||= max(s) as number;
      return Math.ceil((s[cell] / sMax) * 3);
    }; // normalized cell score
    const td = (cell: number, goal: number) => {
      const d = Math.abs(grid.cells.temp[cells.g[cell]] - goal);
      return d ? d + 1 : 1;
    }; // temperature difference fee
    const bd = (cell: number, types: BiomeType[], fee = 4) =>
      types.some(type => Biomes.is(cells.biome[cell], type)) ? 1 : fee; // fee for a biome of another type
    const kd = (cell: number, climates: (keyof typeof CLIMATES)[], fee = 4) =>
      climates.some(climate => Koppen.is(cell, ...CLIMATES[climate])) ? 1 : fee; // fee for another climate
    const sf = (cell: number, fee = 4) =>
      cells.haven[cell] && pack.features[cells.f[cells.haven[cell]]].type !== "lake" ? 1 : fee; // not on sea coast fee

    if (set === "european") {
      return [
        {
          name: "Shwazen",
          development: 36,
          base: "german",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 10) / kd(i, ["temperate"]),
          shield: "swiss"
        },
        {
          name: "Angshire",
          development: 36,
          base: "english",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 10) / sf(i),
          shield: "wedged"
        },
        {
          name: "Luari",
          development: 40,
          base: "french",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 12) / kd(i, ["temperate"]),
          shield: "french"
        },
        {
          name: "Tallian",
          development: 42,
          base: "italian",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 15),
          shield: "horsehead"
        },
        {
          name: "Astellian",
          development: 36,
          base: "castillian",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 16),
          shield: "spanish"
        },
        {
          name: "Rucian",
          development: 32,
          base: "ruthenian",
          odd: 1,
          sort: (i: number) => (n(i) / td(i, 6)) * t[i],
          shield: "polish"
        },
        {
          name: "Norse",
          development: 30,
          base: "nordic",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 5),
          shield: "heater"
        },
        {
          name: "Elladan",
          development: 36,
          base: "greek",
          odd: 1,
          sort: (i: number) => (n(i) / td(i, 18)) * h[i],
          shield: "boeotian"
        },
        {
          name: "Romian",
          development: 36,
          base: "roman",
          odd: 0.2,
          sort: (i: number) => n(i) / td(i, 15) / t[i],
          shield: "roman"
        },
        {
          name: "Soumi",
          development: 28,
          base: "finnic",
          odd: 1,
          sort: (i: number) => (n(i) / td(i, 5) / kd(i, ["taiga"])) * t[i],
          shield: "pavise"
        },
        {
          name: "Portuzian",
          development: 36,
          base: "portuguese",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 17) / sf(i),
          shield: "renaissance"
        },
        {
          name: "Vengrian",
          development: 33,
          base: "hungarian",
          odd: 1,
          sort: (i: number) => (n(i) / td(i, 11) / kd(i, ["steppe"])) * t[i],
          shield: "horsehead2"
        },
        {
          name: "Turchian",
          development: 35,
          base: "turkish",
          odd: 0.05,
          sort: (i: number) => n(i) / td(i, 14),
          shield: "round"
        },
        {
          name: "Euskati",
          development: 30,
          base: "basque",
          odd: 0.05,
          sort: (i: number) => (n(i) / td(i, 15)) * h[i],
          shield: "oldFrench"
        },
        {
          name: "Keltan",
          development: 30,
          base: "welsh",
          odd: 0.05,
          sort: (i: number) => (n(i) / td(i, 11) / kd(i, ["temperate"])) * t[i],
          shield: "oval"
        },
        {
          name: "Polan",
          development: 32,
          base: "polish",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 8) / kd(i, ["temperate"]),
          shield: "polish"
        },
        {
          name: "Gaelan",
          development: 26,
          base: "gaelic",
          odd: 0.3,
          sort: (i: number) => n(i) / td(i, 9) / kd(i, ["temperate"]) / sf(i),
          shield: "oval"
        },
        {
          name: "Litvan",
          development: 30,
          base: "lithuanian",
          odd: 0.5,
          sort: (i: number) => (n(i) / td(i, 7) / kd(i, ["temperate", "taiga"])) * t[i],
          shield: "pavise"
        },
        {
          name: "Batavan",
          development: 38,
          base: "dutch",
          odd: 0.6,
          sort: (i: number) => n(i) / td(i, 10) / sf(i),
          shield: "renaissance"
        },
        {
          name: "Vlahian",
          development: 30,
          base: "romanian",
          odd: 0.5,
          sort: (i: number) => (n(i) / td(i, 10) / kd(i, ["steppe", "temperate"])) * h[i],
          shield: "wedged"
        },
        {
          name: "Raskan",
          development: 31,
          base: "serbian",
          odd: 0.6,
          sort: (i: number) => (n(i) / td(i, 12)) * h[i],
          shield: "round"
        }
      ];
    }

    if (set === "oriental") {
      return [
        {
          name: "Koryo",
          development: 36,
          base: "korean",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 12) / t[i],
          shield: "round"
        },
        {
          name: "Hantzu",
          development: 42,
          base: "chinese",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 13),
          shield: "banner"
        },
        {
          name: "Yamoto",
          development: 35,
          base: "japanese",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 15) / t[i],
          shield: "round"
        },
        {
          name: "Turchian",
          development: 35,
          base: "turkish",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 12),
          shield: "round"
        },
        {
          name: "Amazi",
          development: 28,
          base: "amazigh",
          odd: 0.2,
          sort: (i: number) => (n(i) / td(i, 19) / kd(i, ["hotDesert", "coldDesert", "savanna"], 7)) * t[i],
          shield: "oval"
        },
        {
          name: "Eurabic",
          development: 40,
          base: "arabic",
          odd: 1,
          sort: (i: number) => (n(i) / td(i, 26) / kd(i, ["hotDesert", "coldDesert"], 7)) * t[i],
          shield: "oval"
        },
        {
          name: "Efratic",
          development: 35,
          base: "mesopotamian",
          odd: 0.1,
          sort: (i: number) => (n(i) / td(i, 22)) * t[i],
          shield: "round"
        },
        {
          name: "Tehrani",
          development: 38,
          base: "iranian",
          odd: 1,
          sort: (i: number) => (n(i) / td(i, 18)) * h[i],
          shield: "round"
        },
        {
          name: "Maui",
          development: 12,
          base: "hawaiian",
          odd: 0.2,
          sort: (i: number) => n(i) / td(i, 24) / sf(i) / t[i],
          shield: "vesicaPiscis"
        },
        {
          name: "Carnatic",
          development: 33,
          base: "karnataka",
          odd: 0.5,
          sort: (i: number) => n(i) / td(i, 26),
          shield: "round"
        },
        {
          name: "Vietic",
          development: 32,
          base: "vietnamese",
          odd: 0.8,
          sort: (i: number) => n(i) / td(i, 25) / kd(i, ["rainforest"], 7) / t[i],
          shield: "banner"
        },
        {
          name: "Guantzu",
          development: 38,
          base: "cantonese",
          odd: 0.5,
          sort: (i: number) => n(i) / td(i, 17),
          shield: "banner"
        },
        {
          name: "Ulus",
          development: 26,
          base: "mongolian",
          odd: 1,
          sort: (i: number) => (n(i) / td(i, 5) / kd(i, ["coldDesert", "steppe", "tundra"], 7)) * t[i],
          shield: "banner"
        },
        {
          name: "Bharati",
          development: 36,
          base: "hindustani",
          odd: 0.8,
          sort: (i: number) => n(i) / td(i, 24) / kd(i, ["savanna", "steppe", "monsoon"]),
          shield: "round"
        },
        {
          name: "Siyam",
          development: 32,
          base: "thai",
          odd: 0.5,
          sort: (i: number) => n(i) / td(i, 26) / kd(i, ["monsoon", "rainforest"]),
          shield: "vesicaPiscis"
        },
        {
          name: "Malakka",
          development: 33,
          base: "malay",
          odd: 0.5,
          sort: (i: number) => n(i) / td(i, 26) / kd(i, ["monsoon", "rainforest"]) / sf(i),
          shield: "oval"
        },
        {
          name: "Tibalaya",
          development: 28,
          base: "tibetan",
          odd: 0.3,
          sort: (i: number) => h[i] / td(i, 2) / kd(i, ["coldDesert", "steppe", "tundra"]),
          shield: "banner"
        },
        {
          name: "Angkora",
          development: 30,
          base: "khmer",
          odd: 0.4,
          sort: (i: number) => n(i) / td(i, 27) / bd(i, ["forest", "wetland"]),
          shield: "vesicaPiscis"
        },
        {
          name: "Tagaluz",
          development: 26,
          base: "tagalog",
          odd: 0.4,
          sort: (i: number) => n(i) / td(i, 27) / kd(i, ["monsoon", "rainforest"]) / sf(i),
          shield: "oval"
        },
        {
          name: "Turhan",
          development: 24,
          base: "turkic",
          odd: 0.6,
          sort: (i: number) => n(i) / td(i, 9) / kd(i, ["coldDesert", "steppe"]),
          shield: "banner"
        },
        {
          name: "Ararati",
          development: 32,
          base: "armenian",
          odd: 0.3,
          sort: (i: number) => (n(i) / td(i, 12)) * h[i],
          shield: "round"
        }
      ];
    }

    if (set === "english") {
      const name = ""; // given by `defineNames`
      return [
        { name, development: 36, base: "english", odd: 1, shield: "heater" },
        { name, development: 36, base: "english", odd: 1, shield: "wedged" },
        { name, development: 36, base: "english", odd: 1, shield: "swiss" },
        { name, development: 36, base: "english", odd: 1, shield: "oldFrench" },
        { name, development: 36, base: "english", odd: 1, shield: "swiss" },
        { name, development: 36, base: "english", odd: 1, shield: "spanish" },
        { name, development: 36, base: "english", odd: 1, shield: "hessen" },
        { name, development: 36, base: "english", odd: 1, shield: "fantasy5" },
        { name, development: 36, base: "english", odd: 1, shield: "fantasy4" },
        { name, development: 36, base: "english", odd: 1, shield: "fantasy1" }
      ];
    }

    if (set === "antique") {
      return [
        {
          name: "Roman",
          development: 24,
          base: "roman",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 14) / t[i],
          shield: "roman"
        }, // Roman
        {
          name: "Roman",
          development: 24,
          base: "roman",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 15) / sf(i),
          shield: "roman"
        }, // Roman
        {
          name: "Roman",
          development: 24,
          base: "roman",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 16) / sf(i),
          shield: "roman"
        }, // Roman
        {
          name: "Roman",
          development: 24,
          base: "roman",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 17) / t[i],
          shield: "roman"
        }, // Roman
        {
          name: "Hellenic",
          development: 23,
          base: "greek",
          odd: 1,
          sort: (i: number) => (n(i) / td(i, 18) / sf(i)) * h[i],
          shield: "boeotian"
        }, // Greek
        {
          name: "Hellenic",
          development: 23,
          base: "greek",
          odd: 1,
          sort: (i: number) => (n(i) / td(i, 19) / sf(i)) * h[i],
          shield: "boeotian"
        }, // Greek
        {
          name: "Macedonian",
          development: 21,
          base: "greek",
          odd: 0.5,
          sort: (i: number) => (n(i) / td(i, 12)) * h[i],
          shield: "round"
        }, // Greek
        {
          name: "Celtic",
          development: 18,
          base: "gaulish",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 11) ** 0.5 / kd(i, ["temperate"]),
          shield: "round"
        },
        {
          name: "Germanic",
          development: 16,
          base: "gothic",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 10) ** 0.5 / kd(i, ["temperate"]),
          shield: "round"
        },
        {
          name: "Persian",
          development: 21,
          base: "iranian",
          odd: 0.8,
          sort: (i: number) => (n(i) / td(i, 18)) * h[i],
          shield: "oval"
        }, // Iranian
        {
          name: "Scythian",
          development: 15,
          base: "iranian",
          odd: 0.5,
          sort: (i: number) => n(i) / td(i, 11) ** 0.5 / kd(i, ["steppe"]),
          shield: "round"
        }, // Iranian
        {
          name: "Cantabrian",
          development: 16,
          base: "basque",
          odd: 0.5,
          sort: (i: number) => (n(i) / td(i, 16)) * h[i],
          shield: "oval"
        }, // Basque
        {
          name: "Estian",
          development: 12,
          base: "finnic",
          odd: 0.2,
          sort: (i: number) => (n(i) / td(i, 5)) * t[i],
          shield: "pavise"
        }, // Finnic
        {
          name: "Carthaginian",
          development: 21,
          base: "phoenician",
          odd: 0.3,
          sort: (i: number) => n(i) / td(i, 20) / sf(i),
          shield: "oval"
        }, // Phoenician
        {
          name: "Hebrew",
          development: 19,
          base: "levantine",
          odd: 0.2,
          sort: (i: number) => (n(i) / td(i, 19)) * sf(i),
          shield: "oval"
        }, // Levantine
        {
          name: "Mesopotamian",
          development: 19,
          base: "mesopotamian",
          odd: 0.2,
          sort: (i: number) => n(i) / td(i, 22) / kd(i, ["hotDesert", "coldDesert", "savanna"]),
          shield: "oval"
        }, // Mesopotamian
        {
          name: "Egyptian",
          development: 23,
          base: "egyptian",
          odd: 0.5,
          sort: (i: number) => n(i) / td(i, 24) / kd(i, ["hotDesert", "coldDesert", "savanna"]),
          shield: "oval"
        },
        {
          name: "Colchian",
          development: 20,
          base: "georgian",
          odd: 0.3,
          sort: (i: number) => (n(i) / td(i, 13)) * h[i],
          shield: "round"
        },
        {
          name: "Vedic",
          development: 24,
          base: "sanskrit",
          odd: 0.3,
          sort: (i: number) => n(i) / td(i, 26) / kd(i, ["savanna", "monsoon"]),
          shield: "vesicaPiscis"
        }
      ];
    }

    if (set === "highFantasy") {
      return [
        {
          name: "Quenian",
          development: 44,
          ancestry: "Elfish",
          base: "quenya",
          odd: 1,
          sort: (i: number) => (n(i) / kd(i, ["temperate", "rainforest", "taiga"], 10)) * t[i],
          shield: "gondor"
        },
        {
          name: "Eldar",
          development: 46,
          ancestry: "Elfish",
          base: "sindarin",
          odd: 1,
          sort: (i: number) => (n(i) / kd(i, ["temperate", "rainforest", "taiga"], 10)) * t[i],
          shield: "noldor"
        },
        {
          name: "Trow",
          development: 36,
          ancestry: "Dark Elfish",
          base: "dark-elven",
          odd: 0.9,
          sort: (i: number) => (n(i) / bd(i, ["forest", "wetland"], 10)) * t[i],
          shield: "hessen"
        },
        {
          name: "Lothian",
          development: 36,
          ancestry: "Dark Elfish",
          base: "dark-elven",
          odd: 0.3,
          sort: (i: number) => (n(i) / bd(i, ["forest", "wetland"], 10)) * t[i],
          shield: "wedged"
        },
        {
          name: "Dunirr",
          development: 50,
          ancestry: "Dwarven",
          base: "dwarven",
          odd: 1,
          sort: (i: number) => n(i) + h[i],
          shield: "ironHills"
        },
        {
          name: "Khazadur",
          development: 53,
          ancestry: "Dwarven",
          base: "dwarven",
          odd: 1,
          sort: (i: number) => n(i) + h[i],
          shield: "erebor"
        },
        {
          name: "Kobold",
          development: 18,
          ancestry: "Goblin",
          base: "goblin",
          odd: 1,
          sort: (i: number) => t[i] - s[i],
          shield: "moriaOrc"
        },
        {
          name: "Uruk",
          development: 18,
          ancestry: "Orkish",
          base: "orc",
          odd: 1,
          sort: (i: number) => h[i] * t[i],
          shield: "urukHai"
        },
        {
          name: "Ugluk",
          development: 15,
          ancestry: "Orkish",
          base: "orc",
          odd: 0.5,
          sort: (i: number) => (h[i] * t[i]) / kd(i, ["hotDesert", "coldDesert", "tundra", "ice"]),
          shield: "moriaOrc"
        },
        {
          name: "Yotunn",
          development: 8,
          ancestry: "Giants",
          base: "giant",
          odd: 0.7,
          sort: (i: number) => td(i, -10),
          shield: "pavise"
        },
        {
          name: "Rake",
          development: 28,
          ancestry: "Drakonic",
          base: "dovahzul",
          odd: 0.7,
          sort: (i: number) => -s[i],
          shield: "fantasy2"
        },
        {
          name: "Arago",
          development: 12,
          ancestry: "Arachnid",
          base: "arachnid",
          odd: 0.7,
          sort: (i: number) => t[i] - s[i],
          shield: "horsehead2"
        },
        {
          name: "Aj'Snaga",
          development: 22,
          ancestry: "Serpents",
          base: "serpents",
          odd: 0.7,
          sort: (i: number) => n(i) / bd(i, ["wetland"], 10),
          shield: "fantasy1"
        },
        {
          name: "Seraphel",
          development: 48,
          ancestry: "Angelic",
          base: "celestial",
          odd: 0.2,
          sort: (i: number) => (n(i) * h[i]) / td(i, 8),
          shield: "renaissance"
        },
        {
          name: "Cottan",
          development: 34,
          ancestry: "Halfling",
          base: "halfling",
          odd: 0.9,
          sort: (i: number) => n(i) / td(i, 13) / kd(i, ["steppe", "temperate"], 10),
          shield: "oldFrench"
        },
        {
          name: "Gnomkin",
          development: 44,
          ancestry: "Gnomish",
          base: "gnome",
          odd: 0.7,
          sort: (i: number) => (n(i) * h[i]) / td(i, 11) / kd(i, ["temperate", "taiga"], 5),
          shield: "renaissance"
        },
        {
          name: "Anor",
          development: 36,
          ancestry: "Human",
          base: "human-generic",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 10),
          shield: "fantasy5"
        },
        {
          name: "Dail",
          development: 32,
          ancestry: "Human",
          base: "human-generic",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 13),
          shield: "roman"
        },
        {
          name: "Rohand",
          development: 30,
          ancestry: "Human",
          base: "gothic",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 16),
          shield: "round"
        },
        {
          name: "Dulandir",
          development: 34,
          ancestry: "Human",
          base: "dothraki",
          odd: 1,
          sort: (i: number) => (n(i) / td(i, 5) / kd(i, ["coldDesert", "steppe", "tundra"], 7)) * t[i],
          shield: "easterling"
        },
        {
          name: "Valyr",
          development: 46,
          ancestry: "Human",
          base: "valyrian",
          odd: 1,
          sort: (i: number) => (n(i) / td(i, 18)) * t[i],
          shield: "fantasy3"
        }
      ];
    }

    if (set === "darkFantasy") {
      return [
        {
          name: "Angshire",
          development: 36,
          base: "english",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 10) / sf(i),
          shield: "heater"
        },
        {
          name: "Enlandic",
          development: 35,
          base: "english",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 12),
          shield: "heater"
        },
        {
          name: "Westen",
          development: 35,
          base: "english",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 10),
          shield: "heater"
        },
        {
          name: "Nortumbic",
          development: 33,
          base: "english",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 7),
          shield: "heater"
        },
        {
          name: "Mercian",
          development: 35,
          base: "english",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 9),
          shield: "heater"
        },
        {
          name: "Kentian",
          development: 35,
          base: "english",
          odd: 1,
          sort: (i: number) => n(i) / td(i, 12),
          shield: "heater"
        },
        {
          name: "Norse",
          development: 30,
          base: "nordic",
          odd: 0.7,
          sort: (i: number) => n(i) / td(i, 5) / sf(i),
          shield: "oldFrench"
        },
        {
          name: "Schwarzen",
          development: 36,
          base: "german",
          odd: 0.3,
          sort: (i: number) => n(i) / td(i, 10) / kd(i, ["temperate"]),
          shield: "gonfalon"
        },
        {
          name: "Luarian",
          development: 40,
          base: "french",
          odd: 0.3,
          sort: (i: number) => n(i) / td(i, 12) / kd(i, ["temperate"]),
          shield: "oldFrench"
        },
        {
          name: "Hetallian",
          development: 42,
          base: "italian",
          odd: 0.3,
          sort: (i: number) => n(i) / td(i, 15),
          shield: "oval"
        },
        {
          name: "Astellian",
          development: 36,
          base: "castillian",
          odd: 0.3,
          sort: (i: number) => n(i) / td(i, 16),
          shield: "spanish"
        },
        // rare real-world exotic
        {
          name: "Kiswaili",
          development: 28,
          base: "swahili",
          odd: 0.05,
          sort: (i: number) => n(i) / td(i, 29) / kd(i, ["hotDesert", "savanna", "monsoon", "rainforest"]),
          shield: "vesicaPiscis"
        },
        {
          name: "Yoruba",
          development: 27,
          base: "nigerian",
          odd: 0.05,
          sort: (i: number) => n(i) / td(i, 15) / kd(i, ["monsoon", "rainforest"]),
          shield: "vesicaPiscis"
        },
        {
          name: "Koryo",
          development: 36,
          base: "korean",
          odd: 0.05,
          sort: (i: number) => n(i) / td(i, 12) / t[i],
          shield: "round"
        },
        {
          name: "Hantzu",
          development: 42,
          base: "chinese",
          odd: 0.05,
          sort: (i: number) => n(i) / td(i, 13),
          shield: "banner"
        },
        {
          name: "Yamoto",
          development: 35,
          base: "japanese",
          odd: 0.05,
          sort: (i: number) => n(i) / td(i, 15) / t[i],
          shield: "round"
        },
        {
          name: "Guantzu",
          development: 38,
          base: "cantonese",
          odd: 0.05,
          sort: (i: number) => n(i) / td(i, 17),
          shield: "banner"
        },
        {
          name: "Khalasar",
          development: 26,
          ancestry: "Human",
          base: "dothraki",
          odd: 0.3,
          sort: (i: number) => (n(i) / td(i, 5) / kd(i, ["coldDesert", "steppe", "tundra"], 7)) * t[i],
          shield: "banner"
        },
        {
          name: "Turan",
          development: 30,
          base: "turkish",
          odd: 0.05,
          sort: (i: number) => n(i) / td(i, 12),
          shield: "round"
        },
        {
          name: "Amazi",
          development: 28,
          base: "amazigh",
          odd: 0.05,
          sort: (i: number) => (n(i) / td(i, 19) / kd(i, ["hotDesert", "coldDesert", "savanna"], 7)) * t[i],
          shield: "round"
        },
        {
          name: "Eurabic",
          development: 40,
          base: "arabic",
          odd: 0.05,
          sort: (i: number) => (n(i) / td(i, 26) / kd(i, ["hotDesert", "coldDesert"], 7)) * t[i],
          shield: "round"
        },
        {
          name: "Rucian",
          development: 32,
          base: "ruthenian",
          odd: 0.05,
          sort: (i: number) => (n(i) / td(i, 6)) * t[i],
          shield: "round"
        },
        {
          name: "Keltan",
          development: 30,
          base: "welsh",
          odd: 0.1,
          sort: (i: number) => n(i) / td(i, 11) ** 0.5 / kd(i, ["temperate"]),
          shield: "vesicaPiscis"
        },
        {
          name: "Elladan",
          development: 36,
          base: "greek",
          odd: 0.2,
          sort: (i: number) => (n(i) / td(i, 18) / sf(i)) * h[i],
          shield: "boeotian"
        },
        {
          name: "Romian",
          development: 36,
          base: "roman",
          odd: 0.2,
          sort: (i: number) => n(i) / td(i, 14) / t[i],
          shield: "roman"
        },
        {
          name: "Valyr",
          development: 46,
          ancestry: "Human",
          base: "valyrian",
          odd: 0.3,
          sort: (i: number) => (n(i) / td(i, 18)) * t[i],
          shield: "fantasy3"
        },
        // fantasy races
        {
          name: "Eldar",
          development: 46,
          ancestry: "Elfish",
          base: "sindarin",
          odd: 0.5,
          sort: (i: number) => (n(i) / kd(i, ["temperate", "rainforest", "taiga"], 10)) * t[i],
          shield: "fantasy5"
        }, // Elves
        {
          name: "Trow",
          development: 36,
          ancestry: "Dark Elfish",
          base: "dark-elven",
          odd: 0.8,
          sort: (i: number) => (n(i) / bd(i, ["forest", "wetland"], 10)) * t[i],
          shield: "hessen"
        }, // Dark Elves
        {
          name: "Durinn",
          development: 53,
          ancestry: "Dwarven",
          base: "dwarven",
          odd: 0.8,
          sort: (i: number) => n(i) + h[i],
          shield: "erebor"
        }, // Dwarven
        {
          name: "Kobblin",
          development: 18,
          ancestry: "Goblin",
          base: "goblin",
          odd: 0.8,
          sort: (i: number) => t[i] - s[i],
          shield: "moriaOrc"
        }, // Goblin
        {
          name: "Uruk",
          development: 18,
          ancestry: "Orkish",
          base: "orc",
          odd: 0.8,
          sort: (i: number) => (h[i] * t[i]) / kd(i, ["hotDesert", "coldDesert", "tundra", "ice"]),
          shield: "urukHai"
        }, // Orc
        {
          name: "Yotunn",
          development: 8,
          ancestry: "Giants",
          base: "giant",
          odd: 0.8,
          sort: (i: number) => td(i, -10),
          shield: "pavise"
        }, // Giant
        {
          name: "Drake",
          development: 28,
          ancestry: "Drakonic",
          base: "dovahzul",
          odd: 0.9,
          sort: (i: number) => -s[i],
          shield: "fantasy2"
        }, // Draconic
        {
          name: "Rakhnid",
          development: 12,
          ancestry: "Arachnid",
          base: "arachnid",
          odd: 0.9,
          sort: (i: number) => t[i] - s[i],
          shield: "horsehead2"
        }, // Arachnid
        {
          name: "Aj'Snaga",
          development: 22,
          ancestry: "Serpents",
          base: "serpents",
          odd: 0.9,
          sort: (i: number) => n(i) / bd(i, ["wetland"], 10),
          shield: "fantasy1"
        }, // Serpents
        {
          name: "Seraphel",
          development: 48,
          ancestry: "Angelic",
          base: "celestial",
          odd: 0.2,
          sort: (i: number) => (n(i) * h[i]) / td(i, 8),
          shield: "renaissance"
        }, // Angels
        {
          name: "Infernum",
          development: 30,
          ancestry: "Infernal",
          base: "infernal",
          odd: 0.9,
          sort: (i: number) => h[i] / td(i, 30),
          shield: "fantasy4"
        }
      ];
    }

    if (set === "random") {
      const ids = NameBases.all.map(({ id }) => id);
      const common = ids.filter(id => id !== "robotic");
      return range(count).map(() => {
        const drawn = ra(ids);
        const base = drawn === "robotic" && !P(0.05) ? ra(common) : drawn; // robotic is very rare
        return { name: "", base, odd: 1, shield: this.getRandomShield() }; // `defineNames` gives the name and development
      });
    }

    // all-world
    return [
      {
        name: "Shwazen",
        development: 36,
        base: "german",
        odd: 0.7,
        sort: (i: number) => n(i) / td(i, 10) / kd(i, ["temperate"]),
        shield: "hessen"
      },
      {
        name: "Angshire",
        development: 36,
        base: "english",
        odd: 1,
        sort: (i: number) => n(i) / td(i, 10) / sf(i),
        shield: "heater"
      },
      {
        name: "Luari",
        development: 40,
        base: "french",
        odd: 0.6,
        sort: (i: number) => n(i) / td(i, 12) / kd(i, ["temperate"]),
        shield: "oldFrench"
      },
      {
        name: "Tallian",
        development: 42,
        base: "italian",
        odd: 0.6,
        sort: (i: number) => n(i) / td(i, 15),
        shield: "horsehead2"
      },
      {
        name: "Astellian",
        development: 36,
        base: "castillian",
        odd: 0.6,
        sort: (i: number) => n(i) / td(i, 16),
        shield: "spanish"
      },
      {
        name: "Rucian",
        development: 32,
        base: "ruthenian",
        odd: 0.7,
        sort: (i: number) => (n(i) / td(i, 6)) * t[i],
        shield: "round"
      },
      {
        name: "Norse",
        development: 30,
        base: "nordic",
        odd: 0.7,
        sort: (i: number) => n(i) / td(i, 5),
        shield: "heater"
      },
      {
        name: "Elladan",
        development: 36,
        base: "greek",
        odd: 0.7,
        sort: (i: number) => (n(i) / td(i, 18)) * h[i],
        shield: "boeotian"
      },
      {
        name: "Romian",
        development: 36,
        base: "roman",
        odd: 0.7,
        sort: (i: number) => n(i) / td(i, 15),
        shield: "roman"
      },
      {
        name: "Soumi",
        development: 28,
        base: "finnic",
        odd: 0.3,
        sort: (i: number) => (n(i) / td(i, 5) / kd(i, ["taiga"])) * t[i],
        shield: "pavise"
      },
      {
        name: "Koryo",
        development: 36,
        base: "korean",
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 12) / t[i],
        shield: "round"
      },
      {
        name: "Hantzu",
        development: 42,
        base: "chinese",
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 13),
        shield: "banner"
      },
      {
        name: "Yamoto",
        development: 35,
        base: "japanese",
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 15) / t[i],
        shield: "round"
      },
      {
        name: "Portuzian",
        development: 36,
        base: "portuguese",
        odd: 0.4,
        sort: (i: number) => n(i) / td(i, 17) / sf(i),
        shield: "spanish"
      },
      {
        name: "Nawatli",
        development: 18,
        base: "nahuatl",
        odd: 0.1,
        sort: (i: number) => h[i] / td(i, 18) / kd(i, ["rainforest"]),
        shield: "square"
      },
      {
        name: "Vengrian",
        development: 33,
        base: "hungarian",
        odd: 0.2,
        sort: (i: number) => (n(i) / td(i, 11) / kd(i, ["steppe"])) * t[i],
        shield: "wedged"
      },
      {
        name: "Turchian",
        development: 35,
        base: "turkish",
        odd: 0.2,
        sort: (i: number) => n(i) / td(i, 13),
        shield: "round"
      },
      {
        name: "Amazi",
        development: 28,
        base: "amazigh",
        odd: 0.1,
        sort: (i: number) => (n(i) / td(i, 19) / kd(i, ["hotDesert", "coldDesert", "savanna"], 7)) * t[i],
        shield: "round"
      },
      {
        name: "Eurabic",
        development: 40,
        base: "arabic",
        odd: 0.2,
        sort: (i: number) => (n(i) / td(i, 26) / kd(i, ["hotDesert", "coldDesert"], 7)) * t[i],
        shield: "round"
      },
      {
        name: "Inuk",
        development: 6,
        base: "inuit",
        odd: 0.05,
        sort: (i: number) => td(i, -1) / kd(i, ["tundra", "ice"]) / sf(i),
        shield: "square"
      },
      {
        name: "Euskati",
        development: 30,
        base: "basque",
        odd: 0.05,
        sort: (i: number) => (n(i) / td(i, 15)) * h[i],
        shield: "spanish"
      },
      {
        name: "Yoruba",
        development: 27,
        base: "nigerian",
        odd: 0.05,
        sort: (i: number) => n(i) / td(i, 15) / kd(i, ["monsoon", "rainforest"]),
        shield: "vesicaPiscis"
      },
      {
        name: "Keltan",
        development: 30,
        base: "welsh",
        odd: 0.05,
        sort: (i: number) => (n(i) / td(i, 11) / kd(i, ["temperate"])) * t[i],
        shield: "vesicaPiscis"
      },
      {
        name: "Efratic",
        development: 35,
        base: "mesopotamian",
        odd: 0.05,
        sort: (i: number) => (n(i) / td(i, 22)) * t[i],
        shield: "diamond"
      },
      {
        name: "Tehrani",
        development: 38,
        base: "iranian",
        odd: 0.1,
        sort: (i: number) => (n(i) / td(i, 18)) * h[i],
        shield: "round"
      },
      {
        name: "Maui",
        development: 12,
        base: "hawaiian",
        odd: 0.05,
        sort: (i: number) => n(i) / td(i, 24) / sf(i) / t[i],
        shield: "round"
      },
      {
        name: "Carnatic",
        development: 33,
        base: "karnataka",
        odd: 0.05,
        sort: (i: number) => n(i) / td(i, 26),
        shield: "round"
      },
      {
        name: "Inqan",
        development: 20,
        base: "quechua",
        odd: 0.05,
        sort: (i: number) => h[i] / td(i, 13),
        shield: "square"
      },
      {
        name: "Kiswaili",
        development: 28,
        base: "swahili",
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 29) / kd(i, ["hotDesert", "savanna", "monsoon", "rainforest"]),
        shield: "vesicaPiscis"
      },
      {
        name: "Vietic",
        development: 32,
        base: "vietnamese",
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 25) / kd(i, ["rainforest"], 7) / t[i],
        shield: "banner"
      },
      {
        name: "Guantzu",
        development: 38,
        base: "cantonese",
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 17),
        shield: "banner"
      },
      {
        name: "Ulus",
        development: 26,
        base: "mongolian",
        odd: 0.1,
        sort: (i: number) => (n(i) / td(i, 5) / kd(i, ["coldDesert", "steppe", "tundra"], 7)) * t[i],
        shield: "banner"
      },
      {
        name: "Levent",
        development: 35,
        base: "levantine",
        odd: 0.2,
        sort: (i: number) => (n(i) / td(i, 18)) * sf(i),
        shield: "oval"
      }, // Levantine
      {
        name: "Polan",
        development: 32,
        base: "polish",
        odd: 0.4,
        sort: (i: number) => n(i) / td(i, 8) / kd(i, ["temperate"]),
        shield: "polish"
      },
      {
        name: "Gaelan",
        development: 26,
        base: "gaelic",
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 9) / kd(i, ["temperate"]) / sf(i),
        shield: "oval"
      },
      {
        name: "Bharati",
        development: 36,
        base: "hindustani",
        odd: 0.2,
        sort: (i: number) => n(i) / td(i, 24) / kd(i, ["savanna", "steppe", "monsoon"]),
        shield: "round"
      },
      {
        name: "Siyam",
        development: 32,
        base: "thai",
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 26) / kd(i, ["monsoon", "rainforest"]),
        shield: "vesicaPiscis"
      },
      {
        name: "Abyssini",
        development: 28,
        base: "ethiopic",
        odd: 0.1,
        sort: (i: number) => (n(i) / td(i, 19)) * h[i],
        shield: "vesicaPiscis"
      },
      {
        name: "Kemeti",
        development: 35,
        base: "egyptian",
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 24) / kd(i, ["hotDesert", "coldDesert", "savanna"]),
        shield: "oval"
      },
      {
        name: "Malakka",
        development: 33,
        base: "malay",
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 26) / kd(i, ["monsoon", "rainforest"]) / sf(i),
        shield: "oval"
      },
      {
        name: "Kartlian",
        development: 32,
        base: "georgian",
        odd: 0.1,
        sort: (i: number) => (n(i) / td(i, 13)) * h[i],
        shield: "round"
      },
      {
        name: "Litvan",
        development: 30,
        base: "lithuanian",
        odd: 0.2,
        sort: (i: number) => (n(i) / td(i, 7) / kd(i, ["temperate", "taiga"])) * t[i],
        shield: "pavise"
      },
      {
        name: "Mayab",
        development: 20,
        base: "maya",
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 24) / kd(i, ["monsoon", "rainforest"]),
        shield: "square"
      },
      {
        name: "Tibalaya",
        development: 28,
        base: "tibetan",
        odd: 0.1,
        sort: (i: number) => h[i] / td(i, 2) / kd(i, ["coldDesert", "steppe", "tundra"]),
        shield: "banner"
      },
      {
        name: "Ojibwata",
        development: 12,
        base: "ojibwe",
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 6) / kd(i, ["temperate", "taiga"]),
        shield: "round"
      },
      {
        name: "Batavan",
        development: 38,
        base: "dutch",
        odd: 0.2,
        sort: (i: number) => n(i) / td(i, 10) / sf(i),
        shield: "renaissance"
      },
      {
        name: "Vlahian",
        development: 30,
        base: "romanian",
        odd: 0.2,
        sort: (i: number) => (n(i) / td(i, 10) / kd(i, ["steppe", "temperate"])) * h[i],
        shield: "wedged"
      },
      {
        name: "Raskan",
        development: 31,
        base: "serbian",
        odd: 0.2,
        sort: (i: number) => (n(i) / td(i, 12)) * h[i],
        shield: "round"
      },
      {
        name: "Zulandi",
        development: 20,
        base: "zulu",
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 20) / kd(i, ["savanna", "steppe"]),
        shield: "oval"
      },
      {
        name: "Songhara",
        development: 26,
        base: "songhai",
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 28) / kd(i, ["hotDesert", "savanna"]),
        shield: "round"
      },
      {
        name: "Iroqana",
        development: 14,
        base: "iroquoian",
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 8) / kd(i, ["temperate"]),
        shield: "round"
      },
      {
        name: "Lakoti",
        development: 12,
        base: "siouan",
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 10) / kd(i, ["steppe"]),
        shield: "round"
      },
      {
        name: "Navahan",
        development: 12,
        base: "navajo",
        odd: 0.1,
        sort: (i: number) => (n(i) / td(i, 14) / kd(i, ["hotDesert", "coldDesert"])) * h[i],
        shield: "round"
      },
      {
        name: "Maorua",
        development: 16,
        base: "maori",
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 13) / kd(i, ["temperate"]) / sf(i),
        shield: "oval"
      },
      {
        name: "Tagaluz",
        development: 26,
        base: "tagalog",
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 27) / kd(i, ["monsoon", "rainforest"]) / sf(i),
        shield: "oval"
      },
      {
        name: "Angkora",
        development: 30,
        base: "khmer",
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 27) / bd(i, ["forest", "wetland"]),
        shield: "vesicaPiscis"
      },
      {
        name: "Sanskara",
        development: 32,
        base: "sanskrit",
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 26) / kd(i, ["savanna", "monsoon"]),
        shield: "vesicaPiscis"
      },
      {
        name: "Turhan",
        development: 24,
        base: "turkic",
        odd: 0.2,
        sort: (i: number) => n(i) / td(i, 9) / kd(i, ["coldDesert", "steppe"]),
        shield: "banner"
      },
      {
        name: "Ararati",
        development: 32,
        base: "armenian",
        odd: 0.1,
        sort: (i: number) => (n(i) / td(i, 12)) * h[i],
        shield: "round"
      }
    ];
  }

  generate() {
    options.map.cultures.set = options.generation.cultures.set;
    this.cells = pack.cells;
    const cultureIds = new Uint16Array(this.cells.i.length); // cell cultures

    const culturesInputNumber = options.generation.cultures.limit;
    const culturesInSetNumber = CULTURE_SETS[options.map.cultures.set]?.max ?? 0;
    let count = Math.min(culturesInputNumber, culturesInSetNumber);
    const populated = this.cells.i.filter((i: number) => this.cells.s[i]); // populated cells

    if (populated.length < count * 25) {
      count = Math.ceil(populated.length / 25); // a tiny land still gets a culture
      if (!count) {
        log.warn(`There are no populated cells. Cannot generate cultures`);
        pack.cultures = [
          {
            name: "Wildlands",
            i: 0,
            base: "english",
            shield: "round",
            type: DEFAULT_CULTURE_TYPE,
            tags: []
          }
        ];
        this.cells.culture = cultureIds;

        report(
          [
            `<b>${t("Extreme climate warning")}</b>`,
            t("The climate is harsh and people cannot live in this world."),
            t("No cultures, states and burgs will be created."),
            t("Please consider changing climate settings in the Climate Editor")
          ].join("<br>")
        );
        return;
      } else {
        log.warn(`Not enough populated cells (${populated.length}). Will generate only ${count} cultures`);
        report(
          [
            `<b>${t("Extreme climate warning")}</b>`,
            t("There are only {{populated}} populated cells and it's insufficient livable area.", {
              populated: populated.length
            }),
            t("Cultures to generate: {{cultures}}, requested: {{limit}}", {
              cultures: count,
              limit: options.generation.cultures.limit
            }),
            t("Please consider changing climate settings in the Climate Editor")
          ].join("<br>")
        );
      }
    }

    const selectCultures = (culturesNumber: number): Culture[] => {
      const defaultCultures = this.getDefault(culturesNumber);
      const cultures: Culture[] = [];

      pack.cultures?.forEach(culture => {
        if (culture.lock && !culture.removed) cultures.push(culture);
      });

      if (!cultures.length) {
        if (culturesNumber === defaultCultures.length) return defaultCultures as Culture[];
        if (defaultCultures.every(d => d.odd === 1)) return defaultCultures.splice(0, culturesNumber) as Culture[];
      }

      while (cultures.length < culturesNumber && defaultCultures.length > 0) {
        let culture: Culture;
        let rnd: number;
        let i = 0; // attempts for this pick
        do {
          rnd = rand(defaultCultures.length - 1);
          culture = defaultCultures[rnd] as Culture;
          i++;
        } while (i < 200 && !P(culture.odd as number));
        cultures.push(culture);
        defaultCultures.splice(rnd, 1);
      }
      return cultures;
    };

    const cultures = selectCultures(count);
    pack.cultures = cultures;
    const centers = quadtree<[number, number]>();
    const colors = getColors(count);
    const emblemShape = Emblems.shape;

    const codes: string[] = [];

    const placeCenter = (sortingFn: (i: number) => number) => {
      let spacing = (options.map.graph.width + options.map.graph.height) / 2 / count;
      const MAX_ATTEMPTS = 100;

      const score = new Float64Array(this.cells.i.length);
      for (const i of populated) score[i] = sortingFn(i);
      const sorted = [...populated].sort((a, b) => score[b] - score[a]);
      const max = Math.floor(sorted.length / 2);

      let cellId = 0;
      for (let i = 0; i < MAX_ATTEMPTS; i++) {
        cellId = sorted[biased(0, max, 5)];
        spacing *= 0.9;
        if (!cultureIds[cellId] && !centers.find(this.cells.p[cellId][0], this.cells.p[cellId][1], spacing)) break;
      }

      return cellId;
    };

    // set culture type based on culture center position
    const defineCultureType = (i: number) => {
      if (this.cells.h[i] < 70 && Biomes.is(this.cells.biome[i], "nomadic")) return "Nomadic"; // high penalty in forest biomes and near coastline
      if (this.cells.h[i] > 50) return "Highland"; // no penalty for hills and mountains, high for other elevations
      const f = this.cells.t[i] === 1 ? pack.features[this.cells.f[this.cells.haven[i]]] : null; // opposite feature, coastal cells only
      if (f?.type === "lake" && f.cells > 5) return "Lake"; // low water cross penalty and high for growth not along coastline
      if (
        (this.cells.harbor[i] && f?.type !== "lake" && P(0.1)) ||
        (this.cells.harbor[i] === 1 && P(0.6)) ||
        (pack.features[this.cells.f[i]].subtype === "isle" && P(0.4))
      )
        return "Naval"; // low water cross penalty and high for non-along-coastline growth
      if (this.cells.r[i] && this.cells.fl[i] > 100) return "River"; // no River cross penalty, penalty for non-River growth
      if (this.cells.t[i] > 2 && Biomes.is(this.cells.biome[i], "forest")) return "Hunting"; // high penalty in non-native biomes
      return DEFAULT_CULTURE_TYPE;
    };

    const defineCultureExpansionism = (type: CultureType) => {
      let base = 1; // Generic
      if (type === "Lake") base = 0.8;
      else if (type === "Naval") base = 1.5;
      else if (type === "River") base = 0.9;
      else if (type === "Nomadic") base = 1.5;
      else if (type === "Hunting") base = 0.7;
      else if (type === "Highland") base = 1.2;
      return rn(((Math.random() * options.generation.cultures.sizeVariety) / 2 + 1) * base, 1);
    };

    // kept cultures get new ids by position: their origins must follow
    const keptIds = new Map(cultures.flatMap((c, at): [number, number][] => (c.lock ? [[c.i!, at + 1]] : [])));
    keptIds.set(0, 0);

    cultures.forEach((c: Culture, i: number) => {
      const newId = i + 1;

      if (c.lock) {
        codes.push(c.code as string);
        const origins = (c.origins ?? []).flatMap(origin => keptIds.get(origin ?? 0) ?? []);
        c.origins = origins.length ? origins : [0];
        const lockedCenter = c.center === undefined ? undefined : this.cells.p[c.center];
        if (lockedCenter) centers.add(lockedCenter);

        for (const i of this.cells.i) {
          if (this.cells.culture[i] === c.i) cultureIds[i] = newId;
        }

        c.i = newId;
        return;
      }

      const sortingFn = c.sort ? c.sort : (i: number) => this.cells.s[i];
      const center = placeCenter(sortingFn);

      centers.add(this.cells.p[center]);
      c.center = center;
      c.i = newId;
      delete c.odd;
      delete c.sort;
      c.color = colors[i];
      c.type = defineCultureType(center);
      c.expansionism = defineCultureExpansionism(c.type);
      c.origins = [0];
      if (c.name) {
        c.development ??= DEFAULT_DEVELOPMENT;
        c.code = abbreviate(c.name, codes);
        codes.push(c.code);
      }
      cultureIds[center] = newId;
      if (emblemShape === "random") c.shield = this.getRandomShield();
      c.tags = c.tags ?? [];
    });

    this.cells.culture = cultureIds;

    // the first culture with id 0 is for wildlands
    cultures.unshift({
      name: "Wildlands",
      i: 0,
      base: "english",
      origins: [null],
      shield: "round",
      type: DEFAULT_CULTURE_TYPE,
      tags: []
    });
  }

  /** Name the cultures drawn without a name, once their bases are loaded */
  defineNames(): void {
    const codes = pack.cultures.flatMap(culture => culture.code ?? []);
    for (const culture of pack.cultures) {
      if (culture.name) continue;
      culture.name = Names.getPeople(culture.base);
      culture.development ??= getNameDevelopment(culture.name);
      culture.code = abbreviate(culture.name, codes);
      codes.push(culture.code);
    }
  }

  /** Found a culture centered at a map point; it takes land when cultures are recalculated. Returns its id */
  add(x: number, y: number): number {
    const center = Pack.requireCell(x, y);
    if (pack.cells.h[center] < 20) throw new Error("A culture center cannot be placed in the water");
    if (pack.cultures.some(c => c.i && !c.removed && c.center === center))
      throw new Error(`Cell ${center} is already a culture center`);
    const usedNames = new Set(pack.cultures.filter(c => c.i && !c.removed).map(c => c.name));
    const preset = this.getDefault().find(c => !c.name || !usedNames.has(c.name)); // a set's culture not on the map yet
    let base: string, name: string, ancestry: string | undefined, development: number | undefined;

    if (preset) {
      ({ base, ancestry, development } = preset);
      name = preset.name || Names.getPeople(base);
    } else {
      // add random culture based on one of the current ones
      const culture = rand(pack.cultures.length - 1);
      base = pack.cultures[culture].base;
      name = Names.getPeople(base);
      ancestry = pack.cultures[culture].ancestry;
      development = pack.cultures[culture].development;
    }

    const code = abbreviate(name, pack.cultures.map(c => c.code) as string[]);
    const i = pack.cultures.length;
    const color = getRandomColor();

    const newCulture: Culture = {
      name,
      color,
      base,
      center,
      i,
      expansionism: 1,
      development: development ?? DEFAULT_DEVELOPMENT,
      type: DEFAULT_CULTURE_TYPE,
      cells: 0,
      area: 0,
      rural: 0,
      urban: 0,
      origins: [pack.cells.culture[center]],
      code,
      shield: Emblems.shape === "random" ? this.getRandomShield() : "",
      tags: []
    };
    if (ancestry) newCulture.ancestry = ancestry;
    pack.cultures.push(newCulture);
    return i;
  }

  expand() {
    const { cells, cultures } = pack;

    const queue = new FlatQueue<{ cellId: number; cultureId: number; priority: number }>();
    const cost: number[] = [];

    const growthRate = options.generation.cultures.growthRate;
    const maxExpansionCost = cells.i.length * 0.6 * growthRate; // limit cost for culture growth

    // remove culture from all cells except of locked
    const hasLocked = cultures.some(c => !c.removed && c.lock);
    if (hasLocked) {
      for (const cellId of cells.i) {
        const culture = cultures[cells.culture[cellId]];
        if (culture.lock) continue;
        cells.culture[cellId] = 0;
      }
    } else {
      cells.culture = new Uint16Array(cells.i.length);
    }

    for (const culture of cultures) {
      if (!culture.i || culture.removed || culture.lock) continue;
      queue.push({ cellId: culture.center as number, cultureId: culture.i, priority: 0 }, 0);
    }

    const getBiomeCost = (c: number, biome: number, type: string) => {
      if (Biomes.isAlike(cells.biome[cultures[c].center as number], biome)) return 10; // tiny penalty for native ground
      if (type === "Hunting") return options.map.biomes[biome].cost * 5; // non-native biome penalty for hunters
      if (type === "Nomadic" && Biomes.is(biome, "forest")) return options.map.biomes[biome].cost * 10; // forest biome penalty for nomads
      return options.map.biomes[biome].cost * 2; // general non-native biome penalty
    };

    const getHeightCost = (i: number, h: number, type: string) => {
      const f = pack.features[cells.f[i]],
        a = cells.area[i];
      if (type === "Lake" && f.type === "lake") return 10; // no lake crossing penalty for Lake cultures
      if (type === "Naval" && h < 20) return a * 2; // low sea/lake crossing penalty for Naval cultures
      if (type === "Nomadic" && h < 20) return a * 50; // giant sea/lake crossing penalty for Nomads
      if (h < 20) return a * 6; // general sea/lake crossing penalty
      if (type === "Highland" && h < 44) return 3000; // giant penalty for highlanders on lowlands
      if (type === "Highland" && h < 62) return 200; // giant penalty for highlanders on lowhills
      if (type === "Highland") return 0; // no penalty for highlanders on highlands
      if (h >= 67) return 200; // general mountains crossing penalty
      if (h >= 44) return 30; // general hills crossing penalty
      return 0;
    };

    while (queue.length) {
      const { cellId, priority, cultureId } = queue.pop();
      const { type, expansionism } = cultures[cultureId];
      const sourceBiome = cells.biome[cellId];

      cells.c[cellId].forEach(neibCellId => {
        if (hasLocked) {
          const neibCultureId = cells.culture[neibCellId];
          if (neibCultureId && cultures[neibCultureId].lock) return; // do not overwrite cell of locked culture
        }

        const targetBiome = cells.biome[neibCellId];
        const biomeCost = getBiomeCost(cultureId, targetBiome, type as string);
        const biomeChangeCost = sourceBiome === targetBiome ? 0 : 20; // penalty on biome change
        const heightCost = getHeightCost(neibCellId, cells.h[neibCellId], type as string);
        const riverCost = getRiverCost(cells.r[neibCellId], neibCellId, type as string);
        const typeCost = getTypeCost(cells.t[neibCellId], type as string);
        const cellCost = (biomeCost + biomeChangeCost + heightCost + riverCost + typeCost) / (expansionism as number);
        const totalCost = priority + cellCost;

        if (totalCost > maxExpansionCost) return;

        if (!cost[neibCellId] || totalCost < cost[neibCellId]) {
          if (cells.pop[neibCellId] > 0) cells.culture[neibCellId] = cultureId; // assign culture to populated cell
          cost[neibCellId] = totalCost;
          queue.push({ cellId: neibCellId, cultureId, priority: totalCost }, totalCost);
        }
      });
    }
  }

  /** Rename a culture; its code is recomputed */
  rename(cultureId: number, name: string): void {
    const culture = pack.cultures[cultureId];
    if (!culture || culture.removed) throw new Error(`Culture ${cultureId} does not exist`);
    culture.name = requireName(name);
    culture.code = abbreviate(
      culture.name,
      pack.cultures.flatMap(other => (other !== culture && other.code ? [other.code] : []))
    );
  }

  /** Set a culture's ancestry, or delete if empty */
  setAncestry(cultureId: number, ancestry: string): void {
    const culture = this.living(cultureId);
    const trimmed = ancestry.trim();
    if (trimmed) culture.ancestry = trimmed;
    else delete culture.ancestry;
  }

  /** Set a culture's color */
  recolor(cultureId: number, color: string): void {
    this.living(cultureId).color = requireColor(color);
  }

  /** Set a culture's type: Generic, Hunting, Highland, River, Lake, Naval or Nomadic */
  setType(cultureId: number, type: string): void {
    this.living(cultureId).type = requireOneOf(type, CULTURE_TYPES, "The type");
  }

  /** Set the name base a culture takes its names from, by the base's id */
  setBase(cultureId: number, baseId: string): void {
    if (!NameBases.has(baseId)) throw new Error(`Name base ${baseId} does not exist`);
    this.living(cultureId).base = baseId;
  }

  /** Set how strongly a culture expands when cultures are recalculated, from 0 to 99 */
  setExpansionism(cultureId: number, expansionism: number): void {
    if (typeof expansionism !== "number" || !(expansionism >= 0 && expansionism <= 99))
      throw new Error("The expansionism must be a number from 0 to 99");
    this.living(cultureId).expansionism = expansionism;
  }

  /** Set a culture's development at its center, a whole number from 1 to 100; takes effect when development is regenerated */
  setDevelopment(cultureId: number, development: number): void {
    if (!Number.isInteger(development) || development < 1 || development > 100)
      throw new Error("The development must be a whole number from 1 to 100");
    this.living(cultureId).development = development;
  }

  /** Redraw culture borders from their centers, types and expansionism; burgs take their cell's culture */
  recalculate(): void {
    this.expand();
    for (const burg of pack.burgs) if (burg?.i && !burg.removed) burg.culture = pack.cells.culture[burg.cell];
  }

  /** Remove a culture; its lands, burgs, states and religions fall to the wildlands */
  remove(cultureId: number): void {
    const culture = this.living(cultureId);
    if (!cultureId) throw new Error("The wildlands cannot be removed");
    const { burgs, states, religions, cells, cultures } = pack;
    for (const burg of burgs) if (burg?.i && burg.culture === cultureId) burg.culture = 0;
    for (const state of states) if (state.culture === cultureId) state.culture = 0;
    for (const religion of religions) if (religion.culture === cultureId) religion.culture = 0;
    cells.culture.forEach((owner, cell) => {
      if (owner === cultureId) cells.culture[cell] = 0;
    });
    culture.removed = true;
    for (const other of cultures) {
      if (!other.i || other.removed || !other.origins) continue;
      other.origins = other.origins.filter(origin => origin !== cultureId);
      if (!other.origins.length) other.origins = [0];
    }
  }

  /** Set a culture's rural and urban population, in people: its cells and burgs scale to the totals */
  setPopulation(cultureId: number, rural: number, urban: number): void {
    this.living(cultureId);
    const { cells } = pack;
    Population.setArea(
      Population.landCells(cell => cells.culture[cell] === cultureId),
      Population.burgIds(burg => burg.culture === cultureId),
      rural,
      urban
    );
  }

  /** Lock a culture so regeneration keeps it, or unlock it */
  setLocked(cultureId: number, locked: boolean): void {
    const culture = this.living(cultureId);
    if (locked) culture.lock = true;
    else delete culture.lock;
  }

  /** Set a culture's origins, as the Hierarchy tree does: the first is primary (0 = top level), the rest secondary */
  setOrigins(cultureId: number, originIds: number[]): void {
    this.living(cultureId).origins = requireOrigins(pack.cultures, cultureId, originIds);
  }

  /** Set a culture's short code, 1 to 3 characters */
  setCode(cultureId: number, code: string): void {
    this.living(cultureId).code = requireCode(code);
  }

  /** Move a culture's center to a land cell at a map point; it takes effect when cultures are recalculated */
  moveCenter(cultureId: number, x: number, y: number): void {
    const culture = this.living(cultureId);
    if (!cultureId) throw new Error("The wildlands have no center");
    const cell = Pack.requireCell(x, y);
    if (pack.cells.h[cell] < 20) throw new Error("A culture center cannot be placed in the water");
    const other = pack.cultures.find(item => item.i && !item.removed && item !== culture && item.center === cell);
    if (other) throw new Error(`Cell ${cell} is already the center of culture ${other.i}`);
    culture.center = cell;
  }

  /** Give land cells to a culture, or to the wildlands with id 0; burgs there take it too */
  setCells(cultureId: number, cellIds: number[]): void {
    this.living(cultureId);
    const { cells } = pack;
    if (!Array.isArray(cellIds) || !cellIds.length) throw new Error("Name at least one cell");
    for (const cell of cellIds) {
      if (!Number.isInteger(cell) || cell < 0 || cell >= cells.i.length) throw new Error(`Cell ${cell} does not exist`);
      if (cells.h[cell] < 20) throw new Error(`Cell ${cell} is water; cultures hold land only`);
    }
    for (const cell of cellIds) {
      cells.culture[cell] = cultureId;
      if (cells.burg[cell]) pack.burgs[cells.burg[cell]].culture = cultureId;
    }
  }

  /** Set a culture's emblem shape; emblems of its states, provinces and burgs take it, except icon emblems */
  setEmblemShape(cultureId: number, shape: string): void {
    const culture = this.living(cultureId);
    const shapes = Object.keys(Emblems.shields.types).flatMap(type => Object.keys(Emblems.shields[type]));
    culture.shield = requireOneOf(shape, shapes, "The shape");
    const reshape = (coa: Emblem | undefined) => {
      if (coa && !("icon" in coa)) coa.shield = culture.shield;
    };
    for (const state of pack.states) if (state.i && !state.removed && state.culture === cultureId) reshape(state.coa);
    for (const province of pack.provinces)
      if (province.i && !province.removed && pack.cells.culture[province.center] === cultureId) reshape(province.coa);
    for (const burg of pack.burgs) if (burg?.i && !burg.removed && burg.culture === cultureId) reshape(burg.coa);
  }

  private living(cultureId: number): Culture {
    const culture = pack.cultures[cultureId];
    if (!culture || culture.removed) throw new Error(`Culture ${cultureId} does not exist`);
    return culture;
  }

  /** Make the cultures anew; the bases they use are to be loaded next, then `defineNames` */
  regenerate(): void {
    const kept = pack.cultures?.filter(culture => culture.i && culture.lock && !culture.removed) ?? [];
    const previousIds = kept.map(culture => culture.i!);
    this.generate();
    this.expand();
    Goods.remapEntityMultipliers(
      "culture",
      new Map([[0, 0], ...kept.map((culture, at): [number, number] => [previousIds[at], culture.i!])])
    );

    pack.states = pack.states.map(state =>
      !state.i || state.removed ? state : { ...state, culture: pack.cells.culture[state.center] }
    );
    pack.burgs = pack.burgs.map(burg =>
      !burg.i || burg.removed ? burg : { ...burg, culture: pack.cells.culture[burg.cell] }
    );
    pack.religions = pack.religions.map(religion =>
      !religion.i || religion.removed ? religion : { ...religion, culture: pack.cells.culture[religion.center] }
    );
  }
}

export const Cultures = new CulturesGenerator();

/** Expansion cost of crossing a cell's river, for cultures and states of the culture type */
export function getRiverCost(riverId: number, cellId: number, type: string): number {
  if (type === "River") return riverId ? 0 : 100; // penalty for river cultures
  if (!riverId) return 0; // no penalty for others if there is no river
  return minmax(pack.cells.fl[cellId] / 10, 20, 100); // river penalty from 20 to 100 based on flux
}

/** Expansion cost of a cell by its distance to water, for cultures and states of the culture type */
export function getTypeCost(t: number, type: string): number {
  if (t === 1) return type === "Naval" || type === "Lake" ? 0 : type === "Nomadic" ? 60 : 20; // penalty for coastline
  if (t === 2) return type === "Naval" || type === "Nomadic" ? 30 : 0; // low penalty for land level 2 for Navals and nomads
  if (t !== -1) return type === "Naval" || type === "Lake" ? 100 : 0; // penalty for mainland for navals
  return 0;
}
