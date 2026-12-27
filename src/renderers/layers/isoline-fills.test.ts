import { describe, expect, test } from "vitest";
import { buildFillPaths } from "./isoline-fills";

const colors = ["#000000", "#abcdef", "url(#hatch1)"];
const build = (isolines: Parameters<typeof buildFillPaths>[1]) =>
  buildFillPaths("biome", isolines, index => colors[index]);

describe("buildFillPaths", () => {
  test("does not emit paths for an empty isoline", () => {
    expect(build({ 1: {} })).toBe("");
  });
});
