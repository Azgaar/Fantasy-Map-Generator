import { describe, expect, it } from "vitest";
import { GOODS_DATA } from "@/data/goods";
import { parseExpression } from "./goods-distribution-editor";

const shape = (expr: string) => parseExpression(expr)?.map(group => group.map(condition => condition.fnId));

describe("parseExpression", () => {
  it("reads every default good's distribution", () => {
    for (const { name, distribution } of GOODS_DATA)
      if (distribution) expect(parseExpression(distribution), name).not.toBeNull();
  });

  it("multiplies out an OR nested in an AND", () => {
    expect(shape('koppen("BSk", "C") && (river() || random(30))')).toEqual([
      ["koppen", "river"],
      ["koppen", "random"]
    ]);
    expect(shape('(minHeight(40) || (minHeight(20) && elevation())) && koppen("BWh")')).toEqual([
      ["minHeight", "koppen"],
      ["minHeight", "elevation", "koppen"]
    ]);
    expect(shape("biome(0, 13) && !river()")).toEqual([["biome", "river"]]);
  });

  it("gives up on what the builder cannot show", () => {
    expect(parseExpression("!(river() || random(30))")).toBeNull();
    expect(parseExpression("unknown(1)")).toBeNull();
  });
});
