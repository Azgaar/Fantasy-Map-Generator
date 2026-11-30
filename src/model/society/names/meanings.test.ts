import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Concept } from "@/data/name-concepts";
import type { Meaning, NameBase, Token } from "@/types/names";
import { Lexicon } from "./lexicon";
import { Meanings } from "./meanings";
import { NameBases } from "./name-bases";
import { NameNotation } from "./notation";

beforeAll(() => NameBases.loadAll());
afterEach(() => {
  options.map.nameBases = [];
});

const meaning = (pattern: Meaning["pattern"], ...tokens: Token[]): Meaning => ({ pattern, tokens, origin: "english" });
const withSalt = (base: Meaning, salt: number): Meaning => ({ ...base, salt });

/** a base nobody wrote a lexicon for: 250 names on four endings */
const custom = (extra: Partial<NameBase> = {}): NameBase => {
  const stems = [..."kmtvsdnbgh"].flatMap(onset =>
    [..."aeiou"].flatMap(vowel => [..."rlnst"].map(coda => onset + vowel + coda))
  );
  const names = stems.map((stem, index) => stem + ["bach", "dorf", "heim", "stadt"][index % 4]);
  return { ...NameBases.compose("custom", "Custom", [4, 12], names, "l"), ...extra };
};

describe("notation", () => {
  it("reads back what it writes", () => {
    const said = meaning("owner-generic", "~Eadric", "town");
    expect(Meanings.write(said)).toBe("owner-generic: ~Eadric, town");
    expect(Meanings.read(Meanings.write(said), "english")).toEqual(said);
  });

  it("keeps a gloss of the user's, commas and colons too", () => {
    const said = { ...meaning("proper", "~Drakmor"), gloss: "Where the dragon fell: east, by the hill" };
    expect(Meanings.read(Meanings.write(said), "english")).toEqual(said);
    expect(Meanings.gloss(said)).toBe(said.gloss);
    expect(() => Meanings.read("feature: ford = Where the dragon fell", "english")).toThrow("proper name");
  });

  it("takes spaces, capitals and a name slot with no mark", () => {
    const said = meaning("owner-generic", "~Eadric", "town");
    expect(Meanings.read(" Owner-Generic :Eadric,  Town ", "english")).toEqual(said);
  });

  it("refuses what cannot be rendered", () => {
    expect(() => Meanings.read("Three Towers", "english")).toThrow("starts with a pattern");
    expect(() => Meanings.read("modifier-generic: three", "english")).toThrow("modifier, generic");
    expect(() => Meanings.read("modifier-generic: three, ", "english")).toThrow("modifier, generic");
    expect(() => Meanings.read("modifier-generic: three, towerr", "english")).toThrow('"towerr" is not a known word');
    expect(() => Meanings.read("feature: three", "english")).toThrow('"three" cannot stand as the generic');
    expect(() => Meanings.read("root-land: Frank, town", "english")).toThrow('"town" cannot stand as the generic');
  });
});

describe("gloss", () => {
  it("reads a numeral that counts nothing", () => {
    expect(Meanings.gloss(meaning("feature", "three"))).toBe("The Three");
  });

  it("reads each pattern in English", () => {
    expect(Meanings.gloss(meaning("proper", "~Aitern"))).toBe("Aitern");
    expect(Meanings.gloss(meaning("feature", "ford"))).toBe("The Ford");
    expect(Meanings.gloss(meaning("modifier-generic", "new", "town"))).toBe("New Town");
    expect(Meanings.gloss(meaning("owner-generic", "~Eadric", "farm"))).toBe("Eadric's Farm");
    expect(Meanings.gloss(meaning("owner-generic", "~Crys", "shore"))).toBe("Crys' Shore");
    expect(Meanings.gloss(meaning("generic-of", "mouth", "~Exe"))).toBe("Mouth of Exe");
    expect(Meanings.gloss(meaning("relative", "upper", "~Aitern"))).toBe("Upper Aitern");
    expect(Meanings.gloss(meaning("compound", "red", "hill", "city"))).toBe("Red Hill City");
    expect(Meanings.gloss(meaning("modifier-generic", "three", "tower"))).toBe("Three Towers");
    expect(Meanings.gloss(meaning("modifier-generic", "seven", "falls"))).toBe("Seven Falls");
    expect(Meanings.gloss(meaning("compound", "five", "hill", "city"))).toBe("Five Hills City");
    expect(Meanings.gloss(meaning("root-land", "~Frank", "land"))).toBe("Land of Frank");
    expect(Meanings.gloss(meaning("modifier-land", "east", "realm"))).toBe("East Realm");
    expect(Meanings.gloss(Meanings.proper("Aitern", "german"))).toBe("Aitern");
  });
});

