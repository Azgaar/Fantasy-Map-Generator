import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { type Concept, conceptsOf, kindOf } from "@/data/name-concepts";
import { PATTERNS } from "@/data/name-patterns";
import type { Burg } from "@/model/political/burgs-generator";
import type { Pattern } from "@/types/names";
import { seeded } from "@/utils/probability-utils";
import { NameBases } from "./name-bases";
import { Toponyms } from "./toponyms-generator";

beforeAll(() => vi.stubGlobal("pack", { cultures: [] }));
beforeAll(() => NameBases.load(["english", "german", "human-generic"]));

describe("Toponyms.sample", () => {
  it("makes a name of any pattern asked for", () => {
    for (const pattern of Object.keys(PATTERNS) as Pattern[]) {
      const { name, meaning } = Toponyms.sample(NameBases.find("english")!, { pattern });
      expect(meaning.pattern).toBe(pattern);
      expect(name.length, pattern).toBeGreaterThan(1);
    }
  });

  it("says the concept asked for, whatever its kind", () => {
    for (const kind of ["settlement", "generic", "modifier", "numeral", "land"] as const) {
      const [concept] = conceptsOf(kind);
      expect(Toponyms.sample(NameBases.find("english")!, { concept }).meaning.tokens).toContain(concept);
    }
  });

  it("counts what there may be several of, never a kind of settlement", () => {
    for (let i = 0; i < 20; i++) {
      const [, generic] = Toponyms.sample(NameBases.find("english")!, { concept: "three" }).meaning.tokens;
      expect(kindOf(generic as Concept)).toBe("generic");
    }
  });
});

describe("a base that picks its places", () => {
  const burg = { i: 1, cell: 0, culture: 1 } as Burg;
  const base = () => NameBases.edit("english");
  const named = () => Toponyms.burg(burg, { burgs: [], baseId: "english", taken: new Set(["Alpha", "Beta"]) });

  afterEach(() => {
    options.map.nameBases = [];
  });

  it("names a burg with a listed place not taken yet, as it is", () => {
    base().places = { names: ["Alpha", "Beta", "Gamma"], mode: "pick" };
    expect(named()).toEqual({
      name: "Gamma",
      meaning: { pattern: "simplex", tokens: ["~Gamma"], origin: "english" }
    });
  });

  it("coins a name like the listed ones when all are taken", () => {
    base().places = { names: ["Alpha", "Beta"], mode: "pick" };
    expect(named().meaning.pattern).toBe("simplex");
  });

  it("coins one that is not taken either", () => {
    const names = base().places.names.slice(0, 40);
    base().places = { names, mode: "pick" };
    const taken = new Set(names);
    for (let i = 0; i < 20; i++) {
      const { name } = seeded(`${i}`, () => Toponyms.burg(burg, { burgs: [], baseId: "english", taken }));
      expect(taken.has(name)).toBe(false);
      taken.add(name);
    }
  });
});
