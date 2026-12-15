import { quadtree } from "d3";
import { Goods } from "@/model/economy/goods-generator";
import { Routes } from "@/model/economy/routes-generator";
import { Pack } from "@/model/graph/pack-generator";
import { getMixedColor, getRandomColor, requireColor } from "@/utils/color-utils";
import { FlatQueue } from "@/utils/flat-queue";
import { isWater } from "@/utils/height-utils";
import { abbreviate, getAdjective, trimVowels } from "@/utils/language-utils";
import { log } from "@/utils/logger";
import { each, gauss, ra, rand, rw } from "@/utils/probability-utils";
import { requireCode, requireName, requireOneOf, requireOrigins } from "@/utils/validation-utils";
import { Names } from "./names/names-generator";
import { Toponyms } from "./names/toponyms-generator";
import { Population } from "./population-generator";

export interface Religion extends NamedReligion {
  i: number;
  code?: string;
  origins?: number[] | null;
  lock?: boolean;
  removed?: boolean;
  cells?: number;
  area?: number;
  rural?: number;
  urban?: number;
  note?: string;
  tags?: string[];
}

const RELIGION_TYPES = ["Folk", "Organized", "Cult", "Heresy"] as const;
const RELIGION_EXPANSIONS = ["global", "state", "culture"] as const;

interface ReligionBase {
  type: (typeof RELIGION_TYPES)[number];
  form: string;
  culture: number;
  center: number;
}

interface NamedReligion extends ReligionBase {
  name: string;
  deity: string | null;
  expansion: string;
  expansionism: number;
  color: string;
}

// name generation approach and relative chance to be selected
const approach: Record<string, number> = {
  Number: 1,
  Being: 3,
  Adjective: 5,
  "Color + Animal": 5,
  "Adjective + Animal": 5,
  "Adjective + Being": 5,
  "Adjective + Genitive": 1,
  "Color + Being": 3,
  "Color + Genitive": 3,
  "Being + of + Genitive": 2,
  "Being + of the + Genitive": 1,
  "Animal + of + Genitive": 1,
  "Adjective + Being + of + Genitive": 2,
  "Adjective + Animal + of + Genitive": 2
};

// turn weighted array into simple array
const approaches: string[] = [];
for (const a in approach) {
  for (let j = 0; j < approach[a]; j++) {
    approaches.push(a);
  }
}

const base = {
  number: ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"],
  being: [
    "Ancestor",
    "Ancient",
    "Avatar",
    "Brother",
    "Champion",
    "Chief",
    "Council",
    "Creator",
    "Deity",
    "Divine One",
    "Elder",
    "Enlightened Being",
    "Father",
    "Forebear",
    "Forefather",
    "Giver",
    "God",
    "Goddess",
    "Guardian",
    "Guide",
    "Hierarch",
    "Lady",
    "Lord",
    "Maker",
    "Master",
    "Mother",
    "Numen",
    "Oracle",
    "Overlord",
    "Protector",
    "Reaper",
    "Ruler",
    "Sage",
    "Seer",
    "Sister",
    "Spirit",
    "Supreme Being",
    "Transcendent",
    "Virgin"
  ],
  animal: [
    "Antelope",
    "Ape",
    "Badger",
    "Basilisk",
    "Bear",
    "Beaver",
    "Bison",
    "Boar",
    "Buffalo",
    "Camel",
    "Cat",
    "Centaur",
    "Cerberus",
    "Chimera",
    "Cobra",
    "Cockatrice",
    "Crane",
    "Crocodile",
    "Crow",
    "Cyclope",
    "Deer",
    "Dog",
    "Direwolf",
    "Drake",
    "Dragon",
    "Eagle",
    "Elephant",
    "Elk",
    "Falcon",
    "Fox",
    "Goat",
    "Goose",
    "Gorgon",
    "Gryphon",
    "Hare",
    "Hawk",
    "Heron",
    "Hippogriff",
    "Horse",
    "Hound",
    "Hyena",
    "Ibis",
    "Jackal",
    "Jaguar",
    "Kitsune",
    "Kraken",
    "Lark",
    "Leopard",
    "Lion",
    "Manticore",
    "Mantis",
    "Marten",
    "Minotaur",
    "Moose",
    "Mule",
    "Narwhal",
    "Owl",
    "Ox",
    "Panther",
    "Pegasus",
    "Phoenix",
    "Python",
    "Rat",
    "Raven",
    "Roc",
    "Rook",
    "Scorpion",
    "Serpent",
    "Shark",
    "Sheep",
    "Snake",
    "Sphinx",
    "Spider",
    "Swan",
    "Tiger",
    "Turtle",
    "Unicorn",
    "Viper",
    "Vulture",
    "Walrus",
    "Wolf",
    "Wolverine",
    "Worm",
    "Wyvern",
    "Yeti"
  ],
  adjective: [
    "Aggressive",
    "Almighty",
    "Ancient",
    "Beautiful",
    "Benevolent",
    "Big",
    "Blind",
    "Blond",
    "Bloody",
    "Brave",
    "Broken",
    "Brutal",
    "Burning",
    "Calm",
    "Celestial",
    "Cheerful",
    "Crazy",
    "Cruel",
    "Dead",
    "Deadly",
    "Devastating",
    "Distant",
    "Disturbing",
    "Divine",
    "Dying",
    "Eternal",
    "Ethernal",
    "Empyreal",
    "Enigmatic",
    "Enlightened",
    "Evil",
    "Explicit",
    "Fair",
    "Far",
    "Fat",
    "Fatal",
    "Favorable",
    "Flying",
    "Friendly",
    "Frozen",
    "Giant",
    "Good",
    "Grateful",
    "Great",
    "Happy",
    "High",
    "Holy",
    "Honest",
    "Huge",
    "Hungry",
    "Illustrious",
    "Immutable",
    "Ineffable",
    "Infallible",
    "Inherent",
    "Last",
    "Latter",
    "Lost",
    "Loud",
    "Lucky",
    "Mad",
    "Magical",
    "Main",
    "Major",
    "Marine",
    "Mythical",
    "Mystical",
    "Naval",
    "New",
    "Noble",
    "Old",
    "Otherworldly",
    "Patient",
    "Peaceful",
    "Pregnant",
    "Prime",
    "Proud",
    "Pure",
    "Radiant",
    "Resplendent",
    "Sacred",
    "Sacrosanct",
    "Sad",
    "Scary",
    "Secret",
    "Selected",
    "Serene",
    "Severe",
    "Silent",
    "Sleeping",
    "Slumbering",
    "Sovereign",
    "Strong",
    "Sunny",
    "Superior",
    "Supernatural",
    "Sustainable",
    "Transcendent",
    "Transcendental",
    "Troubled",
    "Unearthly",
    "Unfathomable",
    "Unhappy",
    "Unknown",
    "Unseen",
    "Waking",
    "Wild",
    "Wise",
    "Worried",
    "Young"
  ],
  genitive: [
    "Cold",
    "Day",
    "Death",
    "Doom",
    "Fate",
    "Fire",
    "Fog",
    "Frost",
    "Gates",
    "Heaven",
    "Home",
    "Ice",
    "Justice",
    "Life",
    "Light",
    "Lightning",
    "Love",
    "Nature",
    "Night",
    "Pain",
    "Snow",
    "Springs",
    "Summer",
    "Thunder",
    "Time",
    "Victory",
    "War",
    "Winter"
  ],
  theGenitive: [
    "Abyss",
    "Blood",
    "Dawn",
    "Earth",
    "East",
    "Eclipse",
    "Fall",
    "Harvest",
    "Moon",
    "North",
    "Peak",
    "Rainbow",
    "Sea",
    "Sky",
    "South",
    "Stars",
    "Storm",
    "Sun",
    "Tree",
    "Underworld",
    "West",
    "Wild",
    "Word",
    "World"
  ],
  color: [
    "Amber",
    "Black",
    "Blue",
    "Bright",
    "Bronze",
    "Brown",
    "Coral",
    "Crimson",
    "Dark",
    "Emerald",
    "Golden",
    "Green",
    "Grey",
    "Indigo",
    "Lavender",
    "Light",
    "Magenta",
    "Maroon",
    "Orange",
    "Pink",
    "Plum",
    "Purple",
    "Red",
    "Ruby",
    "Sapphire",
    "Teal",
    "Turquoise",
    "White",
    "Yellow"
  ]
};

