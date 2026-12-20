import { describe, expect, test } from "vitest";
import { pointText, toDMS } from "./cell-info";

describe("cell info geographic formatting", () => {
  test.each([
    [52.2297, "lat", "52°13′46″N"],
    [-33.8688, "lat", "33°52′7″S"],
    [151.2093, "lon", "151°12′33″E"],
    [-73.9857, "lon", "73°59′8″W"],
    [0, "lat", "0°0′0″N"],
    [0, "lon", "0°0′0″E"]
  ] as const)("formats %s %s as degrees, minutes, seconds and a cardinal", (coordinate, type, expected) => {
    expect(toDMS(coordinate, type)).toBe(expected);
  });
});

describe("cell info point text", () => {
  test("copies x,y to the hundredth, as markers store them", () => {
    expect(pointText([1392.8049, 640.9151])).toBe("1392.8,640.92");
    expect(pointText([12, 7.006])).toBe("12,7.01");
  });
});
