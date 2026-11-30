import { describe, expect, it } from "vitest";
import {
  biased,
  each,
  gauss,
  generateSeed,
  getNumberInRange,
  P,
  Pint,
  pickWeighted,
  ra,
  rand,
  rw,
  seeded,
  seededRandom
} from "./probability-utils";

describe("rand", () => {
  describe("when called with no arguments", () => {
    it("should return a float between 0 and 1", () => {
      for (let i = 0; i < 100; i++) {
        const result = rand();
        expect(result).toBeGreaterThanOrEqual(0);
        expect(result).toBeLessThan(1);
      }
    });
  });

  describe("when called with one argument (max)", () => {
    it("should return an integer between 0 and max (inclusive)", () => {
      for (let i = 0; i < 100; i++) {
        const result = rand(10);
        expect(result).toBeGreaterThanOrEqual(0);
        expect(result).toBeLessThanOrEqual(10);
        expect(Number.isInteger(result)).toBe(true);
      }
    });

    it("should return 0 when max is 0", () => {
      expect(rand(0)).toBe(0);
    });
  });

  describe("when called with two arguments (min, max)", () => {
    it("should return an integer between min and max (inclusive)", () => {
      for (let i = 0; i < 100; i++) {
        const result = rand(5, 15);
        expect(result).toBeGreaterThanOrEqual(5);
        expect(result).toBeLessThanOrEqual(15);
        expect(Number.isInteger(result)).toBe(true);
      }
    });

    it("should handle negative ranges", () => {
      for (let i = 0; i < 100; i++) {
        const result = rand(-10, -5);
        expect(result).toBeGreaterThanOrEqual(-10);
        expect(result).toBeLessThanOrEqual(-5);
        expect(Number.isInteger(result)).toBe(true);
      }
    });

    it("should return the same value when min equals max", () => {
      expect(rand(7, 7)).toBe(7);
    });
  });
});

describe("P", () => {
  it("should always return true when probability is 1", () => {
    for (let i = 0; i < 100; i++) {
      expect(P(1)).toBe(true);
    }
  });

  it("should always return true when probability is greater than 1", () => {
    expect(P(1.5)).toBe(true);
    expect(P(100)).toBe(true);
  });

  it("should always return false when probability is 0", () => {
    for (let i = 0; i < 100; i++) {
      expect(P(0)).toBe(false);
    }
  });

  it("should always return false when probability is negative", () => {
    expect(P(-0.5)).toBe(false);
    expect(P(-1)).toBe(false);
  });
});

describe("each", () => {
  it("should return true every n times starting from 0", () => {
    const every3 = each(3);
    expect(every3(0)).toBe(true);
    expect(every3(1)).toBe(false);
    expect(every3(2)).toBe(false);
    expect(every3(3)).toBe(true);
    expect(every3(4)).toBe(false);
    expect(every3(5)).toBe(false);
    expect(every3(6)).toBe(true);
  });
});

describe("gauss", () => {
  it("should respect min and max bounds", () => {
    for (let i = 0; i < 100; i++) {
      const result = gauss(50, 20, 10, 90, 0);
      expect(result).toBeGreaterThanOrEqual(10);
      expect(result).toBeLessThanOrEqual(90);
    }
  });

  it("should round to specified decimal places", () => {
    const result = gauss(100, 30, 0, 300, 2);
    const decimalPlaces = (result.toString().split(".")[1] || "").length;
    expect(decimalPlaces).toBeLessThanOrEqual(2);
  });
});

describe("Pint", () => {
  it("should return the integer part for whole numbers", () => {
    expect(Pint(5)).toBe(5);
    expect(Pint(0)).toBe(0);
    expect(Pint(10)).toBe(10);
  });

  it("should return at least the integer part for floats", () => {
    // The function returns floor + (0 or 1 based on probability)
    for (let i = 0; i < 100; i++) {
      const result = Pint(5.5);
      expect(result).toBeGreaterThanOrEqual(5);
      expect(result).toBeLessThanOrEqual(6);
      expect(Number.isInteger(result)).toBe(true);
    }
  });
});

describe("ra", () => {
  it("should return an element from the array", () => {
    const array = [1, 2, 3, 4, 5];
    for (let i = 0; i < 100; i++) {
      const result = ra(array);
      expect(array.includes(result)).toBe(true);
    }
  });

  it("should return the only element for single-element array", () => {
    expect(ra([42])).toBe(42);
  });

  it("should return undefined for empty array", () => {
    expect(ra([])).toBeUndefined();
  });
});