const forms: Record<string, Record<string, number>> = {
  Folk: {
    Shamanism: 4,
    Animism: 4,
    Polytheism: 4,
    "Ancestor Worship": 2,
    "Nature Worship": 1,
    Totemism: 1
  },
  Organized: {
    Polytheism: 7,
    Monotheism: 7,
    Dualism: 3,
    Syncretism: 2,
    Pantheism: 2,
    "Non-theism": 2,
    Philosophical: 1,
    Ethical: 1,
    Deism: 1,
    Henotheism: 1
  },
  Cult: {
    Cult: 5,
    "Dark Cult": 5,
    Sect: 1
  },
  Heresy: {
    Heresy: 1
  }
};

const namingMethods: Record<string, Record<string, number>> = {
  Shamanism: {
    "Culture + type": 1
  },
  Animism: {
    "Culture + type": 1
  },
  Polytheism: {
    "Random + type": 4,
    "Random + ism": 1,
    "Place + ism": 1,
    "Culture + ism": 2,
    "Place + ian + type": 6,
    "Culture + type": 4,
    "Type + of the + meaning": 2
  },
  "Ancestor Worship": {
    "Culture + type": 1
  },
  "Nature Worship": {
    "Culture + type": 1
  },
  Totemism: {
    "Culture + type": 1
  },
  Monotheism: {
    "Random + type": 2,
    "Random + ism": 1,
    "Supreme + ism": 6,
    "Faith of + Supreme": 6,
    "Place + ism": 1,
    "Culture + ism": 1,
    "Place + ian + type": 4,
    "Culture + type": 3
  },
  Dualism: {
    "Random + type": 3,
    "Random + ism": 1,
    "Place + ism": 1,
    "Culture + ism": 2,
    "Place + ian + type": 5,
    "Culture + type": 4,
    "Type + of the + meaning": 3
  },
  Syncretism: {
    "Random + type": 3,
    "Random + ism": 2,
    "Place + ism": 1,
    "Culture + ism": 2,
    "Place + ian + type": 5,
    "Culture + type": 4,
    "Type + of the + meaning": 2
  },
  Pantheism: {
    "Random + type": 3,
    "Random + ism": 1,
    "Place + ism": 1,
    "Culture + ism": 2,
    "Place + ian + type": 5,
    "Culture + type": 4,
    "Type + of the + meaning": 2
  },
  "Non-theism": {
    "Random + type": 3,
    "Random + ism": 2,
    "Place + ism": 1,
    "Culture + ism": 3,
    "Place + ian + type": 4,
    "Culture + type": 5
  },
  Philosophical: {
    "Random + type": 3,
    "Random + ism": 2,
    "Place + ism": 1,
    "Culture + ism": 3,
    "Place + ian + type": 4,
    "Culture + type": 5
  },
  Ethical: {
    "Random + type": 3,
    "Random + ism": 2,
    "Place + ism": 1,
    "Culture + ism": 3,
    "Place + ian + type": 4,
    "Culture + type": 5
  },
  Deism: {
    "Random + type": 2,
    "Random + ism": 1,
    "Supreme + ism": 3,
    "Faith of + Supreme": 3,
    "Place + ism": 1,
    "Culture + ism": 2,
    "Place + ian + type": 5,
    "Culture + type": 4
  },
  Henotheism: {
    "Random + type": 2,
    "Random + ism": 1,
    "Supreme + ism": 2,
    "Faith of + Supreme": 2,
    "Place + ism": 1,
    "Culture + ism": 2,
    "Place + ian + type": 6,
    "Culture + type": 4,
    "Type + of the + meaning": 2
  },

  Cult: {
    "Burg + ian + type": 2,
    "Random + ian + type": 1,
    "Type + of the + meaning": 2
  },
  "Dark Cult": {
    "Burg + ian + type": 2,
    "Random + ian + type": 1,
    "Type + of the + meaning": 3
  },
  Sect: {
    "Burg + ian + type": 2,
    "Random + ian + type": 1,
    "Type + of the + meaning": 2
  },
  Heresy: {
    "Burg + ian + type": 3,
    "Random + ism": 3,
    "Random + ian + type": 2,
    "Type + of the + meaning": 1
  }
};

