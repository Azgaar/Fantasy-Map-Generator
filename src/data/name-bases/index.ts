import type { NameBaseEntry, ShippedNameBase, WrittenNameBase } from "@/types/names";
import { capitalize } from "@/utils/string-utils";

/** The shipped bases: the id is the name of the base's file */
const IDS = [
  "german",
  "english",
  "french",
  "italian",
  "castillian",
  "ruthenian",
  "nordic",
  "greek",
  "roman",
  "finnic",
  "korean",
  "chinese",
  "japanese",
  "portuguese",
  "nahuatl",
  "hungarian",
  "turkish",
  "amazigh",
  "arabic",
  "inuit",
  "basque",
  "nigerian",
  "welsh",
  "mesopotamian",
  "iranian",
  "hawaiian",
  "karnataka",
  "quechua",
  "swahili",
  "vietnamese",
  "cantonese",
  "mongolian",
  "human-generic",
  "sindarin",
  "dark-elven",
  "dwarven",
  "goblin",
  "orc",
  "giant",
  "dovahzul",
  "arachnid",
  "serpents",
  "levantine",
  "egyptian",
  "polish",
  "hindustani",
  "gaelic",
  "gaulish",
  "phoenician",
  "ethiopic",
  "thai",
  "malay",
  "georgian",
  "lithuanian",
  "maya",
  "tibetan",
  "ojibwe",
  "gothic",
  "dutch",
  "romanian",
  "serbian",
  "halfling",
  "infernal",
  "quenya",
  "valyrian",
  "dothraki",
  "celestial",
  "zulu",
  "songhai",
  "iroquoian",
  "siouan",
  "navajo",
  "maori",
  "tagalog",
  "khmer",
  "sanskrit",
  "turkic",
  "armenian",
  "gnome",
  "robotic"
];

/** A shipped base is called by its id: `dark-elven` is Dark Elven */
const entryOf = (id: string) => ({ id, name: id.split("-").map(capitalize).join(" ") });

export const NAME_BASES: NameBaseEntry[] = IDS.map(entryOf);

type BaseModule = Record<string, WrittenNameBase>;
const files = import.meta.glob<BaseModule>(["./*.ts", "!./index.ts"]);

/** A shipped base in its written form */
export async function readNameBase(id: string): Promise<ShippedNameBase> {
  const load = files[`./${id}.ts`];
  if (!load) throw new Error(`Name base ${id} is not shipped`);
  const [base] = Object.values(await load()); // a file exports its base alone
  return { ...entryOf(id), ...base };
}