describe("render", () => {
  it("gives the same name for the same meaning and base, whatever was rendered between", () => {
    const meanings = [meaning("modifier-generic", "black", "ford"), meaning("owner-generic", "~Eadric", "farm")];
    const first = NameBases.loaded().map(base => meanings.map(item => Meanings.render(item, base.id)));
    Meanings.render(meaning("feature", "harbour"), "german");
    expect(NameBases.loaded().map(base => meanings.map(item => Meanings.render(item, base.id)))).toEqual(first);
  });

  it("renders every pattern in every shipped base", () => {
    const meanings = [
      meaning("proper", "~Aitern"),
      meaning("feature", "harbour"),
      meaning("modifier-generic", "new", "town"),
      meaning("owner-generic", "~Eadric", "farm"),
      meaning("generic-of", "mouth", "~Exe"),
      meaning("compound", "red", "hill", "city"),
      meaning("relative", "upper", "~Aitern"),
      meaning("root-land", "~Frank", "land"),
      meaning("modifier-land", "east", "land")
    ];
    for (const base of NameBases.loaded()) {
      for (const item of meanings) {
        const name = Meanings.render(item, base.id);
        expect(name, `${base.id} ${Meanings.gloss(item)}`).toMatch(/^\p{Lu}/u);
        expect(name).not.toMatch(/[+{}]|ERROR/);
      }
    }
  });

  it("says a meaning anew in another base, its roots as the people there say them", () => {
    const frank = meaning("root-land", "~Frank", "land");
    const korean = Meanings.coinedIn(frank, NameBases.find("korean")!);
    expect(korean.tokens[1]).toBe("land");
    expect(korean.origin).toBe("korean");
    expect(Meanings.render(korean, "korean")).not.toMatch(/f|nk/i); // Korean writes no f and no nk
    const kin = Meanings.coinedIn(frank, NameBases.find("human-generic")!); // extends English
    expect(kin).toEqual({ ...frank, origin: "human-generic" });
  });

  it("says a proper name as the base's people do before composing", () => {
    const mouth = meaning("generic-of", "mouth", "~Exe");
    expect(Meanings.render(mouth, "ruthenian")).toBe(
      Meanings.render(Meanings.read("generic-of: mouth, ~Exe", "ruthenian"), "ruthenian")
    );
    expect(Meanings.render(mouth, "ruthenian")).not.toMatch(/Exe/); // not Exeskoye Ustye
    expect(Meanings.read("generic-of: mouth, ~Exe", "english").tokens[1]).toBe("~Exe");
  });

  it("leaves a land unsaid where a template has a suffix for it", () => {
    NameBases.add(custom({ patterns: { "root-land": { templates: [{ parts: "{root}mark" }] } } }));
    expect(Meanings.render({ ...meaning("root-land", "~Frank", "land"), origin: "custom" }, "custom")).toBe(
      "Frankmark"
    );
  });

  it("is not whole where a part repeats the one before", () => {
    NameBases.add(custom({ lexicon: { land: [{ form: "land", position: "last" }] } }));
    const compose = (root: `~${string}`) =>
      Meanings.compose({ ...meaning("root-land", root, "land"), origin: "custom" }, "custom");
    expect(compose("~Harlan")).toEqual({ name: "Harlanland", whole: false });
    expect(compose("~Frank")).toEqual({ name: "Frankland", whole: true });
  });
});

describe("a base with no lexicon", () => {
  it("ends its generics with the commonest endings of its corpus and coins the rest from its chain", () => {
    NameBases.add(custom());
    const names = ["city", "town", "village", "hamlet"].map(generic =>
      Meanings.render(meaning("owner-generic", "~Mel", generic as Token), "custom")
    );
    expect(names).toEqual(["Melbach", "Meldorf", "Melheim", "Melstadt"]); // a settlement is an ending
    expect(Meanings.render(meaning("owner-generic", "~Mel", "quarry"), "custom")).toMatch(/^Mel ?\p{L}+$/u); // a place may be a word
  });

  it("keeps the forms of a concept across names", () => {
    const base = custom();
    NameBases.add(base);
    const starts = Lexicon.formsOf(base, "black").map(({ form }) => form.slice(0, 2));
    for (const generic of ["city", "town", "village", "hamlet"] as Token[]) {
      const name = Meanings.render(meaning("modifier-generic", "black", generic), "custom");
      expect(starts, name).toContain(name.slice(0, 2).toLowerCase());
    }
  });

  it("keeps its coined forms when another concept is written, and coins anew when its rules change", () => {
    const base = custom();
    options.map.nameBases = [base];
    const coined = Lexicon.formsOf(base, "wolf");
    base.lexicon = { town: [{ form: coined[0].form }] };
    expect(Lexicon.formsOf(base, "wolf")).toEqual(coined);

    base.rules = [{ match: "[aeiou]", replace: "y" }];
    for (const { form } of Lexicon.formsOf(base, "wolf")) expect(form).not.toMatch(/[aeiou]/);
  });
});