const types: Record<string, Record<string, number>> = {
  Shamanism: { Beliefs: 3, Shamanism: 1, Druidism: 1, Spirits: 1 },
  Animism: { Spirits: 3, Beliefs: 1 },
  Polytheism: { Pantheon: 3, Deities: 2, Gods: 1 },
  "Ancestor Worship": { Beliefs: 1, Forefathers: 2, Ancestors: 2 },
  "Nature Worship": { Beliefs: 3, Druids: 1, Spirits: 1 },
  Totemism: { Beliefs: 2, Totems: 2, Idols: 1 },

  Monotheism: { Religion: 2, Church: 3, Faith: 1, Creed: 1, Commandments: 1 },
  Dualism: { Religion: 3, Faith: 1 },
  Syncretism: { Faith: 2, Religion: 2, Beliefs: 1 },
  Pantheism: { Religion: 1, Faith: 1 },
  "Non-theism": { Beliefs: 3, Spirits: 1 },
  Philosophical: { Philosophy: 3, Doctrine: 2, School: 1, Way: 1 },
  Ethical: { Ethics: 2, Doctrine: 2, Path: 2, Way: 2, Precepts: 1 },
  Deism: { Faith: 2, Religion: 1, Church: 1, Creed: 1 },
  Henotheism: { Faith: 2, Religion: 1, Gods: 1, Pantheon: 1 },

  Cult: { Cult: 4, Sect: 2, Arcanum: 1, Order: 1, Worship: 1, Mysticism: 1 },
  "Dark Cult": {
    Cult: 2,
    Blasphemy: 1,
    Circle: 1,
    Coven: 1,
    Idols: 1,
    Occultism: 1
  },
  Sect: { Sect: 4, Society: 1, Brotherhood: 1, Circle: 1, Way: 1 },

  Heresy: {
    Heresy: 3,
    Sect: 2,
    Apostates: 1,
    Brotherhood: 1,
    Circle: 1,
    Dissent: 1,
    Dissenters: 1,
    Iconoclasm: 1,
    Schism: 1,
    Society: 1
  }
};

const expansionismMap: Record<string, () => number> = {
  Folk: () => 0,
  Organized: () => gauss(5, 3, 0.1, 10, 1),
  Cult: () => gauss(0.5, 0.5, 0.1, 5, 1),
  Heresy: () => gauss(1, 0.5, 0.1, 5, 1)
};

/** The culture and the living cultures of its ancestry: they share one folk religion */
function getKinCultures(cultureId: number): Set<number> {
  const ancestry = pack.cultures[cultureId]?.ancestry?.trim();
  if (!ancestry) return new Set([cultureId]);
  return new Set(pack.cultures.filter(c => c.i && !c.removed && c.ancestry?.trim() === ancestry).map(c => c.i));
}

class ReligionsModule {
  regenerate(): void {
    const kept = pack.religions?.filter(religion => religion.i && religion.lock && !religion.removed) ?? [];
    this.generate();
    Goods.remapEntityMultipliers(
      "religion",
      new Map([[0, 0], ...kept.map((religion): [number, number] => [religion.i, religion.i])])
    ); // they keep their ids
  }

  generate() {
    const lockedReligions = pack.religions?.filter(r => r.i && r.lock && !r.removed) || [];

    const folkReligions = this.generateFolkReligions();
    const organizedReligions = this.generateOrganizedReligions(options.generation.religions.limit, lockedReligions);

    const namedReligions = this.specifyReligions([...folkReligions, ...organizedReligions]);
    const indexedReligions = this.combineReligions(namedReligions, lockedReligions);
    const religionIds = this.expandReligions(indexedReligions);
    const baseReligions = this.defineOrigins(religionIds, indexedReligions);
    const heresies = this.generateHeresies(baseReligions, religionIds);
    const religions = [...baseReligions, ...heresies];
    for (const r of religions) {
      if (r) r.tags = r.tags ?? [];
    }
    this.expandHeresies(religions, religionIds, heresies);

    pack.religions = religions;
    pack.cells.religion = religionIds;

    this.checkCenters();
  }

  private generateFolkReligions(): ReligionBase[] {
    const activeCultures = pack.cultures.filter(c => c.i && !c.removed);
    const folkReligions: ReligionBase[] = [];
    const ancestryGroups = new Map<string, typeof activeCultures>();

    for (const culture of activeCultures) {
      const ancestry = culture.ancestry?.trim();
      if (ancestry) {
        const group = ancestryGroups.get(ancestry);
        if (group) group.push(culture);
        else ancestryGroups.set(ancestry, [culture]);
      } else {
        folkReligions.push({
          type: "Folk" as const,
          form: rw(forms.Folk),
          culture: culture.i,
          center: culture.center!
        });
      }
    }

    for (const group of ancestryGroups.values()) {
      const primary = group[0];
      folkReligions.push({
        type: "Folk" as const,
        form: rw(forms.Folk),
        culture: primary.i,
        center: primary.center!
      });
    }

    return folkReligions;
  }

  private generateOrganizedReligions(desiredReligionNumber: number, lockedReligions: Religion[]): ReligionBase[] {
    const cells = pack.cells;
    const lockedReligionCount = lockedReligions.filter(({ type }) => type === "Organized" || type === "Cult").length;
    const requiredReligionsNumber = desiredReligionNumber - lockedReligionCount;
    if (requiredReligionsNumber < 1) return [];

    const candidateCells = getCandidateCells();
    const religionCores = placeReligions();

    const cultsCount = Math.floor((rand(1, 4) / 10) * religionCores.length); // 10-40%
    const organizedCount = religionCores.length - cultsCount;

    const getType = (index: number): "Organized" | "Cult" => {
      if (index < organizedCount) return "Organized";
      return "Cult";
    };

    return religionCores.map((cellId, index) => {
      const type = getType(index);
      const form = rw(forms[type]);
      const cultureId = cells.culture[cellId];

      return { type, form, culture: cultureId, center: cellId };
    });

    function placeReligions(): number[] {
      const religionCells: number[] = [];
      const religionsTree = quadtree<[number, number]>();

      // pre-populate with locked centers
      for (const { center } of lockedReligions) {
        religionsTree.add(cells.p[center]);
      }

      // min distance between religion inceptions
      const spacing = (options.map.graph.width + options.map.graph.height) / 2 / desiredReligionNumber;

      for (const cellId of candidateCells) {
        const [x, y] = cells.p[cellId];

        if (religionsTree.find(x, y, spacing) === undefined) {
          religionCells.push(cellId);
          religionsTree.add([x, y]);

          if (religionCells.length === requiredReligionsNumber) return religionCells;
        }
      }

      log.warn(`Placed only ${religionCells.length} of ${requiredReligionsNumber} religions`);
      return religionCells;
    }

    function getCandidateCells(): number[] {
      const validBurgs = pack.burgs.filter(b => b.i && !b.removed);

      if (validBurgs.length >= requiredReligionsNumber)
        return validBurgs.sort((a, b) => b.population! - a.population!).map(burg => burg.cell);
      return cells.i.filter(i => cells.s[i] > 2).sort((a, b) => cells.s[b] - cells.s[a]);
    }
  }

