import { last } from "./array-utils";
import { P, seeded } from "./probability-utils";

/**
 * Check if character is a vowel
 * @param c - The character to check.
 * @returns True if the character is a vowel, false otherwise.
 */
export const isVowel = (c: string): boolean => {
  const VOWELS = `aeiouyɑ'əøɛœæɶɒɨɪɔɐʊɤɯаоиеёэыуюяàèìòùỳẁȁȅȉȍȕáéíóúýẃőűâêîôûŷŵäëïöüÿẅãẽĩõũỹąęįǫųāēīōūȳăĕĭŏŭǎěǐǒǔȧėȯẏẇạẹịọụỵẉḛḭṵṳ`;
  return VOWELS.includes(c);
};

/**
 * Remove trailing vowels from a string until it reaches a minimum length.
 * @param string - The input string.
 * @param minLength - The minimum length of the string after trimming (default is 3).
 * @returns The trimmed string.
 */
export const trimVowels = (string: string, minLength: number = 3) => {
  while (string.length > minLength && isVowel(last(Array.from(string)))) {
    string = string.slice(0, -1);
  }
  return string;
};

/**
 * Get adjective form of a noun based on predefined rules.
 * @param noun - The noun to be converted to an adjective.
 * @returns The adjective form of the noun.
 */
export const getAdjective = (nounToBeAdjective: string) => {
  if (/[ -]/.test(nounToBeAdjective) && !/ Guo$/.test(nounToBeAdjective)) return nounToBeAdjective; // Martin's Castle Flood
  if (/^[\p{Lu}\d]{2,}$/u.test(nounToBeAdjective)) return nounToBeAdjective; // a code takes no ending: SDC Flood
  const adjectivizationRules = [
    {
      name: "guo",
      probability: 1,
      condition: / Guo$/,
      action: (noun: string) => noun.slice(0, -4)
    },
    {
      name: "orszag",
      probability: 1,
      condition: /orsz[aá]g$/,
      action: (noun: string) => (noun.length < 9 ? `${noun}ian` : noun.slice(0, -6))
    },
    {
      name: "stan",
      probability: 1,
      condition: /stan$/,
      action: (noun: string) => `${noun}i`
    },
    {
      name: "land",
      probability: 1,
      condition: /land$/,
      action: (noun: string) => {
        if (noun.length > 9) return noun.slice(0, -4);
        const root = trimVowels(noun.slice(0, -4), 0);
        if (root.length < 4 || ![...root.toLowerCase()].some(isVowel)) return `${noun}ic`;
        return `${root}ish`;
      }
    },
    {
      name: "que",
      probability: 1,
      condition: /que$/,
      action: (noun: string) => noun.replace(/que$/, "can")
    },
    {
      name: "shire",
      probability: 1,
      condition: /(?:shire|czyzna|[^aeiou]en)$/,
      action: (noun: string) => noun
    },
    {
      name: "ie",
      probability: 1,
      condition: /[^aeouy]e$/,
      action: (noun: string) => noun.replace(/i?e$/, "ian")
    },
    {
      name: "a",
      probability: 1,
      condition: /a$/,
      action: (noun: string) => `${noun}n`
    },
    {
      name: "o",
      probability: 1,
      condition: /o$/,
      action: (noun: string) => noun.replace(/o$/, "an")
    },
    {
      name: "u",
      probability: 1,
      condition: /u$/,
      action: (noun: string) => `${noun}an`
    },
    {
      name: "i",
      probability: 1,
      condition: /i$/,
      action: (noun: string) => `${noun}an`
    },
    {
      name: "e",
      probability: 1,
      condition: /e$/,
      action: (noun: string) => `${noun}an`
    },
    {
      name: "ay",
      probability: 1,
      condition: /ay$/,
      action: (noun: string) => `${noun}an`
    },
    {
      name: "os",
      probability: 1,
      condition: /os$/,
      action: (noun: string) => {
        const root = trimVowels(noun.slice(0, -2), 0);
        if (root.length < 3) return noun.slice(0, -1);
        return `${root}ian`;
      }
    },
    {
      name: "es",
      probability: 1,
      condition: /es$/,
      action: (noun: string) => {
        const root = trimVowels(noun.slice(0, -2), 0);
        if (root.length > 7) return noun;
        return `${root}ian`;
      }
    },
    {
      name: "l",
      probability: 0.8,
      condition: /l$/,
      action: (noun: string) => `${noun}ese`
    },
    {
      name: "n",
      probability: 0.8,
      condition: /n$/,
      action: (noun: string) => `${noun}ese`
    },
    {
      name: "ad",
      probability: 0.8,
      condition: /ad$/,
      action: (noun: string) => `${noun}ian`
    },
    {
      name: "an",
      probability: 0.8,
      condition: /an$/,
      action: (noun: string) => `${noun}ian`
    },
    {
      name: "ish",
      probability: 0.25,
      condition: /^[a-zA-Z]{6}$/,
      action: (noun: string) => `${trimVowels(noun.slice(0, -1))}ish`
    },
    {
      name: "an",
      probability: 0.5,
      condition: /^[a-zA-Z]{0,7}$/,
      action: (noun: string) => `${trimVowels(noun)}an`
    }
  ];
  // the same noun always takes the same adjective, off a sequence of its own: a name moves no other draw
  return seeded(`adjective|${nounToBeAdjective}`, () => {
    for (const rule of adjectivizationRules)
      if (rule.condition.test(nounToBeAdjective) && P(rule.probability)) return rule.action(nounToBeAdjective);
    return nounToBeAdjective; // no rule applied, return noun as is
  });
};

/**
 * Get the ordinal suffix for a given number.
 * @param n - The number.
 * @returns The number with its ordinal suffix.
 */
export const nth = (n: number) => n + (["st", "nd", "rd"][((((n + 90) % 100) - 10) % 10) - 1] || "th");

/**
 * Generate an abbreviation for a given name, avoiding restricted codes.
 * @param name - The name to be abbreviated.
 * @param restricted - An array of restricted abbreviations to avoid (default is an empty array).
 * @returns The generated abbreviation.
 */
export const abbreviate = (name: string, restricted: string[] = []) => {
  const parsed = name.replace("Old ", "O ").replace(/[()]/g, ""); // remove Old prefix and parentheses
  const words = parsed.split(" ");
  const letters = words.join("");

  let code = words.length === 2 ? words[0][0] + words[1][0] : letters.slice(0, 2);
  for (let i = 1; i < letters.length - 1 && restricted.includes(code); i++) {
    code = letters[0] + letters[i].toUpperCase();
  }
  return code;
};

/** Replace `name` where it stands as a whole word in `text` ("United Realms of Old"), or null when it does not */
export const replaceWholeWord = (text: string | undefined, name: string, next: string): string | null => {
  if (!text || !name) return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "u");
  return pattern.test(text) ? text.replace(pattern, () => next) : null;
};

/**
 * Format a list of strings into a human-readable list.
 * @param array - The array of strings to be formatted.
 * @returns The formatted list as a string.
 */
export const list = (array: string[]) => {
  if (!Intl.ListFormat) return array.join(", ");
  // English whatever the interface language: the list is map text, which stays English
  const conjunction = new Intl.ListFormat("en", {
    style: "long",
    type: "conjunction"
  });
  return conjunction.format(array);
};