describe("rw", () => {
  it("should return a key from the object", () => {
    const obj = { a: 1, b: 2, c: 3 };
    for (let i = 0; i < 100; i++) {
      const result = rw(obj);
      expect(["a", "b", "c"].includes(result)).toBe(true);
    }
  });

  it("should work with single key", () => {
    expect(rw({ only: 5 })).toBe("only");
  });

  it("should handle keys with weight 0 (never selected)", () => {
    const obj = { never: 0, always: 10 };
    for (let i = 0; i < 100; i++) {
      expect(rw(obj)).toBe("always");
    }
  });
});

describe("biased", () => {
  it("should return a number between min and max", () => {
    for (let i = 0; i < 100; i++) {
      const result = biased(0, 100, 2);
      expect(result).toBeGreaterThanOrEqual(0);
      expect(result).toBeLessThanOrEqual(100);
      expect(Number.isInteger(result)).toBe(true);
    }
  });

  it("should return min or max at boundaries", () => {
    expect(biased(5, 5, 2)).toBe(5);
  });

  it("should work with negative ranges", () => {
    for (let i = 0; i < 100; i++) {
      const result = biased(-50, -10, 2);
      expect(result).toBeGreaterThanOrEqual(-50);
      expect(result).toBeLessThanOrEqual(-10);
    }
  });
});

describe("getNumberInRange", () => {
  it("should parse simple integers", () => {
    expect(getNumberInRange("5")).toBe(5);
    expect(getNumberInRange("0")).toBe(0);
    expect(getNumberInRange("100")).toBe(100);
  });

  it("should parse range strings and return value within range", () => {
    for (let i = 0; i < 100; i++) {
      const result = getNumberInRange("3-7");
      expect(result).toBeGreaterThanOrEqual(3);
      expect(result).toBeLessThanOrEqual(7);
      expect(Number.isInteger(result)).toBe(true);
    }
  });

  it("should handle negative start in range", () => {
    for (let i = 0; i < 100; i++) {
      const result = getNumberInRange("-5-10");
      expect(result).toBeGreaterThanOrEqual(-5);
      expect(result).toBeLessThanOrEqual(10);
    }
  });

  it("should return 0 for non-string input", () => {
    expect(getNumberInRange(5 as unknown as string)).toBe(0);
    expect(getNumberInRange(null as unknown as string)).toBe(0);
  });

  it("should return 0 for invalid format without range separator", () => {
    expect(getNumberInRange("abc")).toBe(0);
  });
});

describe("generateSeed", () => {
  it("should generate seeds less than 1 billion", () => {
    for (let i = 0; i < 100; i++) {
      const result = generateSeed();
      expect(Number(result)).toBeLessThan(1e9);
      expect(Number(result)).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("pickWeighted", () => {
  it("picks an item by its share of the weights", () => {
    const pick = (roll: number) => pickWeighted(["a", "b", "c"], [1, 0, 3], () => roll);
    expect([0, 0.24, 0.26, 0.99].map(pick)).toEqual(["a", "a", "c", "c"]);
  });

  it("picks any item when none has a weight", () => {
    expect([0, 0.49, 0.51, 0.99].map(roll => pickWeighted(["a", "b"], [0, 0], () => roll))).toEqual([
      "a",
      "a",
      "b",
      "b"
    ]);
  });
});

describe("seededRandom", () => {
  it("rolls the same for a seed, evenly, and apart for seeds alike", () => {
    const rolls = (seed: string, count: number) => Array.from({ length: count }, seededRandom(seed));
    expect(rolls("burg|1", 5)).toEqual(rolls("burg|1", 5));
    expect(rolls("burg|1", 5)).not.toEqual(rolls("burg|2", 5));

    const first = Array.from({ length: 5000 }, (_, i) => seededRandom(`burg|${i}`)());
    for (const all of [first, rolls("burg", 5000)]) {
      expect(all.every(roll => roll >= 0 && roll < 1)).toBe(true);
      const shares = [0, 0.25, 0.5, 0.75].map(
        from => all.filter(roll => roll >= from && roll < from + 0.25).length / 5000
      );
      for (const share of shares) expect(share).toBeCloseTo(0.25, 1);
    }
  });

  it("leaves the ambient sequence where it was", () => {
    const ambient = Math.random;
    expect(seeded("a", () => Math.random())).toBe(seededRandom("a")());
    expect(Math.random).toBe(ambient);
  });
});