  private specifyReligions(newReligions: ReligionBase[]): NamedReligion[] {
    const { cells, cultures } = pack;

    const rawReligions = newReligions.map(({ type, form, culture: cultureId, center }) => {
      const supreme = this.getDeityName(cultureId);
      const deity: string | null = form === "Non-theism" || form === "Animism" ? null : (supreme ?? null);

      const stateId = cells.state[center];

      let [name, expansion] = this.generateReligionName(type, form, supreme!, center);
      if (expansion === "state" && !stateId) expansion = "global";

      const expansionism = expansionismMap[type]();
      const color = getReligionColor(cultures[cultureId], type);

      return {
        name,
        type,
        form,
        culture: cultureId,
        center,
        deity,
        expansion,
        expansionism,
        color
      };
    });

    return rawReligions;

    function getReligionColor(culture: (typeof pack.cultures)[number], type: string): string {
      if (!culture.i) return getRandomColor();

      if (type === "Folk") return culture.color!;
      if (type === "Heresy") return getMixedColor(culture.color!, 0.35, 0.2);
      if (type === "Cult") return getMixedColor(culture.color!, 0.5, 0);
      return getMixedColor(culture.color!, 0.25, 0.4);
    }
  }

  // indexes, conditionally renames, and abbreviates religions
  private combineReligions(namedReligions: NamedReligion[], lockedReligions: Religion[]): Religion[] {
    const indexedReligions: Religion[] = [{ name: "No religion", i: 0 } as Religion];

    const { lockedReligionQueue, reservedOriginIds, highestReservedIndex, codes, numberLockedFolk } =
      parseLockedReligions();
    const maxIndex = Math.max(
      highestReservedIndex + 1,
      namedReligions.length + lockedReligions.length + reservedOriginIds.size + 1 - numberLockedFolk
    );

    for (let index = 1, progress = 0; index < maxIndex; index = indexedReligions.length) {
      // place locked religion back at its old index
      if (index === lockedReligionQueue[0]?.i) {
        const nextReligion = lockedReligionQueue.shift()!;
        indexedReligions.push(nextReligion);
        continue;
      }

      // keep origin IDs referenced by locked religions from being rebound to a new religion
      if (reservedOriginIds.has(index)) {
        indexedReligions.push({
          i: index,
          type: "Folk",
          culture: 0,
          name: "Removed religion",
          removed: true
        } as Religion);
        continue;
      }

      // slot the new religions
      if (progress < namedReligions.length) {
        const nextReligion = namedReligions[progress];
        progress++;

        if (
          nextReligion.type === "Folk" &&
          lockedReligions.some(({ type, culture }) => {
            if (type !== "Folk") return false;
            if (culture === nextReligion.culture) return true;
            const nextAncestry = pack.cultures[nextReligion.culture]?.ancestry?.trim();
            const lockedAncestry = pack.cultures[culture]?.ancestry?.trim();
            return Boolean(nextAncestry && lockedAncestry && nextAncestry === lockedAncestry);
          })
        )
          continue; // when there is a locked Folk religion for this culture discard duplicate

        const newName = renameOld(nextReligion);
        const code = abbreviate(newName, codes);
        codes.push(code);
        indexedReligions.push({
          ...nextReligion,
          i: index,
          name: newName,
          code
        });
        continue;
      }

      indexedReligions.push({
        i: index,
        type: "Folk",
        culture: 0,
        name: "Removed religion",
        removed: true
      } as Religion);
    }
    return indexedReligions;

    function parseLockedReligions() {
      // copy and sort the locked religions list
      const lockedReligionQueue = lockedReligions.map(religion => ({ ...religion })).sort((a, b) => a.i - b.i);

      const lockedReligionIds = new Set(lockedReligions.map(religion => religion.i));
      const reservedOriginIds = new Set(
        lockedReligions
          .flatMap(religion => religion.origins ?? [])
          .filter(originId => originId > 0 && !lockedReligionIds.has(originId))
      );
      const highestReservedIndex = Math.max(...lockedReligionIds, ...reservedOriginIds, 0);
      const codes = lockedReligions.length > 0 ? lockedReligions.map(r => r.code!) : [];
      const numberLockedFolk = lockedReligions.filter(({ type }) => type === "Folk").length;

      return {
        lockedReligionQueue,
        reservedOriginIds,
        highestReservedIndex,
        codes,
        numberLockedFolk
      };
    }

    // prepend 'Old' to names of folk religions which have organized competitors
    function renameOld({ name, type, culture: cultureId }: NamedReligion): string {
      if (type !== "Folk") return name;

      const matchingCultures = getKinCultures(cultureId);

      const haveOrganized =
        namedReligions.some(
          ({ type, culture, expansion }) =>
            matchingCultures.has(culture) && type === "Organized" && expansion === "culture"
        ) ||
        lockedReligions.some(
          ({ type, culture, expansion }) =>
            matchingCultures.has(culture) && type === "Organized" && expansion === "culture"
        );
      if (haveOrganized && name.slice(0, 3) !== "Old") return `Old ${name}`;
      return name;
    }
  }