describe("a name too long for its base", () => {
  it("clips its root at a syllable, then gives up its modifier", () => {
    NameBases.add(custom({ length: [4, 9] }));
    const own = (root: Token) => ({ ...meaning("owner-generic", root, "town"), origin: "custom" });
    const long = Meanings.compose(own("~Korbachmelheim"), "custom");
    expect(long).toEqual({ name: "Kordorf", whole: false }); // a stub of the root: generation draws another
    const short = Meanings.compose(own("~Korbame"), "custom");
    expect(short).toEqual({ name: "Korbadorf", whole: true }); // the root kept as far as the ending leaves room
    expect(Meanings.render(meaning("proper", "~Korbachmelheim"), "custom")).toBe("Korbachmelheim"); // a name of its own is left whole

    NameBases.add({ ...custom({ length: [4, 9] }), id: "plain", extends: "human-generic" });
    const harbour = Meanings.compose(meaning("modifier-generic", "shepherd", "harbour"), "plain");
    expect(harbour).toMatchObject({ whole: false });
    expect(harbour.name).not.toMatch(/sh[ei]p/i);
    expect(Meanings.compose(meaning("modifier-generic", "new", "town"), "plain")).toMatchObject({ whole: true });

    const lexicon = { pine: "msonobari+", town: "+ni" };
    NameBases.add({ ...custom({ length: [4, 9], lexicon: NameNotation.parseLexicon(lexicon) }), id: "ending" });
    const pine = Meanings.compose(meaning("modifier-generic", "pine", "town"), "ending");
    expect(pine).toEqual({ name: "Msonobarini", whole: false }); // the ending alone would be no name
  });
});

