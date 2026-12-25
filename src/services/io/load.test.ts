// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { splitRecords } from "./load";

const SVG = '<svg id="map">\n<g>\n<svg id="marker1">\n</svg>\n</g>\n</svg>'; // of an old file: the markers are svgs of their own
const recordsWith = (svg: string) => ["1.2.3|license", "{}", "", "", "[]", svg, '{"spacing":10}', "1,2", "3,4", "[]"];

describe("splitRecords", () => {
  it.each([
    ["an old file", SVG],
    ["a file without an svg", ""]
  ])("reads %s whatever its line endings have become", (_file, svg) => {
    const records = recordsWith(svg);
    const file = records.join("\r\n");
    expect(splitRecords(file)).toEqual(records);
    expect(splitRecords(file.replaceAll("\r\n", "\n"))).toEqual(records);
    expect(splitRecords(file.replace(/\r?\n/g, "\r\n"))).toEqual(records);
  });
});