  // finally generate and stores origins trees
  private defineOrigins(religionIds: Uint16Array, indexedReligions: Religion[]): Religion[] {
    const religionOriginsParamsMap: Record<string, { clusterSize: number; maxReligions: number }> = {
      Organized: { clusterSize: 100, maxReligions: 2 },
      Cult: { clusterSize: 50, maxReligions: 3 }
    };

    const religions = [...indexedReligions];

    for (const religion of indexedReligions) {
      const { i, type, culture: cultureId, expansion, center } = religion;
      if (i === 0) {
        religions[i] = { ...religion, origins: null }; // no religion
        continue;
      }
      if (religion.lock || type === "Heresy") continue;
      if (type === "Folk") {
        religions[i] = { ...religion, origins: [0] }; // folk religions originate from its parent culture only
        continue;
      }

      const kin = getKinCultures(cultureId);
      const folkReligion = religions.find(({ culture, type }) => type === "Folk" && kin.has(culture));
      const isFolkBased = folkReligion && cultureId && expansion === "culture" && each(2)(center);
      if (isFolkBased) {
        religions[i] = { ...religion, origins: [folkReligion.i] };
        continue;
      }

      const { clusterSize, maxReligions } = religionOriginsParamsMap[type];
      const fallbackOrigin = folkReligion?.i || 0;
      const origins = this.getReligionsInRadius(
        pack.cells.c,
        center,
        religionIds,
        i,
        clusterSize,
        maxReligions,
        fallbackOrigin,
        religions
      );
      religions[i] = { ...religion, origins };
    }

    return religions;
  }

  private generateHeresies(religions: Religion[], religionIds: Uint16Array): Religion[] {
    const organizedReligions = religions.filter(
      religion =>
        religion.type === "Organized" && !religion.lock && !religion.removed && (religion.expansionism ?? 0) >= 3
    );
    if (!organizedReligions.length) return [];

    const organizedIds = new Set(organizedReligions.map(religion => religion.i));
    const boundaryCells = new Map<number, number[]>();
    for (const cellId of pack.cells.i) {
      const religionId = religionIds[cellId];
      if (!organizedIds.has(religionId)) continue;
      if (!pack.cells.c[cellId].some(neighborId => religionIds[neighborId] !== religionId)) continue;

      const cells = boundaryCells.get(religionId) ?? [];
      cells.push(cellId);
      boundaryCells.set(religionId, cells);
    }

    const occupiedCenters = new Set(religions.filter(religion => !religion.removed).map(religion => religion.center));
    const codes = religions.map(religion => religion.code!);
    const heresies: Religion[] = [];

    for (const parent of organizedReligions) {
      const candidates = (boundaryCells.get(parent.i) ?? []).filter(cellId => !occupiedCenters.has(cellId));
      const count = gauss(0, 1, 0, 3);

      for (let index = 0; index < count && candidates.length; index++) {
        const candidateIndex = rand(0, candidates.length - 1);
        const center = candidates.splice(candidateIndex, 1)[0];
        const heresy = this.createHeresy(parent, center, religions.length + heresies.length, codes);
        occupiedCenters.add(center);
        codes.push(heresy.code!);
        heresies.push(heresy);
      }
    }

    return heresies;
  }

  private createHeresy(parent: Religion, center: number, i: number, codes: string[]): Religion {
    const [name, expansion] = this.generateReligionName("Heresy", "Heresy", parent.deity ?? "", center);

    return {
      i,
      name,
      color: getMixedColor(parent.color, 0.4, 0.2),
      culture: pack.cells.culture[center],
      type: "Heresy",
      form: parent.form,
      deity: parent.deity,
      expansion,
      expansionism: expansionismMap.Heresy(),
      center,
      cells: 0,
      area: 0,
      rural: 0,
      urban: 0,
      origins: [parent.i],
      code: abbreviate(name, codes),
      tags: []
    };
  }

  private getReligionsInRadius(
    neighbors: number[][],
    center: number,
    religionIds: Uint16Array,
    religionId: number,
    clusterSize: number,
    maxReligions: number,
    fallbackOrigin: number,
    religions: Religion[]
  ): number[] {
    const foundReligions = new Set<number>();
    const queue = [center];
    const checked: Record<number, boolean> = {};

    for (let size = 0; queue.length && size < clusterSize; size++) {
      const cellId = queue.shift()!;
      checked[cellId] = true;

      for (const neibId of neighbors[cellId]) {
        if (checked[neibId]) continue;
        checked[neibId] = true;

        const neibReligion = religionIds[neibId];
        if (
          neibReligion &&
          neibReligion < religionId &&
          !this.wouldCreateOriginCycle(religionId, neibReligion, religions)
        )
          foundReligions.add(neibReligion);
        if (foundReligions.size >= maxReligions) return [...foundReligions];
        queue.push(neibId);
      }
    }

    if (foundReligions.size) return [...foundReligions];
    return this.wouldCreateOriginCycle(religionId, fallbackOrigin, religions) ? [0] : [fallbackOrigin];
  }

  private wouldCreateOriginCycle(religionId: number, originId: number, religions: Religion[]): boolean {
    const queue = [originId];
    const checked = new Set<number>();

    while (queue.length) {
      const currentId = queue.shift()!;
      if (currentId === religionId) return true;
      if (!currentId || checked.has(currentId)) continue;

      checked.add(currentId);
      queue.push(...(religions[currentId]?.origins ?? []).filter((origin): origin is number => origin !== null));
    }

    return false;
  }

  /** cost grows with the cells a path crosses: the reach is the same share of the map at any cells density */
  private getMaxExpansionCost(): number {
    const density = Math.sqrt(10000 / options.map.graph.points);
    return (pack.cells.i.length / 20) * density * options.generation.cultures.growthRate;
  }