describe("a base with a grammar", () => {
  const slavic = (): NameBase => ({
    ...custom(),
    id: "slavic",
    grammar: NameNotation.parseGrammar("f: a$\nn: [oe]$\npl: [iy]$\nm:\n*: f aya, n oye, pl ye, m yi"),
    rules: NameNotation.parseRules(String.raw`(?<=\+ov)\+yi =>  | join
(?<=\+ov)\+aya => +a | join
(?<=\+ov)\+oye => +o | join`),
    lexicon: NameNotation.parseLexicon({
      town: "^ov 5, +gorod, -Gorod",
      village: "Selo, /n",
      hill: "Gora, gor^",
      harbour: "Pristan/f",
      mouth: "ust-+, Ustye",
      birch: "berez^, berezo+, berezov*",
      new: "novo+, nov*",
      upper: "Verhniy/m, Verhnyaya/f"
    }),
    patterns: {
      "modifier-generic": { templates: NameNotation.parseTemplates("{modifier}{generic}, {modifier} {generic}") },
      "owner-generic": {
        templates: NameNotation.parseTemplates("{root}{generic}, {root}ov* {generic}, {root}-{generic}")
      },
      "generic-of": { templates: NameNotation.parseTemplates("{generic}{root}, {root}{generic}") }
    }
  });
  const names = (item: Meaning) =>
    new Set(
      Array.from({ length: 40 }, (_, salt) => Meanings.render({ ...withSalt(item, salt), origin: "slavic" }, "slavic"))
    );

  it("ends a stem or a proper name with a suffix, and nothing else", () => {
    NameBases.add(slavic());
    expect(names(meaning("modifier-generic", "birch", "town"))).toEqual(
      new Set(["Berezov", "Berezogorod", "Berezovyi Gorod"])
    );
    expect(names(meaning("modifier-generic", "new", "town"))).toEqual(new Set(["Novogorod", "Novyi Gorod"])); // no stem, no "Novov"
    // a proper name takes the suffix; the full word stands apart from it, after a dash or as its own word
    expect(names(meaning("owner-generic", "~Ivan", "town"))).toEqual(new Set(["Ivanov", "Ivan-Gorod", "Ivanov Gorod"]));
    expect(names(meaning("modifier-generic", "hill", "town"))).toEqual(new Set(["Gorov"])); // a noun describes no noun
  });

  it("gives a describing word the ending of its noun, said or unsaid, and of a root where there is no noun", () => {
    NameBases.add(slavic());
    expect(names(meaning("modifier-generic", "new", "village"))).toEqual(new Set(["Novoye Selo", "Novoye"]));
    expect(names(meaning("modifier-generic", "new", "harbour"))).toEqual(new Set(["Novaya Pristan"])); // a class it is told
    expect(names(meaning("modifier-generic", "upper", "hill"))).toEqual(new Set(["Verhnyaya Gora"])); // a form per class
    expect(names(meaning("owner-generic", "~Ivan", "hill"))).toEqual(new Set(["Ivanova Gora"])); // an ending in a template; Gora takes no dash
    expect(names(meaning("owner-generic", "~Ivan", "village"))).toEqual(new Set(["Ivanovo Selo", "Ivanovo"])); // Selo takes no dash
    expect(names(meaning("relative", "new", "~Lipki"))).toEqual(new Set(["Novye Lipki"]));
    expect(names(meaning("relative", "new", "~Gorod"))).toEqual(new Set(["Novyi Gorod"]));
  });

  it("takes a named set of endings as they are spelled", () => {
    const base = slavic();
    Object.assign(base.grammar!, NameNotation.parseGrammar("*soft: f yaya, n eye, pl iye, m iy"));
    Object.assign(base.lexicon!, NameNotation.parseLexicon({ middle: "sredn*soft" }));
    NameBases.add(base);
    expect(names(meaning("modifier-generic", "middle", "hill"))).toEqual(new Set(["Srednyaya Gora"]));
    expect(names(meaning("modifier-generic", "middle", "town"))).toEqual(new Set(["Sredniy Gorod"]));
  });

  it("makes stems and combining forms by the grammar, but none of a kind written for the concept", () => {
    const base = slavic();
    base.grammar!.derive = NameNotation.parseGrammar("stem: [aoe]?$ =>\nfirst: \\*$ => o\nfirst: [aoe]?$ => o")!.derive;
    Object.assign(
      base.lexicon!,
      NameNotation.parseLexicon({ black: "chern* 2", field: "Pole", wolf: "volk^ 3, volch*" })
    );
    NameBases.add(base);
    const derived = (concept: Concept) => Lexicon.derivedForms(base, concept, base.lexicon![concept]!);
    expect(derived("black")).toEqual([{ form: "cherno", position: "first", weight: 2 }]); // a describing word has no stem
    expect(derived("field")).toEqual([{ form: "pol", position: "stem" }]);
    expect(derived("wolf")).toEqual([{ form: "volko", position: "first", weight: 3 }]); // of the stem, not the word
    expect(derived("new")).toEqual([]); // its combining form is written
    expect(derived("birch")).toEqual([]); // both are
    expect(names(meaning("modifier-generic", "black", "town"))).toContain("Chernogorod");
  });

  it("puts a prefix before a root only", () => {
    NameBases.add(slavic());
    expect(names(meaning("generic-of", "mouth", "~Luga"))).toEqual(new Set(["Ust-Luga"]));
  });

  it("puts a noun in the class a counting word calls for, by the base's rules", () => {
    const counting = slavic();
    counting.rules = counting.rules!.concat(
      NameNotation.parseRules("o$ => a | as few\n(?<=[^aeiou])$ => a | as few\na$ => y | as fewf")
    );
    Object.assign(
      counting.lexicon!,
      NameNotation.parseLexicon({ three: "Tri/few, Tri/fewf", two: "Dva/few, Dve/fewf" })
    );
    NameBases.add(counting);
    expect(names(meaning("modifier-generic", "three", "village"))).toEqual(new Set(["Tri Sela"]));
    expect(names(meaning("modifier-generic", "two", "hill"))).toEqual(new Set(["Dve Gory"])); // the form its class allows
    expect(names(meaning("modifier-generic", "new", "village"))).toEqual(new Set(["Novoye Selo", "Novoye"])); // no number, no change
  });

  it("makes do where no forms fit, and says the name is not whole", () => {
    NameBases.add(slavic());
    expect(Meanings.compose({ ...meaning("modifier-generic", "harbour", "town"), origin: "slavic" }, "slavic")).toEqual(
      {
        name: "Pristanov", // a noun for a stem
        whole: false
      }
    );
  });
});