  // growth algorithm to assign cells to religions
  private expandReligions(religions: Religion[]): Uint16Array {
    const { cells } = pack;
    const religionIds = this.spreadFolkReligions(religions);

    const queue = new FlatQueue<{ e: number; p: number; r: number; s: number }>();
    const cost: number[] = [];

    // limit cost for organized religions growth
    const maxExpansionCost = this.getMaxExpansionCost();

    religions
      .filter(r => r.i && !r.lock && r.type !== "Folk" && r.type !== "Heresy" && !r.removed)
      .forEach(r => {
        religionIds[r.center] = r.i;
        queue.push({ e: r.center, p: 0, r: r.i, s: cells.state[r.center] }, 0);
        cost[r.center] = 1;
      });

    const religionsMap = new Map(religions.map(r => [r.i, r]));

    while (queue.length) {
      const { e: cellId, p, r, s: state } = queue.pop();
      const religion = religionsMap.get(r)!;
      const { culture, expansion, expansionism } = religion;

      cells.c[cellId].forEach(nextCell => {
        if (expansion === "culture" && culture !== cells.culture[nextCell]) return;
        if (expansion === "state" && state !== cells.state[nextCell]) return;
        if (religionsMap.get(religionIds[nextCell])?.lock) return;

        const cultureCost = culture !== cells.culture[nextCell] ? 10 : 0;
        const stateCost = state !== cells.state[nextCell] ? 10 : 0;
        const passageCost = this.getPassageCost(cellId, nextCell);

        const cellCost = cultureCost + stateCost + passageCost;
        const totalCost = p + 10 + cellCost / Math.max(expansionism, 0.1); // 0 may be set in the editor
        if (totalCost > maxExpansionCost) return;

        if (!cost[nextCell] || totalCost < cost[nextCell]) {
          if (cells.culture[nextCell]) religionIds[nextCell] = r; // assign religion to cell
          cost[nextCell] = totalCost;

          queue.push({ e: nextCell, p: totalCost, r, s: state }, totalCost);
        }
      });
    }

    return religionIds;
  }

  private expandHeresies(religions: Religion[], religionIds: Uint16Array, heresies: Religion[]): void {
    if (!heresies.length) return;

    const { cells } = pack;
    const queue = new FlatQueue<{ e: number; p: number; r: number; b: number }>();
    const cost: number[] = [];
    const maxExpansionCost = this.getMaxExpansionCost();
    const religionsMap = new Map(religions.map(religion => [religion.i, religion]));

    for (const heresy of heresies) {
      const baseReligionId = heresy.origins?.[0];
      if (!baseReligionId || religionsMap.get(baseReligionId)?.type !== "Organized") continue;
      if (religionsMap.get(religionIds[heresy.center])?.lock) continue;

      religionIds[heresy.center] = heresy.i;
      queue.push({ e: heresy.center, p: 0, r: heresy.i, b: baseReligionId }, 0);
      cost[heresy.center] = 1;
    }

    while (queue.length) {
      const { e: cellId, p, r, b: baseReligionId } = queue.pop();
      const religion = religionsMap.get(r)!;

      for (const nextCell of cells.c[cellId]) {
        if (religionsMap.get(religionIds[nextCell])?.lock) continue;

        const religionCost = religionIds[nextCell] === baseReligionId ? 0 : 2000;
        const passageCost = this.getPassageCost(cellId, nextCell);
        const totalCost = p + 10 + (religionCost + passageCost) / Math.max(religion.expansionism, 0.1);
        if (totalCost > maxExpansionCost) continue;

        if (!cost[nextCell] || totalCost < cost[nextCell]) {
          if (cells.culture[nextCell]) religionIds[nextCell] = r;
          cost[nextCell] = totalCost;
          queue.push({ e: nextCell, p: totalCost, r, b: baseReligionId }, totalCost);
        }
      }
    }
  }

  private normalizeHeresiesForExpansion(religions: Religion[], religionIds: Uint16Array): Religion[] {
    const religionsMap = new Map(religions.map(religion => [religion.i, religion]));
    const organizedReligions = religions.filter(
      religion => religion.type === "Organized" && !religion.lock && !religion.removed
    );

    return religions
      .filter(religion => religion.type === "Heresy" && !religion.lock && !religion.removed)
      .flatMap(heresy => {
        const centerParent = religionsMap.get(religionIds[heresy.center]);
        const originParents = (heresy.origins ?? []).map(originId => religionsMap.get(originId));
        const candidates = [...originParents, centerParent, ...organizedReligions];
        const checked = new Set<number>();
        const parent = candidates.find(candidate => {
          if (!candidate || checked.has(candidate.i)) return false;
          checked.add(candidate.i);
          return (
            candidate.type === "Organized" &&
            !candidate.lock &&
            !candidate.removed &&
            !this.wouldCreateOriginCycle(heresy.i, candidate.i, religions)
          );
        });

        if (!parent) {
          heresy.removed = true;
          heresy.origins = [0];
          heresy.cells = 0;
          heresy.area = 0;
          heresy.rural = 0;
          heresy.urban = 0;

          for (const religion of religions) {
            if (religion.lock || !religion.origins?.includes(heresy.i)) continue;
            const origins = religion.origins.filter(originId => originId !== heresy.i);
            religion.origins = origins.length ? origins : [0];
          }

          return [];
        }

        heresy.origins = [parent.i];
        heresy.form = parent.form;
        heresy.deity = parent.deity;
        return [heresy];
      });
  }

  private getPassageCost(cellId: number, nextCellId: number): number {
    const route = Routes.getRoute(cellId, nextCellId);
    if (isWater(cellId, pack)) return route ? 50 : 500;

    const biomePassageCost = options.map.biomes.list[pack.cells.biome[nextCellId]].cost;
    if (!route) return biomePassageCost;
    return route.group === "roads" ? 1 : biomePassageCost / 3;
  }

  // folk religions initially get all cells of their culture, and locked religions are retained
  private spreadFolkReligions(religions: Religion[]): Uint16Array {
    const cells = pack.cells;
    const hasPrior = cells.religion && true;
    const religionIds = new Uint16Array(cells.i.length);

    const folkReligions = religions.filter(religion => religion.type === "Folk" && !religion.removed);
    const cultureToReligionMap = new Map<number, number>();

    for (const religion of folkReligions) {
      cultureToReligionMap.set(religion.culture, religion.i);
    }
    for (const religion of folkReligions) {
      const ancestry = pack.cultures[religion.culture]?.ancestry?.trim();
      if (!ancestry) continue;
      for (const culture of pack.cultures) {
        if (culture.i && !culture.removed && culture.ancestry?.trim() === ancestry) {
          if (!cultureToReligionMap.has(culture.i)) {
            cultureToReligionMap.set(culture.i, religion.i);
          }
        }
      }
    }

    for (const cellId of cells.i) {
      const oldId = (hasPrior && cells.religion[cellId]) || 0;
      if (oldId && religions[oldId]?.lock && !religions[oldId]?.removed) {
        religionIds[cellId] = oldId;
        continue;
      }
      const cultureId = cells.culture[cellId];
      religionIds[cellId] = cultureToReligionMap.get(cultureId) || 0;
    }

    return religionIds;
  }

  private checkCenters() {
    const cells = pack.cells;
    pack.religions.forEach(r => {
      if (!r.i) return;
      // move religion center if it's not within religion area after expansion
      if (cells.religion[r.center] === r.i) return; // in area
      const firstCell = cells.i.find(i => cells.religion[i] === r.i);
      const cultureHome = pack.cultures[r.culture]?.center;
      if (firstCell !== undefined)
        r.center = firstCell; // move center, otherwise it's an extinct religion
      else if (r.type === "Folk" && cultureHome) r.center = cultureHome; // reset extinct culture centers
    });
  }

  /** Redraw religion borders from their centers, expansion and expansionism */
  recalculate() {
    const newReligionIds = this.expandReligions(pack.religions);
    const heresies = this.normalizeHeresiesForExpansion(pack.religions, newReligionIds);
    this.expandHeresies(pack.religions, newReligionIds, heresies);
    pack.cells.religion = newReligionIds;

    this.checkCenters();
  }

  /** Rename a religion; its code is recomputed */
  rename(religionId: number, name: string): void {
    const religion = pack.religions[religionId];
    if (!religion || religion.removed) throw new Error(`Religion ${religionId} does not exist`);
    religion.name = requireName(name);
    religion.code = abbreviate(
      religion.name,
      pack.religions.flatMap(other => (other !== religion && other.code ? [other.code] : []))
    );
  }

  /** Set a religion's color */
  recolor(religionId: number, color: string): void {
    this.living(religionId).color = requireColor(color);
  }

  /** Set the deity a religion worships; empty clears it */
  setDeity(religionId: number, deity: string): void {
    this.living(religionId).deity = String(deity ?? "").trim() || null;
  }

  /** Set a religion's type: Folk, Organized, Cult or Heresy */
  setType(religionId: number, type: string): void {
    this.living(religionId).type = requireOneOf(type, RELIGION_TYPES, "The type");
  }

  /** Set a religion's form, a free label such as Polytheism or Dualism */
  setForm(religionId: number, form: string): void {
    this.living(religionId).form = requireName(form);
  }

  /** Set how far a religion may expand: global, state or culture */
  setExpansion(religionId: number, expansion: string): void {
    this.living(religionId).expansion = requireOneOf(expansion, RELIGION_EXPANSIONS, "The expansion");
  }

  /** Set how strongly a religion expands when religions are recalculated, from 0 to 99 */
  setExpansionism(religionId: number, expansionism: number): void {
    if (typeof expansionism !== "number" || !(expansionism >= 0 && expansionism <= 99))
      throw new Error("The expansionism must be a number from 0 to 99");
    this.living(religionId).expansionism = expansionism;
  }

  /** Remove a religion; its believers lose their faith */
  remove(religionId: number): void {
    const religion = this.living(religionId);
    if (!religionId) throw new Error("No religion cannot be removed");
    pack.cells.religion.forEach((owner, cell) => {
      if (owner === religionId) pack.cells.religion[cell] = 0;
    });
    religion.removed = true;
    for (const other of pack.religions) {
      if (!other.i || other.removed || !other.origins) continue;
      other.origins = other.origins.filter(origin => origin !== religionId);
      if (!other.origins.length) other.origins = [0];
    }
  }

  /** Set a religion's rural and urban population, in people: its cells and burgs scale to the totals */
  setPopulation(religionId: number, rural: number, urban: number): void {
    this.living(religionId);
    const { cells } = pack;
    Population.setArea(
      Population.landCells(cell => cells.religion[cell] === religionId),
      Population.burgIds(burg => cells.religion[burg.cell] === religionId),
      rural,
      urban
    );
  }

  /** Lock a religion so regeneration keeps it, or unlock it */
  setLocked(religionId: number, locked: boolean): void {
    const religion = this.living(religionId);
    if (locked) religion.lock = true;
    else delete religion.lock;
  }

  /** Set a religion's origins, as the Hierarchy tree does: the first is primary (0 = top level), the rest secondary */
  setOrigins(religionId: number, originIds: number[]): void {
    this.living(religionId).origins = requireOrigins(pack.religions, religionId, originIds);
  }

  /** Set a religion's short code, 1 to 3 characters */
  setCode(religionId: number, code: string): void {
    this.living(religionId).code = requireCode(code);
  }

  /** Move a religion's center to a land cell at a map point; it takes effect when religions are recalculated */
  moveCenter(religionId: number, x: number, y: number): void {
    const religion = this.living(religionId);
    if (!religionId) throw new Error("Lands without religion have no center");
    const cell = Pack.requireCell(x, y);
    if (pack.cells.h[cell] < 20) throw new Error("A religion center cannot be placed in the water");
    const other = pack.religions.find(item => item.i && !item.removed && item !== religion && item.center === cell);
    if (other) throw new Error(`Cell ${cell} is already the center of religion ${other.i}`);
    religion.center = cell;
  }

  /** Give land cells to a religion, or to no religion with id 0 */
  setCells(religionId: number, cellIds: number[]): void {
    this.living(religionId);
    const { cells } = pack;
    if (!Array.isArray(cellIds) || !cellIds.length) throw new Error("Name at least one cell");
    for (const cell of cellIds) {
      if (!Number.isInteger(cell) || cell < 0 || cell >= cells.i.length) throw new Error(`Cell ${cell} does not exist`);
      if (cells.h[cell] < 20) throw new Error(`Cell ${cell} is water; religions hold land only`);
    }
    for (const cell of cellIds) {
      cells.religion[cell] = religionId;
    }
  }

  private living(religionId: number): Religion {
    const religion = pack.religions[religionId];
    if (!religion || religion.removed) throw new Error(`Religion ${religionId} does not exist`);
    return religion;
  }

  /** Found a religion centered at a map point, its type and name drawn from the local culture and faith. Returns its id */
  add(x: number, y: number): number {
    const { cells, cultures, religions } = pack;
    const center = Pack.requireCell(x, y);
    if (cells.h[center] < 20) throw new Error("A religion center cannot be placed in the water");
    if (religions.some(r => r.i && !r.removed && r.center === center))
      throw new Error(`Cell ${center} is already a religion center`);
    const religionId = cells.religion[center];
    const i = religions.length;

    const cultureId = cells.culture[center];
    const kin = getKinCultures(cultureId);
    const missingFolk =
      cultureId !== 0 &&
      !religions.some(({ type, culture, removed }) => type === "Folk" && kin.has(culture) && !removed);
    const parentReligion = religions[religionId];

    const type: "Folk" | "Organized" | "Cult" | "Heresy" = missingFolk
      ? "Folk"
      : religions[religionId].type === "Organized"
        ? (rw({ Organized: 4, Cult: 1, Heresy: 2 }) as "Organized" | "Cult" | "Heresy")
        : (rw({ Organized: 5, Cult: 2 }) as "Organized" | "Cult");

    const codes = religions.map(religion => religion.code!);
    if (type === "Heresy") {
      religions.push(this.createHeresy(parentReligion, center, i, codes));
      cells.religion[center] = i;
      return i;
    }

    const color = missingFolk ? cultures[cultureId].color! : getMixedColor(parentReligion.color!, 0.3, 0);
    const form = rw(forms[type]);
    const deity: string | null =
      form === "Non-theism" || form === "Animism" ? null : (this.getDeityName(cultureId) ?? null);

    const [name, expansion] = this.generateReligionName(type, form, deity ?? "", center);

    const code = abbreviate(name, codes);
    const influences = this.getReligionsInRadius(
      cells.c,
      center,
      cells.religion as Uint16Array,
      i,
      25,
      3,
      0,
      religions
    );
    const origins = type === "Folk" ? [0] : influences;

    religions.push({
      i,
      name,
      color,
      culture: cultureId,
      type,
      form,
      deity,
      expansion,
      expansionism: expansionismMap[type](),
      center,
      cells: 0,
      area: 0,
      rural: 0,
      urban: 0,
      origins,
      code,
      tags: []
    });
    cells.religion[center] = i;
    return i;
  }

  // get supreme deity name
  getDeityName(culture: number): string | undefined {
    if (culture === undefined) {
      log.error("Please define a culture");
      return;
    }
    const meaning = this.generateMeaning();
    return `${Names.getCultureDeity(culture)}, The ${meaning}`;
  }

  private generateReligionName(variety: string, form: string, deity: string, center: number): [string, string] {
    const { cells, cultures, burgs, states } = pack;

    const random = () => Names.getCulturePerson(cells.culture[center]);
    const type = rw(types[form]);
    const supreme = deity.split(/[ ,]+/)[0];
    const cultureObj = cultures[cells.culture[center]];
    const ancestry = cultureObj?.ancestry?.trim();
    const culture = (variety === "Folk" && ancestry) || cultureObj?.name;

    const place = (adj?: boolean): string => {
      const burgId = cells.burg[center];
      const stateId = cells.state[center];

      const base = burgId ? Toponyms.nameOf(burgs[burgId]) : stateId ? states[stateId].name : random(); // most burgs have no name yet
      const name = trimVowels(base.split(/[ ,]+/)[0]).replace(/-$/, ""); // Cheshmeh-ye leaves Cheshmeh
      return adj ? getAdjective(name) : name;
    };

    const m = rw(namingMethods[form] || namingMethods[variety]);
    if (variety === "Folk" && ancestry) {
      if (m === "Culture + ism") return [`${trimVowels(ancestry)}ism`, "culture"];
      return [`${ancestry} ${type}`, "culture"];
    }
    if (m === "Random + type") return [`${random()} ${type}`, "global"];
    if (m === "Random + ism") return [`${trimVowels(random())}ism`, "global"];
    if (m === "Supreme + ism" && deity) return [`${trimVowels(supreme)}ism`, "global"];
    if (m === "Faith of + Supreme" && deity)
      return [`${ra(["Faith", "Way", "Path", "Word", "Witnesses"])} of ${supreme}`, "global"];
    if (m === "Place + ism") return [`${place()}ism`, "state"];
    if (m === "Culture + ism") return [`${trimVowels(culture!)}ism`, "culture"];
    if (m === "Place + ian + type") return [`${place(true)} ${type}`, "state"];
    if (m === "Culture + type") return [`${culture} ${type}`, "culture"];
    if (m === "Burg + ian + type") return [`${place(true)} ${type}`, "global"];
    if (m === "Random + ian + type") return [`${getAdjective(random())} ${type}`, "global"];
    if (m === "Type + of the + meaning") return [`${type} of the ${this.generateMeaning()}`, "global"];
    return [`${trimVowels(random())}ism`, "global"]; // else
  }

  private generateMeaning(): string {
    const a = ra(approaches); // select generation approach
    if (a === "Number") return ra(base.number);
    if (a === "Being") return ra(base.being);
    if (a === "Adjective") return ra(base.adjective);
    if (a === "Color + Animal") return `${ra(base.color)} ${ra(base.animal)}`;
    if (a === "Adjective + Animal") return `${ra(base.adjective)} ${ra(base.animal)}`;
    if (a === "Adjective + Being") return `${ra(base.adjective)} ${ra(base.being)}`;
    if (a === "Adjective + Genitive") return `${ra(base.adjective)} ${ra(base.genitive)}`;
    if (a === "Color + Being") return `${ra(base.color)} ${ra(base.being)}`;
    if (a === "Color + Genitive") return `${ra(base.color)} ${ra(base.genitive)}`;
    if (a === "Being + of + Genitive") return `${ra(base.being)} of ${ra(base.genitive)}`;
    if (a === "Being + of the + Genitive") return `${ra(base.being)} of the ${ra(base.theGenitive)}`;
    if (a === "Animal + of + Genitive") return `${ra(base.animal)} of ${ra(base.genitive)}`;
    if (a === "Adjective + Being + of + Genitive")
      return `${ra(base.adjective)} ${ra(base.being)} of ${ra(base.genitive)}`;
    if (a === "Adjective + Animal + of + Genitive")
      return `${ra(base.adjective)} ${ra(base.animal)} of ${ra(base.genitive)}`;

    log.error("Unknown generation approach");
    return ra(base.being);
  }
}

export const Religions = new ReligionsModule();
